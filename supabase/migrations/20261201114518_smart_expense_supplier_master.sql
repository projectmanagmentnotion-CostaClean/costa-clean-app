begin;

do $preflight$
begin
  if to_regclass('public.expenses') is null
     or to_regclass('public.audit_events') is null
     or to_regprocedure('public.expense_staff_access(boolean)') is null
     or to_regprocedure('public.record_audit_event(text,text,text,text[],jsonb,jsonb)') is null then
    raise exception 'supplier master preflight failed: expense, audit or staff contracts missing';
  end if;
end;
$preflight$;

create table public.expense_suppliers (
  id uuid primary key default gen_random_uuid(),
  legal_name text not null check (char_length(btrim(legal_name)) between 1 and 250),
  trading_name text check (trading_name is null or char_length(trading_name) <= 250),
  tax_id text check (tax_id is null or char_length(btrim(tax_id)) between 1 and 40),
  normalized_tax_id text generated always as (
    nullif(upper(regexp_replace(coalesce(tax_id, ''), '[^A-Za-z0-9]', '', 'g')), '')
  ) stored,
  contact_name text check (contact_name is null or char_length(contact_name) <= 250),
  email text check (email is null or char_length(email) <= 320),
  phone text check (phone is null or char_length(phone) <= 80),
  website text check (website is null or char_length(website) <= 500),
  address text check (address is null or char_length(address) <= 1000),
  notes text check (notes is null or char_length(notes) <= 2000),
  status text not null default 'active' check (status in ('active', 'archived')),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Deliberately non-unique: tax-id matches are advisory and must not prevent
-- a human from recording a distinct supplier after reviewing a possible match.
create index expense_suppliers_active_tax_id_idx
  on public.expense_suppliers (normalized_tax_id)
  where normalized_tax_id is not null and status = 'active';
create index expense_suppliers_legal_name_search_idx
  on public.expense_suppliers using btree (lower(legal_name));

alter table public.expense_suppliers enable row level security;
alter table public.expense_suppliers force row level security;
revoke all on public.expense_suppliers from public, anon;
grant select, insert, update on public.expense_suppliers to authenticated;
grant select, insert, update on public.expense_suppliers to service_role;

create policy expense_suppliers_internal_read
  on public.expense_suppliers for select to authenticated
  using (public.expense_staff_access(false));
create policy expense_suppliers_financial_insert
  on public.expense_suppliers for insert to authenticated
  with check (public.expense_staff_access(true) and created_by = (select auth.uid()));
create policy expense_suppliers_financial_update
  on public.expense_suppliers for update to authenticated
  using (public.expense_staff_access(true))
  with check (public.expense_staff_access(true));

alter table public.expenses add column supplier_id uuid;
alter table public.expenses
  add constraint expenses_supplier_id_fkey
  foreign key (supplier_id) references public.expense_suppliers(id) on delete restrict;
create index expenses_supplier_id_date_idx on public.expenses (supplier_id, expense_date desc) where supplier_id is not null;

alter table public.audit_events drop constraint if exists audit_events_entity_type_check;
alter table public.audit_events add constraint audit_events_entity_type_check
  check (entity_type = any (array['lead','quote','invoice','payment','expense','property','alert','expense_supplier']::text[]));

create or replace function public.audit_expense_supplier_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_fields text[] := array[]::text[];
  v_values jsonb := '{}'::jsonb;
begin
  if tg_op = 'INSERT' then
    v_fields := array['legal_name', 'trading_name', 'tax_id', 'contact_name', 'email', 'phone', 'website', 'address', 'notes', 'status'];
    v_values := jsonb_build_object('legal_name', new.legal_name, 'trading_name', new.trading_name,
      'tax_id', new.tax_id, 'contact_name', new.contact_name, 'email', new.email,
      'phone', new.phone, 'website', new.website, 'address', new.address, 'notes', new.notes, 'status', new.status);
  else
    if old.id is distinct from new.id
       or old.created_by is distinct from new.created_by
       or old.created_at is distinct from new.created_at then
      raise exception 'expense_supplier_identity_is_immutable' using errcode = '22023';
    end if;
    if old.legal_name is distinct from new.legal_name then v_fields := array_append(v_fields, 'legal_name'); v_values := v_values || jsonb_build_object('legal_name', new.legal_name); end if;
    if old.trading_name is distinct from new.trading_name then v_fields := array_append(v_fields, 'trading_name'); v_values := v_values || jsonb_build_object('trading_name', new.trading_name); end if;
    if old.tax_id is distinct from new.tax_id then v_fields := array_append(v_fields, 'tax_id'); v_values := v_values || jsonb_build_object('tax_id', new.tax_id); end if;
    if old.contact_name is distinct from new.contact_name then v_fields := array_append(v_fields, 'contact_name'); v_values := v_values || jsonb_build_object('contact_name', new.contact_name); end if;
    if old.email is distinct from new.email then v_fields := array_append(v_fields, 'email'); v_values := v_values || jsonb_build_object('email', new.email); end if;
    if old.phone is distinct from new.phone then v_fields := array_append(v_fields, 'phone'); v_values := v_values || jsonb_build_object('phone', new.phone); end if;
    if old.website is distinct from new.website then v_fields := array_append(v_fields, 'website'); v_values := v_values || jsonb_build_object('website', new.website); end if;
    if old.address is distinct from new.address then v_fields := array_append(v_fields, 'address'); v_values := v_values || jsonb_build_object('address', new.address); end if;
    if old.notes is distinct from new.notes then v_fields := array_append(v_fields, 'notes'); v_values := v_values || jsonb_build_object('notes', new.notes); end if;
    if old.status is distinct from new.status then v_fields := array_append(v_fields, 'status'); v_values := v_values || jsonb_build_object('status', new.status); end if;
    if cardinality(v_fields) = 0 then return new; end if;
  end if;

  new.updated_at := now();
  perform public.record_audit_event(
    'expense_supplier', new.id::text, 'upsert', v_fields, v_values,
    jsonb_build_object('operation', 'expense_supplier_master', 'source_table', 'expense_suppliers')
  );
  return new;
end;
$$;

alter function public.audit_expense_supplier_change() owner to postgres;
revoke all on function public.audit_expense_supplier_change() from public, anon, authenticated;

create trigger expense_suppliers_audit_after_write
  before insert or update on public.expense_suppliers
  for each row execute function public.audit_expense_supplier_change();

commit;
