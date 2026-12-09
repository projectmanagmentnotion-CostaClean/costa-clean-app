-- Keep the optional public Web customer classification structured through the
-- existing QA intake and CRM conversion path. Historical rows remain NULL.
alter table public.leads
  add column if not exists customer_type text;

alter table public.clients
  add column if not exists customer_type text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.leads'::regclass
      and conname = 'leads_customer_type_check'
  ) then
    alter table public.leads
      add constraint leads_customer_type_check
      check (customer_type is null or customer_type in ('particular', 'empresa'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.clients'::regclass
      and conname = 'clients_customer_type_check'
  ) then
    alter table public.clients
      add constraint clients_customer_type_check
      check (customer_type is null or customer_type in ('particular', 'empresa'));
  end if;
end;
$$;

create or replace function public.copy_customer_type_from_source_lead()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_customer_type text;
begin
  if new.source_lead_id is null or new.customer_type is not null then
    return new;
  end if;

  select l.customer_type
  into v_customer_type
  from public.leads as l
  where l.id = new.source_lead_id;

  if v_customer_type is not null then
    new.customer_type := v_customer_type;
  end if;

  return new;
end;
$$;

create trigger clients_copy_customer_type_from_source_lead
before insert or update of source_lead_id on public.clients
for each row execute function public.copy_customer_type_from_source_lead();

create or replace function public.create_crm_draft_from_classified_public_intake()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_customer_type text := new.normalized_input->>'customerType';
  v_draft_id uuid;
begin
  if new.source <> 'public_quote_request'
    or new.raw_payload->>'version' <> 'cp42b-v2'
    or v_customer_type is null then
    return new;
  end if;

  if v_customer_type not in ('particular', 'empresa') then
    raise exception 'public_quote_customer_type_invalid';
  end if;

  update public.leads
  set customer_type = v_customer_type
  where id = new.lead_id;

  if not found then
    raise exception 'public_quote_customer_type_lead_missing';
  end if;

  insert into public.lead_drafts (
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
  ) values (
    new.id,
    coalesce(new.normalized_input->>'fullName', ''),
    coalesce(new.normalized_input->>'phone', ''),
    nullif(new.normalized_input->>'email', ''),
    nullif(new.normalized_input->>'city', ''),
    nullif(new.normalized_input->>'postalCode', ''),
    'ready_for_review',
    new.lead_id,
    new.normalized_input,
    jsonb_strip_nulls(jsonb_build_object(
      'status', 'draft',
      'serviceSummary', concat_ws(' · ',
        nullif(new.normalized_input->>'serviceNeedLabel', ''),
        nullif(new.normalized_input->>'serviceFrequencyLabel', ''),
        nullif(new.normalized_input->>'propertyType', ''),
        nullif(new.normalized_input->>'sqmBand', '')
      ),
      'notes', nullif(new.normalized_input->>'scopeNotes', ''),
      'requestedServiceDate', nullif(new.normalized_input->>'requestedServiceDate', ''),
      'preferredTimeSlot', nullif(new.normalized_input->>'preferredTimeSlot', ''),
      'preferredQuoteChannel', coalesce(new.normalized_input->>'preferredQuoteChannel', 'unknown')
    )),
    '{}'::jsonb
  ) returning id into v_draft_id;

  update public.intake_submissions
  set lead_draft_id = v_draft_id
  where id = new.id;

  return new;
end;
$$;

create trigger intake_submissions_create_classified_crm_draft
after insert on public.intake_submissions
for each row execute function public.create_crm_draft_from_classified_public_intake();

revoke all on function public.copy_customer_type_from_source_lead() from public, anon, authenticated;
revoke all on function public.create_crm_draft_from_classified_public_intake() from public, anon, authenticated;
