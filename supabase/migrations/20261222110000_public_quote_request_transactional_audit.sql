-- Route the public quote form through one atomic server-side operation.
-- The RPC is available only to service_role. Its append-only audit contains
-- identifiers and classification metadata, never the submitted contact data.

DO $preflight$
BEGIN
  IF to_regclass('public.intake_submissions') IS NULL
     OR to_regclass('public.leads') IS NULL
     OR to_regclass('public.lead_drafts') IS NULL THEN
    RAISE EXCEPTION 'public quote transactional intake requires CRM intake tables';
  END IF;

  IF to_regprocedure('public.create_crm_draft_from_classified_public_intake()') IS NULL THEN
    RAISE EXCEPTION 'public quote transactional intake requires the classified intake trigger';
  END IF;
  IF to_regprocedure('portal_private.is_active_internal_staff(uuid)') IS NULL THEN
    RAISE EXCEPTION 'public quote audit requires the internal staff read boundary';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='leads' AND column_name='customer_type'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='intake_submissions' AND column_name='external_source_key'
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_index i
    JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=i.indkey[0]
    WHERE i.indrelid='public.intake_submissions'::regclass
      AND i.indisunique AND i.indpred IS NOT NULL AND a.attname='external_source_key'
  ) THEN
    RAISE EXCEPTION 'public quote transactional intake requires customer type and unique idempotency schema';
  END IF;
END;
$preflight$;

CREATE TABLE public.public_quote_intake_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL,
  intake_submission_id uuid NOT NULL REFERENCES public.intake_submissions(id),
  event_type text NOT NULL CHECK (event_type IN ('accepted', 'replayed')),
  lead_id text,
  lead_draft_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX public_quote_intake_audit_events_submission_idx
  ON public.public_quote_intake_audit_events (submission_id, occurred_at);
CREATE UNIQUE INDEX public_quote_intake_audit_single_accept_idx
  ON public.public_quote_intake_audit_events (submission_id)
  WHERE event_type = 'accepted';

CREATE OR REPLACE FUNCTION public.reject_public_quote_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'public_quote_intake_audit_events_are_append_only'
    USING ERRCODE = '55000';
END;
$$;

CREATE TRIGGER public_quote_intake_audit_append_only
BEFORE UPDATE OR DELETE ON public.public_quote_intake_audit_events
FOR EACH ROW EXECUTE FUNCTION public.reject_public_quote_audit_mutation();

ALTER TABLE public.public_quote_intake_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_quote_intake_audit_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.public_quote_intake_audit_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.public_quote_intake_audit_events TO service_role;
REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.public_quote_intake_audit_events FROM service_role;
GRANT SELECT ON TABLE public.public_quote_intake_audit_events TO authenticated;
CREATE POLICY public_quote_intake_audit_internal_staff_read
  ON public.public_quote_intake_audit_events
  FOR SELECT TO authenticated
  USING (portal_private.is_active_internal_staff(auth.uid()));
REVOKE ALL ON FUNCTION public.reject_public_quote_audit_mutation() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.submit_public_quote_request_transactional(
  p_submission_id uuid,
  p_request jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_input jsonb := p_request->'normalizedInput';
  v_intake_id uuid;
  v_lead_id text;
  v_draft_id uuid;
  v_existing_lead public.leads%ROWTYPE;
  v_phone_match public.leads%ROWTYPE;
  v_email_match public.leads%ROWTYPE;
  v_lock_keys text[];
  v_lock_key text;
  v_matched boolean := false;
  v_customer_type text;
  v_phone text;
  v_email text;
  v_source_key text := 'public_quote_form:' || p_submission_id::text;
BEGIN
  IF p_submission_id IS NULL
     OR jsonb_typeof(p_request) IS DISTINCT FROM 'object'
     OR jsonb_typeof(v_input) IS DISTINCT FROM 'object'
     OR p_request->'rawPayload'->>'source' IS DISTINCT FROM 'public_quote_form'
     OR p_request->'rawPayload'->>'submissionId' IS DISTINCT FROM p_submission_id::text
     OR length(btrim(coalesce(v_input->>'fullName', ''))) = 0
     OR length(btrim(coalesce(v_input->>'phone', ''))) = 0
     OR coalesce((v_input->>'consentQuoteProcessing')::boolean, false) IS NOT TRUE
     OR coalesce((p_request->'consents'->>'privacyNoticeAccepted')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'public_quote_request_invalid' USING ERRCODE = '22023';
  END IF;

  v_customer_type := nullif(lower(btrim(v_input->>'customerType')), '');
  IF v_customer_type IS NOT NULL AND v_customer_type NOT IN ('particular', 'empresa') THEN
    RAISE EXCEPTION 'public_quote_customer_type_invalid' USING ERRCODE = '22023';
  END IF;

  v_phone := nullif(btrim(p_request->>'normalizedPhone'), '');
  v_email := nullif(lower(btrim(v_input->>'email')), '');

  INSERT INTO public.intake_submissions (
    source, status, submitted_at, normalized_input, raw_payload,
    source_field_map, pricing_breakdown, external_source_key
  ) VALUES (
    'public_quote_form', 'reviewing', nullif(v_input->>'submittedAt', '')::timestamptz,
    v_input, coalesce(p_request->'rawPayload', '{}'::jsonb),
    coalesce(p_request->'sourceFieldMap', '{}'::jsonb),
    coalesce(p_request->'pricingBreakdown', '{}'::jsonb), v_source_key
  )
  ON CONFLICT (external_source_key) WHERE external_source_key IS NOT NULL DO NOTHING
  RETURNING id INTO v_intake_id;

  IF v_intake_id IS NULL THEN
    SELECT i.id, i.lead_id, i.lead_draft_id
    INTO v_intake_id, v_lead_id, v_draft_id
    FROM public.intake_submissions AS i
    WHERE i.external_source_key = v_source_key;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'public_quote_idempotency_claim_missing' USING ERRCODE = '40001';
    END IF;

    IF v_lead_id IS NULL OR v_draft_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.public_quote_intake_audit_events AS a
      WHERE a.submission_id = p_submission_id AND a.event_type = 'accepted'
    ) THEN
      RAISE EXCEPTION 'public_quote_idempotency_claim_incomplete' USING ERRCODE = '40001';
    END IF;

    IF (SELECT i.normalized_input - 'submittedAt'
        FROM public.intake_submissions AS i WHERE i.id = v_intake_id)
       IS DISTINCT FROM (v_input - 'submittedAt') THEN
      RAISE EXCEPTION 'public_quote_idempotency_payload_mismatch' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.public_quote_intake_audit_events (
      submission_id, intake_submission_id, event_type, lead_id, lead_draft_id, metadata
    ) VALUES (
      p_submission_id, v_intake_id, 'replayed', v_lead_id, v_draft_id,
      jsonb_build_object('same_normalized_payload', true)
    );

    RETURN jsonb_build_object(
      'ok', true,
      'publicReference', p_submission_id::text,
      'replayed', true,
      'matchedExistingLead', EXISTS (
        SELECT 1 FROM public.lead_drafts d
        WHERE d.intake_submission_id = v_intake_id AND d.status = 'matched_existing_lead'
      ),
      'pricing', coalesce((SELECT i.pricing_breakdown FROM public.intake_submissions i WHERE i.id = v_intake_id), '{}'::jsonb)
    );
  END IF;

  SELECT array_agg(lock_key ORDER BY lock_key)
  INTO v_lock_keys
  FROM unnest(ARRAY[
    CASE WHEN v_phone IS NOT NULL THEN 'phone:' || v_phone END,
    CASE WHEN v_email IS NOT NULL THEN 'email:' || v_email END
  ]) AS locks(lock_key)
  WHERE lock_key IS NOT NULL;
  FOREACH v_lock_key IN ARRAY v_lock_keys LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(v_lock_key, 0));
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM public.lead_drafts AS d
    WHERE d.created_at >= now() - interval '10 minutes'
      AND (
        (v_phone IS NOT NULL AND d.phone = v_input->>'phone')
        OR (v_email IS NOT NULL AND lower(coalesce(d.email, '')) = v_email)
      )
  ) THEN
    RAISE EXCEPTION 'public_quote_recent_duplicate' USING ERRCODE = '23505';
  END IF;

  SELECT l.*
  INTO v_phone_match
  FROM public.leads AS l
  WHERE v_phone IS NOT NULL AND l.normalized_phone = v_phone
  ORDER BY l.created_at ASC, l.id ASC
  LIMIT 1
  FOR UPDATE;

  SELECT l.*
  INTO v_email_match
  FROM public.leads AS l
  WHERE v_email IS NOT NULL AND lower(coalesce(l.email, '')) = v_email
  ORDER BY l.created_at ASC, l.id ASC
  LIMIT 1
  FOR UPDATE;

  IF v_phone_match.id IS NOT NULL AND v_email_match.id IS NOT NULL
     AND v_phone_match.id <> v_email_match.id THEN
    RAISE EXCEPTION 'public_quote_identity_match_conflict' USING ERRCODE = '22023';
  END IF;

  IF v_phone_match.id IS NOT NULL THEN
    v_existing_lead := v_phone_match;
  ELSIF v_email_match.id IS NOT NULL THEN
    v_existing_lead := v_email_match;
  END IF;

  IF v_existing_lead.id IS NOT NULL THEN
    v_lead_id := v_existing_lead.id;
    v_matched := true;
  ELSE
    v_lead_id := 'LEAD-PUBLIC-' || gen_random_uuid()::text;
    INSERT INTO public.leads (
      id, full_name, phone, email, service_type, property_type, city, postal_code,
      notes, status, normalized_phone, public_intake_last_submission_id,
      public_intake_metadata, customer_type
    ) VALUES (
      v_lead_id,
      coalesce(nullif(btrim(v_input->>'fullName'), ''), 'Solicitud web'),
      coalesce(v_input->>'phone', ''), nullif(v_email, ''),
      coalesce(nullif(p_request->>'serviceType', ''), 'other'),
      nullif(p_request->>'propertyType', ''), nullif(v_input->>'city', ''),
      nullif(v_input->>'postalCode', ''), nullif(p_request->>'leadNotes', ''),
      'new', v_phone, v_intake_id,
      jsonb_build_object(
        'source', 'public_quote_form',
        'last_intake_submission_id', v_intake_id,
        'preferred_quote_channel', v_input->>'preferredQuoteChannel',
        'pricing_version', coalesce(p_request->'pricingBreakdown'->>'version', ''),
        'customer_type', v_customer_type
      ),
      v_customer_type
    );
  END IF;

  INSERT INTO public.lead_drafts (
    intake_submission_id, suggested_full_name, phone, email, city, postal_code,
    status, matched_lead_id, normalized_input, quote_draft_seed, pricing_breakdown,
    ai_email_draft, ai_whatsapp_draft, ai_draft_status, ai_generation_metadata
  ) VALUES (
    v_intake_id, coalesce(v_input->>'fullName', ''), coalesce(v_input->>'phone', ''),
    nullif(v_email, ''), nullif(v_input->>'city', ''), nullif(v_input->>'postalCode', ''),
    CASE WHEN v_matched THEN 'matched_existing_lead' ELSE 'ready_for_review' END,
    v_lead_id, v_input, coalesce(p_request->'quoteDraftSeed', '{}'::jsonb),
    coalesce(p_request->'pricingBreakdown', '{}'::jsonb),
    nullif(p_request->'communicationDrafts'->>'ai_email_draft', ''),
    nullif(p_request->'communicationDrafts'->>'ai_whatsapp_draft', ''),
    coalesce(nullif(p_request->'communicationDrafts'->>'ai_draft_status', ''), 'not_generated'),
    coalesce(p_request->'communicationDrafts'->'ai_generation_metadata', '{}'::jsonb)
  ) RETURNING id INTO v_draft_id;

  UPDATE public.intake_submissions
  SET status = 'converted', lead_draft_id = v_draft_id, lead_id = v_lead_id, quote_id = NULL
  WHERE id = v_intake_id;

  INSERT INTO public.public_quote_intake_audit_events (
    submission_id, intake_submission_id, event_type, lead_id, lead_draft_id, metadata
  ) VALUES (
    p_submission_id, v_intake_id, 'accepted', v_lead_id, v_draft_id,
    jsonb_build_object(
      'matched_existing_lead', v_matched,
      'customer_type', v_customer_type,
      'source', 'public_quote_form'
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'publicReference', p_submission_id::text,
    'replayed', false,
    'matchedExistingLead', v_matched,
    'pricing', coalesce(p_request->'pricingBreakdown', '{}'::jsonb)
  );
END;
$$;

ALTER FUNCTION public.submit_public_quote_request_transactional(uuid, jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.submit_public_quote_request_transactional(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_public_quote_request_transactional(uuid, jsonb) TO service_role;

DO $postcheck$
BEGIN
  IF has_function_privilege('anon', 'public.submit_public_quote_request_transactional(uuid,jsonb)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.submit_public_quote_request_transactional(uuid,jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.submit_public_quote_request_transactional(uuid,jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'public quote transactional RPC grants are invalid';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
    WHERE c.oid = 'public.public_quote_intake_audit_events'::regclass
      AND c.relrowsecurity AND c.relforcerowsecurity
  ) THEN
    RAISE EXCEPTION 'public quote audit RLS is not enabled and forced';
  END IF;

  IF has_table_privilege('anon', 'public.public_quote_intake_audit_events', 'SELECT')
     OR has_table_privilege('anon', 'public.public_quote_intake_audit_events', 'INSERT')
     OR has_table_privilege('authenticated', 'public.public_quote_intake_audit_events', 'INSERT')
     OR has_table_privilege('authenticated', 'public.public_quote_intake_audit_events', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.public_quote_intake_audit_events', 'DELETE')
     OR has_table_privilege('authenticated', 'public.public_quote_intake_audit_events', 'TRUNCATE')
     OR has_table_privilege('authenticated', 'public.public_quote_intake_audit_events', 'REFERENCES')
     OR has_table_privilege('authenticated', 'public.public_quote_intake_audit_events', 'TRIGGER')
     OR NOT has_table_privilege('authenticated', 'public.public_quote_intake_audit_events', 'SELECT')
     OR has_table_privilege('service_role', 'public.public_quote_intake_audit_events', 'UPDATE')
     OR has_table_privilege('service_role', 'public.public_quote_intake_audit_events', 'DELETE')
     OR has_table_privilege('service_role', 'public.public_quote_intake_audit_events', 'TRUNCATE')
     OR has_table_privilege('service_role', 'public.public_quote_intake_audit_events', 'REFERENCES')
     OR has_table_privilege('service_role', 'public.public_quote_intake_audit_events', 'TRIGGER') THEN
    RAISE EXCEPTION 'public quote audit table grants are invalid';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t
    WHERE t.tgrelid = 'public.public_quote_intake_audit_events'::regclass
      AND t.tgname = 'public_quote_intake_audit_append_only'
      AND NOT t.tgisinternal
  ) THEN
    RAISE EXCEPTION 'public quote audit append-only trigger is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_index i
    WHERE i.indexrelid = 'public.public_quote_intake_audit_events_submission_idx'::regclass
      AND i.indrelid = 'public.public_quote_intake_audit_events'::regclass
      AND i.indisvalid
      AND i.indisready
  ) THEN
    RAISE EXCEPTION 'public quote audit submission index is missing or invalid';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='public_quote_intake_audit_events'
      AND policyname='public_quote_intake_audit_internal_staff_read'
      AND cmd='SELECT' AND roles @> ARRAY['authenticated']::name[]
  ) THEN
    RAISE EXCEPTION 'public quote audit staff read policy is missing';
  END IF;
END;
$postcheck$;
