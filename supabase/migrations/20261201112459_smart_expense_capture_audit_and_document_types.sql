begin;

do $preflight$
begin
  if to_regprocedure('public.expense_staff_access(boolean)') is null
     or to_regprocedure('public.record_audit_event(text,text,text,text[],jsonb,jsonb)') is null then
    raise exception 'smart expense capture preflight failed: staff authorization or audit contract missing';
  end if;
end;
$preflight$;

alter table public.expenses drop constraint if exists expenses_document_type_check;
alter table public.expenses add constraint expenses_document_type_check
  check (document_type = any (array['ticket', 'factura', 'recibo', 'nomina', 'seguro', 'cotizacion_tgss', 'otro']::text[]));

create table public.expense_vat_lines (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id) on delete cascade,
  line_number smallint not null check (line_number between 1 and 20),
  vat_rate numeric(6,2) not null check (vat_rate between 0 and 100),
  taxable_base numeric(12,2) not null check (taxable_base >= 0),
  vat_amount numeric(12,2) not null check (vat_amount >= 0),
  created_at timestamptz not null default now(),
  unique (expense_id, line_number)
);

alter table public.expense_vat_lines enable row level security;
alter table public.expense_vat_lines force row level security;
revoke all on public.expense_vat_lines from public, anon, authenticated;
grant select on public.expense_vat_lines to authenticated;
create policy expense_vat_lines_internal_read
  on public.expense_vat_lines for select to authenticated
  using (public.expense_staff_access(false));
create or replace function public.confirm_expense_capture(
  p_capture_session_id uuid,
  p_capture_document_id uuid,
  p_normalization_id uuid,
  p_authenticated_user_id uuid,
  p_idempotency_key text,
  p_duplicate_decision text,
  p_duplicate_expense_id uuid default null,
  p_payload jsonb default '{}'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, app_private, pg_temp
as $$
declare
  v_existing public.expense_capture_confirmations;
  v_session public.expense_capture_sessions;
  v_document public.expense_capture_documents;
  v_normalization public.expense_capture_normalizations;
  v_expense_id uuid;
  v_confirmation_id uuid;
  v_payload jsonb := coalesce(p_payload, '{}'::jsonb);
begin
  if p_authenticated_user_id is null or p_authenticated_user_id <> auth.uid()
     or not app_private.is_active_internal_staff(p_authenticated_user_id) then
    raise exception 'n55_confirmation_staff_required' using errcode = '42501';
  end if;
  -- This SECURITY DEFINER RPC can bypass table RLS. Keep CREATE_NEW aligned
  -- with the P0 financial role contract before any idempotent return or write.
  if p_duplicate_decision = 'CREATE_NEW' and not exists (
    select 1
      from public.internal_staff_memberships as membership
     where membership.user_id = p_authenticated_user_id
       and membership.status = 'active'
       and membership.revoked_at is null
       and app_private.internal_staff_role_can_write_financially(membership.role)
  ) then
    raise exception 'n55_financial_staff_required' using errcode = '42501';
  end if;
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) < 8 then
    raise exception 'n55_confirmation_idempotency_required' using errcode = '22023';
  end if;
  if p_duplicate_decision not in ('CREATE_NEW', 'USE_EXISTING') then
    raise exception 'n55_duplicate_decision_invalid' using errcode = '22023';
  end if;
  if p_duplicate_decision = 'USE_EXISTING' and p_duplicate_expense_id is null then
    raise exception 'n55_duplicate_expense_required' using errcode = '22023';
  end if;

  -- Validate ownership before acquiring the narrow session serialization lock.
  select * into v_session
  from public.expense_capture_sessions
  where id = p_capture_session_id and created_by = p_authenticated_user_id;
  if not found or v_session.status = 'CANCELLED' then
    raise exception 'n55_capture_session_not_found' using errcode = 'P0002';
  end if;

  -- Same-session confirmations serialize here. The idempotency lookup below
  -- must run after this lock so the second caller deterministically reuses the
  -- first caller's confirmation instead of leaking a unique violation.
  select * into v_session
  from public.expense_capture_sessions
  where id = p_capture_session_id and created_by = p_authenticated_user_id
  for update;
  if not found or v_session.status = 'CANCELLED' then
    raise exception 'n55_capture_session_not_found' using errcode = 'P0002';
  end if;

  select * into v_document
  from public.expense_capture_documents
  where id = p_capture_document_id and capture_session_id = p_capture_session_id;
  if not found then
    raise exception 'n55_capture_document_not_found' using errcode = 'P0002';
  end if;

  select n.* into v_normalization
  from public.expense_capture_normalizations n
  join public.expense_capture_extractions e on e.id = n.extraction_id
  where n.id = p_normalization_id and e.capture_document_id = p_capture_document_id
    and e.created_by = p_authenticated_user_id and n.status = 'SUCCEEDED'
  for update;
  if not found then
    raise exception 'n55_normalization_not_found' using errcode = 'P0002';
  end if;

  if jsonb_typeof(v_payload) <> 'object'
     or v_payload->>'confirmed' <> 'true'
     or coalesce(v_payload->>'currency', '') <> 'EUR'
     or nullif(btrim(v_payload->>'supplier_name'), '') is null
     or nullif(btrim(v_payload->>'description'), '') is null
     or nullif(btrim(v_payload->>'category'), '') is null
     or (v_payload->>'expense_date') !~ '^\d{4}-\d{2}-\d{2}$'
     or (v_payload->>'subtotal') !~ '^\d+(\.\d{1,2})?$'
     or (v_payload->>'tax_amount') !~ '^\d+(\.\d{1,2})?$'
     or (v_payload->>'total') !~ '^\d+(\.\d{1,2})?$'
     or jsonb_typeof(v_payload->'vat_lines') is distinct from 'array'
     or jsonb_array_length(v_payload->'vat_lines') > 20
     or exists (
       select 1 from jsonb_array_elements(v_payload->'vat_lines') as line(value)
       where jsonb_typeof(line.value) is distinct from 'object'
          or not (line.value ?& array['rate', 'base', 'tax'])
          or jsonb_typeof(line.value->'rate') is distinct from 'number'
          or jsonb_typeof(line.value->'base') is distinct from 'number'
          or jsonb_typeof(line.value->'tax') is distinct from 'number'
          or (line.value->>'rate')::numeric not between 0 and 100
          or (line.value->>'base')::numeric < 0
          or (line.value->>'tax')::numeric < 0
     ) then
    raise exception 'n55_confirmation_payload_invalid' using errcode = '22023';
  end if;

  -- Re-check idempotency while the session lock is held.
  select * into v_existing
  from public.expense_capture_confirmations
  where created_by = p_authenticated_user_id and idempotency_key = trim(p_idempotency_key);
  if found then
    if v_existing.capture_document_id <> p_capture_document_id
       or v_existing.payload <> v_payload
       or v_existing.duplicate_decision <> p_duplicate_decision then
      raise exception 'n55_confirmation_idempotency_mismatch' using errcode = '23505';
    end if;
    return jsonb_build_object('confirmation_id', v_existing.id, 'expense_id', v_existing.expense_id, 'reused', true);
  end if;

  if p_duplicate_decision = 'USE_EXISTING' then
    select id into v_expense_id from public.expenses where id = p_duplicate_expense_id;
    if not found then
      raise exception 'n55_duplicate_expense_not_found' using errcode = 'P0002';
    end if;
  else
    insert into public.expenses (
      expense_date, supplier_name, supplier_tax_id, category, description,
      document_type, reference_number, payment_method, payment_status, currency,
      subtotal, tax_rate, tax_amount, total, document_support_status,
      fiscal_review_status, fiscal_risk_level, notes, receipt_file_path, attachment_count
    ) values (
      (v_payload->>'expense_date')::date, btrim(v_payload->>'supplier_name'), nullif(btrim(v_payload->>'supplier_tax_id'), ''),
      btrim(v_payload->>'category'), btrim(v_payload->>'description'), coalesce(nullif(v_payload->>'document_type', ''), 'otro'),
      nullif(btrim(v_payload->>'reference_number'), ''), nullif(v_payload->>'payment_method', ''), coalesce(nullif(v_payload->>'payment_status', ''), 'paid'),
      'EUR', (v_payload->>'subtotal')::numeric, coalesce((v_payload->>'tax_rate')::numeric, 0), (v_payload->>'tax_amount')::numeric,
      (v_payload->>'total')::numeric, 'pending_review', 'pending', 'medium', nullif(btrim(v_payload->>'notes'), ''), v_document.storage_path, 1
    ) returning id into v_expense_id;
  end if;

  if p_duplicate_decision = 'CREATE_NEW' then
    insert into public.expense_vat_lines (expense_id, line_number, vat_rate, taxable_base, vat_amount)
    select v_expense_id, line.ordinality::smallint, (line.value->>'rate')::numeric,
           (line.value->>'base')::numeric, (line.value->>'tax')::numeric
      from jsonb_array_elements(v_payload->'vat_lines') with ordinality as line(value, ordinality);

    perform public.record_audit_event(
      'expense', v_expense_id::text, 'upsert',
      array['expense_date', 'supplier_name', 'supplier_tax_id', 'category', 'description', 'document_type', 'reference_number', 'payment_method', 'payment_status', 'currency', 'subtotal', 'tax_rate', 'tax_amount', 'total', 'vat_lines', 'document_support_status', 'fiscal_review_status', 'fiscal_risk_level', 'notes', 'receipt_file_path', 'attachment_count'],
      jsonb_build_object(
        'expense_date', v_payload->>'expense_date', 'supplier_name', v_payload->>'supplier_name',
        'supplier_tax_id', v_payload->>'supplier_tax_id', 'category', v_payload->>'category',
        'description', v_payload->>'description', 'document_type', coalesce(nullif(v_payload->>'document_type', ''), 'otro'),
        'reference_number', v_payload->>'reference_number', 'payment_method', v_payload->>'payment_method',
        'payment_status', coalesce(nullif(v_payload->>'payment_status', ''), 'paid'), 'currency', 'EUR',
        'subtotal', (v_payload->>'subtotal')::numeric, 'tax_rate', coalesce((v_payload->>'tax_rate')::numeric, 0),
        'tax_amount', (v_payload->>'tax_amount')::numeric, 'total', (v_payload->>'total')::numeric, 'vat_lines', v_payload->'vat_lines',
        'document_support_status', 'pending_review', 'fiscal_review_status', 'pending', 'fiscal_risk_level', 'medium',
        'notes', nullif(btrim(v_payload->>'notes'), ''), 'receipt_file_path', v_document.storage_path, 'attachment_count', 1
      ),
      jsonb_build_object('operation', 'confirm_expense_capture', 'capture_session_id', p_capture_session_id, 'capture_document_id', p_capture_document_id)
    );
  end if;
  insert into public.expense_capture_confirmations (
    capture_session_id, capture_document_id, normalization_id, created_by,
    idempotency_key, duplicate_decision, duplicate_expense_id, expense_id, payload
  ) values (
    p_capture_session_id, p_capture_document_id, p_normalization_id, p_authenticated_user_id,
    trim(p_idempotency_key), p_duplicate_decision, p_duplicate_expense_id, v_expense_id, v_payload
  ) returning id into v_confirmation_id;

  update public.expense_capture_sessions
  set status = 'COMPLETED', completed_expense_id = v_expense_id::text, updated_at = now()
  where id = p_capture_session_id and created_by = p_authenticated_user_id;

  return jsonb_build_object('confirmation_id', v_confirmation_id, 'expense_id', v_expense_id, 'reused', false);
end;
$$;
alter function public.confirm_expense_capture(uuid, uuid, uuid, uuid, text, text, uuid, jsonb) owner to postgres;
revoke all on function public.confirm_expense_capture(uuid, uuid, uuid, uuid, text, text, uuid, jsonb) from public, anon;
grant execute on function public.confirm_expense_capture(uuid, uuid, uuid, uuid, text, text, uuid, jsonb) to authenticated;

commit;
