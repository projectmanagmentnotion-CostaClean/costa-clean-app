-- A classified intake may update customer_type only on the lead created by
-- that same public submission. A phone/email match must retain the existing
-- lead's classification and identity for staff review.
DO $preflight$
BEGIN
  IF to_regclass('public.leads') IS NULL
    OR to_regclass('public.intake_submissions') IS NULL
    OR to_regclass('public.lead_drafts') IS NULL THEN
    RAISE EXCEPTION 'CRM customer type forward-fix requires leads, intake_submissions and lead_drafts';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'leads'
      AND column_name = 'public_intake_last_submission_id'
  ) THEN
    RAISE EXCEPTION 'CRM customer type forward-fix requires public.leads.public_intake_last_submission_id';
  END IF;

  IF to_regprocedure('public.create_crm_draft_from_classified_public_intake()') IS NULL THEN
    RAISE EXCEPTION 'CRM classified intake trigger function is missing';
  END IF;
END
$preflight$;

CREATE OR REPLACE FUNCTION public.create_crm_draft_from_classified_public_intake()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_customer_type text := NEW.normalized_input->>'customerType';
  v_submission_id text := nullif(trim(NEW.raw_payload->>'submission_id'), '');
  v_lead_created_for_submission boolean := false;
  v_draft_id uuid;
BEGIN
  IF NEW.source <> 'public_quote_request'
    OR NEW.raw_payload->>'version' <> 'cp42b-v2'
    OR v_customer_type IS NULL THEN
    RETURN NEW;
  END IF;

  IF v_customer_type NOT IN ('particular', 'empresa') THEN
    RAISE EXCEPTION 'public_quote_customer_type_invalid';
  END IF;

  IF v_submission_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.leads AS l
      WHERE l.id = NEW.lead_id
        AND l.public_intake_last_submission_id::text = v_submission_id
    )
    INTO v_lead_created_for_submission;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.leads AS l WHERE l.id = NEW.lead_id) THEN
    RAISE EXCEPTION 'public_quote_customer_type_lead_missing';
  END IF;

  -- The source submission UUID is stamped on a newly created public lead.
  -- Never classify a matched, previously existing lead from public input.
  IF v_lead_created_for_submission THEN
    UPDATE public.leads AS l
    SET customer_type = v_customer_type
    WHERE l.id = NEW.lead_id
      AND l.customer_type IS NULL;
  END IF;

  INSERT INTO public.lead_drafts (
    intake_submission_id,
    suggested_full_name,
    phone,
    email,
    city,
    postal_code,
    status,
    matched_lead_id,
    normalized_input,
    quote_draft_seed,
    pricing_breakdown
  ) VALUES (
    NEW.id,
    coalesce(NEW.normalized_input->>'fullName', ''),
    coalesce(NEW.normalized_input->>'phone', ''),
    nullif(NEW.normalized_input->>'email', ''),
    nullif(NEW.normalized_input->>'city', ''),
    nullif(NEW.normalized_input->>'postalCode', ''),
    CASE WHEN v_lead_created_for_submission THEN 'ready_for_review' ELSE 'matched_existing_lead' END,
    NEW.lead_id,
    NEW.normalized_input,
    jsonb_strip_nulls(jsonb_build_object(
      'status', 'draft',
      'serviceSummary', concat_ws(' · ',
        nullif(NEW.normalized_input->>'serviceNeedLabel', ''),
        nullif(NEW.normalized_input->>'serviceFrequencyLabel', ''),
        nullif(NEW.normalized_input->>'propertyType', ''),
        nullif(NEW.normalized_input->>'sqmBand', '')
      ),
      'notes', nullif(NEW.normalized_input->>'scopeNotes', ''),
      'requestedServiceDate', nullif(NEW.normalized_input->>'requestedServiceDate', ''),
      'preferredTimeSlot', nullif(NEW.normalized_input->>'preferredTimeSlot', ''),
      'preferredQuoteChannel', coalesce(NEW.normalized_input->>'preferredQuoteChannel', 'unknown')
    )),
    '{}'::jsonb
  ) RETURNING id INTO v_draft_id;

  UPDATE public.intake_submissions
  SET lead_draft_id = v_draft_id
  WHERE id = NEW.id;

  RETURN NEW;
END;
$$;

DO $postcheck$
DECLARE
  v_definition text;
BEGIN
  SELECT lower(pg_get_functiondef('public.create_crm_draft_from_classified_public_intake()'::regprocedure))
  INTO v_definition;

  IF position('public_intake_last_submission_id' IN v_definition) = 0
    OR position('matched_existing_lead' IN v_definition) = 0
    OR position('l.customer_type is null' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'CRM customer type matched-lead guard postcheck failed';
  END IF;
END
$postcheck$;
