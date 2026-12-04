begin;

create table public.expense_ai_extraction_usage (
  id uuid primary key default gen_random_uuid(),
  extraction_id uuid not null unique references public.expense_capture_extractions(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create index expense_ai_extraction_usage_daily_idx
  on public.expense_ai_extraction_usage (created_at desc, user_id);

alter table public.expense_ai_extraction_usage enable row level security;
alter table public.expense_ai_extraction_usage force row level security;
revoke all on public.expense_ai_extraction_usage from public, anon, authenticated;
grant select, insert on public.expense_ai_extraction_usage to service_role;

create or replace function public.reserve_expense_ai_extraction_usage(
  p_extraction_id uuid,
  p_user_id uuid
)
returns table (allowed boolean, user_requests_today integer, project_requests_today integer, resets_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_day date := (pg_catalog.now() at time zone 'UTC')::date;
  v_start timestamptz := (v_day::timestamp at time zone 'UTC');
  v_end timestamptz := ((v_day + 1)::timestamp at time zone 'UTC');
  v_user_count integer;
  v_project_count integer;
  v_existing boolean;
begin
  if pg_catalog.current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  if p_extraction_id is null or p_user_id is null then
    raise exception 'expense_ai_usage_input_invalid' using errcode = '22023';
  end if;

  -- Serialize the small daily budget counter so concurrent requests cannot
  -- exceed either cap. The request is charged before the external AI call.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('expense-ai-budget:' || v_day::text, 0)
  );

  select exists (
    select 1 from public.expense_ai_extraction_usage as usage
    where usage.extraction_id = p_extraction_id and usage.user_id = p_user_id
  ) into v_existing;
  select count(*)::integer into v_user_count from public.expense_ai_extraction_usage as usage
   where usage.user_id = p_user_id and usage.created_at >= v_start and usage.created_at < v_end;
  select count(*)::integer into v_project_count from public.expense_ai_extraction_usage as usage
   where usage.created_at >= v_start and usage.created_at < v_end;

  if v_existing then
    return query select true, v_user_count, v_project_count, v_end;
    return;
  end if;
  if v_user_count >= 5 or v_project_count >= 30 then
    return query select false, v_user_count, v_project_count, v_end;
    return;
  end if;

  insert into public.expense_ai_extraction_usage (extraction_id, user_id)
  values (p_extraction_id, p_user_id);
  return query select true, v_user_count + 1, v_project_count + 1, v_end;
end;
$$;

alter function public.reserve_expense_ai_extraction_usage(uuid, uuid) owner to postgres;
revoke all on function public.reserve_expense_ai_extraction_usage(uuid, uuid) from public, anon, authenticated;
grant execute on function public.reserve_expense_ai_extraction_usage(uuid, uuid) to service_role;

commit;
