-- Restrict CRM intake tables to active internal staff. Public intake must use
-- the signed server endpoint (service_role), never direct anon table access.
DO $preflight$
DECLARE
  v_table regclass;
  v_relname text;
BEGIN
  FOREACH v_relname IN ARRAY ARRAY['intake_submissions', 'lead_drafts'] LOOP
    v_table := to_regclass(format('public.%I', v_relname));
    IF v_table IS NULL THEN
      RAISE EXCEPTION 'Required CRM intake table public.% is missing', v_relname;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_class c
      WHERE c.oid = v_table AND c.relrowsecurity
    ) THEN
      RAISE EXCEPTION 'RLS must be enabled on public.% before applying this migration', v_relname;
    END IF;

    IF EXISTS (
      SELECT 1
      FROM pg_policies p
      WHERE p.schemaname = 'public'
        AND p.tablename = v_relname
        AND p.policyname NOT IN (
          'Authenticated users can manage intake submissions',
          'Public users can create intake submissions',
          'Authenticated users can manage lead drafts',
          'Internal staff manage',
          'CRM internal staff manage'
        )
    ) THEN
      RAISE EXCEPTION 'Unexpected RLS policy found on public.%; inspect before applying', v_relname;
    END IF;
  END LOOP;

  IF to_regprocedure('portal_private.is_active_internal_staff(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Required helper portal_private.is_active_internal_staff(uuid) is missing';
  END IF;
END
$preflight$;

DROP POLICY IF EXISTS "Authenticated users can manage intake submissions" ON public.intake_submissions;
DROP POLICY IF EXISTS "Public users can create intake submissions" ON public.intake_submissions;
DROP POLICY IF EXISTS "Internal staff manage" ON public.intake_submissions;
DROP POLICY IF EXISTS "CRM internal staff manage" ON public.intake_submissions;
DROP POLICY IF EXISTS "Authenticated users can manage lead drafts" ON public.lead_drafts;
DROP POLICY IF EXISTS "Internal staff manage" ON public.lead_drafts;
DROP POLICY IF EXISTS "CRM internal staff manage" ON public.lead_drafts;

CREATE POLICY "CRM internal staff manage"
  ON public.intake_submissions
  FOR ALL
  TO authenticated
  USING (portal_private.is_active_internal_staff(auth.uid()))
  WITH CHECK (portal_private.is_active_internal_staff(auth.uid()));

CREATE POLICY "CRM internal staff manage"
  ON public.lead_drafts
  FOR ALL
  TO authenticated
  USING (portal_private.is_active_internal_staff(auth.uid()))
  WITH CHECK (portal_private.is_active_internal_staff(auth.uid()));

-- RLS does not constrain TRUNCATE, REFERENCES, or TRIGGER privileges.
REVOKE ALL PRIVILEGES ON TABLE public.intake_submissions FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.lead_drafts FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.intake_submissions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.lead_drafts TO authenticated;

DO $postcheck$
DECLARE
  v_table text;
  v_policy_count integer;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['intake_submissions', 'lead_drafts'] LOOP
    SELECT count(*) INTO v_policy_count
    FROM pg_policies p
    WHERE p.schemaname = 'public'
      AND p.tablename = v_table
      AND p.policyname = 'CRM internal staff manage'
      AND p.cmd = 'ALL'
      AND p.roles = ARRAY['authenticated']::name[]
      AND p.qual = 'portal_private.is_active_internal_staff(auth.uid())'
      AND p.with_check = 'portal_private.is_active_internal_staff(auth.uid())';

    IF v_policy_count <> 1 THEN
      RAISE EXCEPTION 'Postcheck failed: expected canonical internal-staff policy on public.%', v_table;
    END IF;
  END LOOP;

  IF has_table_privilege('anon', 'public.intake_submissions', 'SELECT')
     OR has_table_privilege('anon', 'public.intake_submissions', 'INSERT')
     OR has_table_privilege('anon', 'public.lead_drafts', 'SELECT')
     OR has_table_privilege('anon', 'public.lead_drafts', 'INSERT') THEN
    RAISE EXCEPTION 'Postcheck failed: anon retains direct table access';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.intake_submissions', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.intake_submissions', 'INSERT')
     OR NOT has_table_privilege('authenticated', 'public.intake_submissions', 'UPDATE')
     OR NOT has_table_privilege('authenticated', 'public.intake_submissions', 'DELETE')
     OR NOT has_table_privilege('authenticated', 'public.lead_drafts', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.lead_drafts', 'INSERT')
     OR NOT has_table_privilege('authenticated', 'public.lead_drafts', 'UPDATE')
     OR NOT has_table_privilege('authenticated', 'public.lead_drafts', 'DELETE') THEN
    RAISE EXCEPTION 'Postcheck failed: authenticated CRUD grants missing';
  END IF;

  IF has_table_privilege('authenticated', 'public.intake_submissions', 'TRUNCATE')
     OR has_table_privilege('authenticated', 'public.intake_submissions', 'REFERENCES')
     OR has_table_privilege('authenticated', 'public.intake_submissions', 'TRIGGER')
     OR has_table_privilege('authenticated', 'public.lead_drafts', 'TRUNCATE')
     OR has_table_privilege('authenticated', 'public.lead_drafts', 'REFERENCES')
     OR has_table_privilege('authenticated', 'public.lead_drafts', 'TRIGGER') THEN
    RAISE EXCEPTION 'Postcheck failed: authenticated retains privilege outside row-level CRUD';
  END IF;

  IF NOT has_table_privilege('service_role', 'public.intake_submissions', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.intake_submissions', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.intake_submissions', 'UPDATE')
     OR NOT has_table_privilege('service_role', 'public.intake_submissions', 'DELETE')
     OR NOT has_table_privilege('service_role', 'public.lead_drafts', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.lead_drafts', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.lead_drafts', 'UPDATE')
     OR NOT has_table_privilege('service_role', 'public.lead_drafts', 'DELETE') THEN
    RAISE EXCEPTION 'Postcheck failed: service_role CRUD access was not preserved';
  END IF;
END
$postcheck$;
