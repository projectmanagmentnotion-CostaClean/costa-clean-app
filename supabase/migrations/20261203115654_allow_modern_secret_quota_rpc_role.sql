-- Modern Supabase sb_secret API keys reach PostgREST using the service role
-- without carrying a legacy service_role JWT claim. Keep the existing JWT
-- check for legacy keys and additionally accept only the effective service_role
-- PostgreSQL role. EXECUTE grants remain unchanged and restricted.
DO $preflight$
DECLARE
  v_acl aclitem[];
BEGIN
  IF to_regprocedure('public.reserve_expense_ai_extraction_usage(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'reserve_expense_ai_extraction_usage is missing';
  END IF;

  IF NOT has_function_privilege('service_role', 'public.reserve_expense_ai_extraction_usage(uuid,uuid)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.reserve_expense_ai_extraction_usage(uuid,uuid)', 'EXECUTE')
    OR has_function_privilege('anon', 'public.reserve_expense_ai_extraction_usage(uuid,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'unexpected expense AI usage RPC execute grants';
  END IF;

  SELECT p.proacl INTO v_acl
  FROM pg_proc AS p
  WHERE p.oid = 'public.reserve_expense_ai_extraction_usage(uuid,uuid)'::regprocedure;
  IF EXISTS (
    SELECT 1
    FROM aclexplode(coalesce(v_acl, acldefault('f', (SELECT proowner FROM pg_proc WHERE oid = 'public.reserve_expense_ai_extraction_usage(uuid,uuid)'::regprocedure)))) AS grant_row
    WHERE grant_row.grantee = 0
  ) THEN
    RAISE EXCEPTION 'PUBLIC execute grant detected on expense AI usage RPC';
  END IF;
END
$preflight$;

CREATE OR REPLACE FUNCTION public.reserve_expense_ai_extraction_usage(p_extraction_id uuid, p_user_id uuid)
RETURNS TABLE(allowed boolean, user_requests_today integer, project_requests_today integer, resets_at timestamp with time zone)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_day date := (pg_catalog.now() at time zone 'UTC')::date;
  v_start timestamptz := (v_day::timestamp at time zone 'UTC');
  v_end timestamptz := ((v_day + 1)::timestamp at time zone 'UTC');
  v_user_count integer;
  v_project_count integer;
  v_existing boolean;
BEGIN
  IF pg_catalog.current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
    AND pg_catalog.current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'service_role_required' USING errcode = '42501';
  END IF;
  IF p_extraction_id IS NULL OR p_user_id IS NULL THEN
    RAISE EXCEPTION 'expense_ai_usage_input_invalid' USING errcode = '22023';
  END IF;

  -- Serialize the small daily budget counter so concurrent requests cannot
  -- exceed either cap. The request is charged before the external AI call.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('expense-ai-budget:' || v_day::text, 0)
  );

  SELECT EXISTS (
    SELECT 1 FROM public.expense_ai_extraction_usage AS usage
    WHERE usage.extraction_id = p_extraction_id AND usage.user_id = p_user_id
  ) INTO v_existing;
  SELECT count(*)::integer INTO v_user_count FROM public.expense_ai_extraction_usage AS usage
   WHERE usage.user_id = p_user_id AND usage.created_at >= v_start AND usage.created_at < v_end;
  SELECT count(*)::integer INTO v_project_count FROM public.expense_ai_extraction_usage AS usage
   WHERE usage.created_at >= v_start AND usage.created_at < v_end;

  IF v_existing THEN
    RETURN QUERY SELECT true, v_user_count, v_project_count, v_end;
    RETURN;
  END IF;
  IF v_user_count >= 5 OR v_project_count >= 30 THEN
    RETURN QUERY SELECT false, v_user_count, v_project_count, v_end;
    RETURN;
  END IF;

  INSERT INTO public.expense_ai_extraction_usage (extraction_id, user_id)
  VALUES (p_extraction_id, p_user_id);
  RETURN QUERY SELECT true, v_user_count + 1, v_project_count + 1, v_end;
END;
$function$;

DO $postcheck$
DECLARE
  v_definition text;
  v_acl aclitem[];
BEGIN
  IF NOT has_function_privilege('service_role', 'public.reserve_expense_ai_extraction_usage(uuid,uuid)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.reserve_expense_ai_extraction_usage(uuid,uuid)', 'EXECUTE')
    OR has_function_privilege('anon', 'public.reserve_expense_ai_extraction_usage(uuid,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'expense AI usage RPC grants changed unexpectedly';
  END IF;

  SELECT pg_get_functiondef(p.oid), p.proacl INTO v_definition, v_acl
  FROM pg_proc AS p
  WHERE p.oid = 'public.reserve_expense_ai_extraction_usage(uuid,uuid)'::regprocedure;

  IF position('SECURITY DEFINER' IN v_definition) = 0
    OR position('v_user_count >= 5 OR v_project_count >= 30' IN v_definition) = 0
    OR position('pg_advisory_xact_lock' IN v_definition) = 0
    OR position('request.jwt.claim.role' IN v_definition) = 0
    OR position('current_setting(''role'', true)' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'expense AI usage RPC security or quota contract changed unexpectedly';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM aclexplode(coalesce(v_acl, acldefault('f', (SELECT proowner FROM pg_proc WHERE oid = 'public.reserve_expense_ai_extraction_usage(uuid,uuid)'::regprocedure)))) AS grant_row
    WHERE grant_row.grantee = 0
  ) THEN
    RAISE EXCEPTION 'PUBLIC execute grant detected on expense AI usage RPC';
  END IF;
END
$postcheck$;
