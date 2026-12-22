\set ON_ERROR_STOP on

-- Run only against a fresh disposable PostgreSQL database named exactly
-- costa_crm_match_guard_proof. The whole proof, including its schema, rolls
-- back when this script completes. No Supabase project is involved.
DO $guard$
BEGIN
  IF current_database() <> 'costa_crm_match_guard_proof' THEN
    RAISE EXCEPTION 'Refusing to run CRM match-guard proof outside its disposable database';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
  ) THEN
    RAISE EXCEPTION 'Refusing to run CRM match-guard proof in a non-empty public schema';
  END IF;
END
$guard$;

BEGIN;

CREATE TABLE public.leads (
  id text PRIMARY KEY,
  full_name text NOT NULL,
  phone text NOT NULL,
  customer_type text,
  public_intake_last_submission_id uuid
);

CREATE TABLE public.intake_submissions (
  id uuid PRIMARY KEY,
  source text NOT NULL,
  normalized_input jsonb NOT NULL,
  raw_payload jsonb NOT NULL,
  lead_id text NOT NULL REFERENCES public.leads(id),
  lead_draft_id uuid
);

CREATE TABLE public.lead_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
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
  pricing_breakdown jsonb NOT NULL
);

CREATE FUNCTION public.create_crm_draft_from_classified_public_intake()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN NEW;
END;
$$;

CREATE TRIGGER intake_submissions_create_classified_crm_draft
AFTER INSERT ON public.intake_submissions
FOR EACH ROW
EXECUTE FUNCTION public.create_crm_draft_from_classified_public_intake();

\ir ../migrations/20261222100000_preserve_existing_lead_customer_type_on_intake_match.sql

INSERT INTO public.leads (id, full_name, phone, public_intake_last_submission_id)
VALUES (
  'proof-new-lead',
  'New synthetic lead',
  '+34000000001',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
);

INSERT INTO public.intake_submissions (
  id, source, normalized_input, raw_payload, lead_id
)
VALUES (
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'public_quote_request',
  '{"customerType":"empresa","fullName":"New synthetic lead","phone":"+34000000001","consentQuoteProcessing":true}',
  '{"version":"cp42b-v2","submission_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"}',
  'proof-new-lead'
);

DO $new_lead_checks$
BEGIN
  IF (SELECT customer_type FROM public.leads WHERE id = 'proof-new-lead') <> 'empresa' THEN
    RAISE EXCEPTION 'new lead created by this submission was not classified';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.lead_drafts d
    JOIN public.intake_submissions i ON i.id = d.intake_submission_id
    WHERE i.id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
      AND d.status = 'ready_for_review'
      AND d.matched_lead_id = 'proof-new-lead'
      AND i.lead_draft_id = d.id
  ) THEN
    RAISE EXCEPTION 'new lead did not receive a linked ready_for_review draft';
  END IF;
END
$new_lead_checks$;

INSERT INTO public.leads (
  id, full_name, phone, customer_type, public_intake_last_submission_id
)
VALUES (
  'proof-existing-lead',
  'Existing synthetic lead',
  '+34000000002',
  'particular',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
);

INSERT INTO public.intake_submissions (
  id, source, normalized_input, raw_payload, lead_id
)
VALUES (
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  'public_quote_request',
  '{"customerType":"empresa","fullName":"Different synthetic requester","phone":"+34000000002","consentQuoteProcessing":true}',
  '{"version":"cp42b-v2","submission_id":"cccccccc-cccc-4ccc-8ccc-cccccccccccc"}',
  'proof-existing-lead'
);

DO $existing_lead_checks$
BEGIN
  IF (SELECT customer_type FROM public.leads WHERE id = 'proof-existing-lead') <> 'particular' THEN
    RAISE EXCEPTION 'matched existing lead was reclassified';
  END IF;

  IF (SELECT full_name FROM public.leads WHERE id = 'proof-existing-lead') <> 'Existing synthetic lead' THEN
    RAISE EXCEPTION 'matched existing lead identity was changed';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.lead_drafts d
    JOIN public.intake_submissions i ON i.id = d.intake_submission_id
    WHERE i.id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
      AND d.status = 'matched_existing_lead'
      AND d.matched_lead_id = 'proof-existing-lead'
      AND d.normalized_input->>'customerType' = 'empresa'
      AND i.lead_draft_id = d.id
  ) THEN
    RAISE EXCEPTION 'matched request did not retain its submitted classification in a linked review draft';
  END IF;
END
$existing_lead_checks$;

ROLLBACK;
\echo CRM match-guard disposable proof: PASS (four state assertions)
