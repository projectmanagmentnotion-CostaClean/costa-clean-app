\set ON_ERROR_STOP on

-- Run only against a fresh disposable PostgreSQL database named exactly
-- costa_public_quote_transaction_proof. The proof rolls back all rows/schema.
DO $guard$
BEGIN
  IF current_database() <> 'costa_public_quote_transaction_proof' THEN
    RAISE EXCEPTION 'Refusing to run public quote proof outside its disposable database';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
  ) THEN
    RAISE EXCEPTION 'Refusing to run public quote proof in a non-empty public schema';
  END IF;
END
$guard$;

BEGIN;

CREATE TABLE public.leads (
  id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  full_name text NOT NULL,
  phone text NOT NULL,
  email text,
  service_type text NOT NULL,
  property_type text,
  city text,
  postal_code text,
  notes text,
  status text NOT NULL DEFAULT 'new',
  normalized_phone text,
  public_intake_last_submission_id uuid,
  public_intake_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  customer_type text
);

CREATE TABLE public.intake_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL,
  status text NOT NULL DEFAULT 'reviewing',
  submitted_at timestamptz,
  normalized_input jsonb NOT NULL DEFAULT '{}'::jsonb,
  raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_field_map jsonb NOT NULL DEFAULT '{}'::jsonb,
  pricing_breakdown jsonb NOT NULL DEFAULT '{}'::jsonb,
  lead_draft_id uuid,
  lead_id text,
  quote_id text,
  external_source_key text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX intake_submissions_external_source_key_idx
  ON public.intake_submissions (external_source_key) WHERE external_source_key IS NOT NULL;

CREATE TABLE public.lead_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  intake_submission_id uuid NOT NULL REFERENCES public.intake_submissions(id),
  suggested_full_name text NOT NULL,
  phone text NOT NULL,
  email text,
  city text,
  postal_code text,
  status text NOT NULL,
  matched_lead_id text,
  normalized_input jsonb NOT NULL,
  quote_draft_seed jsonb NOT NULL,
  pricing_breakdown jsonb NOT NULL,
  ai_email_draft text,
  ai_whatsapp_draft text,
  ai_draft_status text NOT NULL DEFAULT 'not_generated',
  ai_generation_metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE FUNCTION public.create_crm_draft_from_classified_public_intake()
RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;

CREATE SCHEMA portal_private;
CREATE FUNCTION portal_private.is_active_internal_staff(uuid)
RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
GRANT USAGE ON SCHEMA portal_private TO authenticated;
GRANT EXECUTE ON FUNCTION portal_private.is_active_internal_staff(uuid) TO authenticated;

\ir ../migrations/20261222110000_public_quote_request_transactional_audit.sql

DO $permission_checks$
BEGIN
  IF has_function_privilege('anon', 'public.submit_public_quote_request_transactional(uuid,jsonb)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.submit_public_quote_request_transactional(uuid,jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.submit_public_quote_request_transactional(uuid,jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'RPC execute privilege boundary failed';
  END IF;
END
$permission_checks$;

SET ROLE service_role;
SELECT public.submit_public_quote_request_transactional(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  '{"normalizedInput":{"fullName":"Synthetic New","phone":"+34000000001","email":"new@example.invalid","city":"Test City","postalCode":"08001","submittedAt":"2026-12-22T10:00:00Z","consentQuoteProcessing":true,"customerType":"empresa"},"rawPayload":{"source":"public_quote_form","submissionId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"},"consents":{"privacyNoticeAccepted":true},"sourceFieldMap":{},"pricingBreakdown":{"version":"proof-v1"},"normalizedPhone":"+34000000001","serviceType":"turnover","propertyType":"apartment","leadNotes":"synthetic","quoteDraftSeed":{"status":"draft"},"communicationDrafts":{"ai_draft_status":"not_generated","ai_generation_metadata":{}}}'::jsonb
);
RESET ROLE;

DO $new_checks$
DECLARE v_lead_id text;
BEGIN
  SELECT l.id INTO v_lead_id FROM public.leads l WHERE l.normalized_phone = '+34000000001';
  IF v_lead_id IS NULL OR (SELECT customer_type FROM public.leads WHERE id=v_lead_id) <> 'empresa' THEN
    RAISE EXCEPTION 'new lead was not created/classified';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.lead_drafts d
    JOIN public.intake_submissions i ON i.id=d.intake_submission_id
    WHERE i.external_source_key='public_quote_form:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
      AND i.status='converted' AND i.lead_id=v_lead_id AND d.status='ready_for_review'
  ) THEN RAISE EXCEPTION 'new lead draft/intake link is incomplete'; END IF;
  IF (SELECT count(*) FROM public.public_quote_intake_audit_events WHERE event_type='accepted') <> 1 THEN
    RAISE EXCEPTION 'accepted intake audit event missing';
  END IF;
END
$new_checks$;

SET ROLE authenticated;
DO $rls_check$
BEGIN
  IF (SELECT count(*) FROM public.public_quote_intake_audit_events) <> 0 THEN
    RAISE EXCEPTION 'inactive authenticated user can read intake audit';
  END IF;
END
$rls_check$;
RESET ROLE;

SET ROLE service_role;
SELECT public.submit_public_quote_request_transactional(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  '{"normalizedInput":{"fullName":"Synthetic New","phone":"+34000000001","email":"new@example.invalid","city":"Test City","postalCode":"08001","submittedAt":"2026-12-22T10:03:00Z","consentQuoteProcessing":true,"customerType":"empresa"},"rawPayload":{"source":"public_quote_form","submissionId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"},"consents":{"privacyNoticeAccepted":true},"sourceFieldMap":{},"pricingBreakdown":{"version":"proof-v1"},"normalizedPhone":"+34000000001","serviceType":"turnover","propertyType":"apartment","leadNotes":"synthetic","quoteDraftSeed":{"status":"draft"},"communicationDrafts":{"ai_draft_status":"not_generated","ai_generation_metadata":{}}}'::jsonb
);
RESET ROLE;

DO $replay_checks$
BEGIN
  IF (SELECT count(*) FROM public.intake_submissions) <> 1
     OR (SELECT count(*) FROM public.lead_drafts) <> 1
     OR (SELECT count(*) FROM public.public_quote_intake_audit_events WHERE event_type='replayed') <> 1 THEN
    RAISE EXCEPTION 'exact idempotent replay did not append one replay event without duplicates';
  END IF;
END
$replay_checks$;

INSERT INTO public.leads (id, full_name, phone, email, service_type, normalized_phone, customer_type)
VALUES ('existing-synthetic', 'Original Lead', '+34000000002', 'original@example.invalid', 'recurring', '+34000000002', 'particular');

SET ROLE service_role;
SELECT public.submit_public_quote_request_transactional(
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  '{"normalizedInput":{"fullName":"Different Requester","phone":"+34000000002","email":"other@example.invalid","city":"Other City","postalCode":"08002","submittedAt":"2026-12-22T10:04:00Z","consentQuoteProcessing":true,"customerType":"empresa"},"rawPayload":{"source":"public_quote_form","submissionId":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"},"consents":{"privacyNoticeAccepted":true},"sourceFieldMap":{},"pricingBreakdown":{"version":"proof-v1"},"normalizedPhone":"+34000000002","serviceType":"turnover","propertyType":"apartment","leadNotes":"synthetic","quoteDraftSeed":{"status":"draft"},"communicationDrafts":{"ai_draft_status":"not_generated","ai_generation_metadata":{}}}'::jsonb
);
RESET ROLE;

DO $match_checks$
BEGIN
  IF (SELECT customer_type FROM public.leads WHERE id='existing-synthetic') <> 'particular'
     OR (SELECT full_name FROM public.leads WHERE id='existing-synthetic') <> 'Original Lead'
     OR NOT EXISTS (
       SELECT 1 FROM public.lead_drafts d JOIN public.intake_submissions i ON i.id=d.intake_submission_id
       WHERE i.external_source_key='public_quote_form:bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
         AND d.status='matched_existing_lead' AND d.matched_lead_id='existing-synthetic'
         AND d.normalized_input->>'customerType'='empresa'
     ) THEN RAISE EXCEPTION 'matched existing lead was modified or draft linkage is incorrect';
  END IF;
END
$match_checks$;

INSERT INTO public.leads (id, full_name, phone, email, service_type, normalized_phone, customer_type)
VALUES
  ('conflict-phone-lead', 'Phone Owner', '+34000000003', 'phone-owner@example.invalid', 'recurring', '+34000000003', 'particular'),
  ('conflict-email-lead', 'Email Owner', '+34000000004', 'shared@example.invalid', 'recurring', '+34000000004', 'empresa');

DO $ambiguous_match_check$
BEGIN
  BEGIN
    PERFORM public.submit_public_quote_request_transactional(
      'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      '{"normalizedInput":{"fullName":"Synthetic Conflict","phone":"+34000000003","email":"shared@example.invalid","submittedAt":"2026-12-22T10:05:00Z","consentQuoteProcessing":true,"customerType":"empresa"},"rawPayload":{"source":"public_quote_form","submissionId":"cccccccc-cccc-4ccc-8ccc-cccccccccccc"},"consents":{"privacyNoticeAccepted":true},"sourceFieldMap":{},"pricingBreakdown":{"version":"proof-v1"},"normalizedPhone":"+34000000003","serviceType":"turnover","propertyType":"apartment","leadNotes":"synthetic","quoteDraftSeed":{},"communicationDrafts":{}}'::jsonb
    );
    RAISE EXCEPTION 'ambiguous phone/email identity unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    IF SQLERRM <> 'public_quote_identity_match_conflict' THEN RAISE; END IF;
  END;

  IF EXISTS (SELECT 1 FROM public.intake_submissions WHERE external_source_key='public_quote_form:cccccccc-cccc-4ccc-8ccc-cccccccccccc')
     OR (SELECT customer_type FROM public.leads WHERE id='conflict-phone-lead') <> 'particular'
     OR (SELECT customer_type FROM public.leads WHERE id='conflict-email-lead') <> 'empresa' THEN
    RAISE EXCEPTION 'ambiguous identity conflict left partial writes or changed a lead';
  END IF;
END
$ambiguous_match_check$;

DO $append_only_check$
BEGIN
  BEGIN
    UPDATE public.public_quote_intake_audit_events SET metadata='{}'::jsonb;
    RAISE EXCEPTION 'audit update unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
  END;
END
$append_only_check$;

ROLLBACK;
