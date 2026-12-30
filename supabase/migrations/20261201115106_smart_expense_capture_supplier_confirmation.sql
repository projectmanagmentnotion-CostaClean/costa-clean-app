begin;

do $preflight$
begin
  if to_regprocedure('public.confirm_expense_capture(uuid,uuid,uuid,uuid,text,text,uuid,jsonb)') is null
     or to_regclass('public.expense_suppliers') is null
     or to_regprocedure('public.expense_staff_access(boolean)') is null then
    raise exception 'supplier capture preflight failed: core confirmation or supplier master contracts missing';
  end if;
end;
$preflight$;

-- The wrapper delegates expense creation to the established idempotent RPC,
-- then links or creates the supplier in the same outer Postgres transaction.
create or replace function public.confirm_expense_capture_with_supplier(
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
  v_result jsonb;
  v_supplier_id uuid;
  v_expense_id uuid;
  v_supplier_decision text := coalesce(p_payload->>'supplier_master_decision', 'NONE');
  v_supplier jsonb := coalesce(p_payload->'supplier_master', '{}'::jsonb);
begin
  if p_authenticated_user_id is null or p_authenticated_user_id <> auth.uid()
     or not public.expense_staff_access(true) then
    raise exception 'n55_financial_staff_required' using errcode = '42501';
  end if;
  if v_supplier_decision not in ('CREATE_NEW', 'LINK_EXISTING', 'NONE')
     or (p_duplicate_decision = 'USE_EXISTING' and v_supplier_decision <> 'NONE') then
    raise exception 'n55_supplier_decision_invalid' using errcode = '22023';
  end if;
  if v_supplier_decision = 'LINK_EXISTING'
     and coalesce(p_payload->>'supplier_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    raise exception 'n55_supplier_id_invalid' using errcode = '22023';
  end if;
  if v_supplier_decision = 'CREATE_NEW'
     and (jsonb_typeof(v_supplier) is distinct from 'object'
       or nullif(btrim(v_supplier->>'legal_name'), '') is null
       or char_length(btrim(v_supplier->>'legal_name')) > 250) then
    raise exception 'n55_supplier_payload_invalid' using errcode = '22023';
  end if;

  v_result := public.confirm_expense_capture(
    p_capture_session_id, p_capture_document_id, p_normalization_id,
    p_authenticated_user_id, p_idempotency_key, p_duplicate_decision,
    p_duplicate_expense_id, p_payload
  );
  v_expense_id := nullif(v_result->>'expense_id', '')::uuid;
  if coalesce((v_result->>'reused')::boolean, false) then
    select expense.supplier_id into v_supplier_id from public.expenses as expense where expense.id = v_expense_id;
    return v_result || jsonb_build_object('supplier_id', v_supplier_id);
  end if;

  if p_duplicate_decision = 'CREATE_NEW' then
    if v_supplier_decision = 'CREATE_NEW' then
      insert into public.expense_suppliers (
        legal_name, trading_name, tax_id, contact_name, email, phone, website, address, created_by
      ) values (
        btrim(v_supplier->>'legal_name'), nullif(btrim(v_supplier->>'trading_name'), ''),
        nullif(btrim(v_supplier->>'tax_id'), ''), nullif(btrim(v_supplier->>'contact_name'), ''),
        nullif(btrim(v_supplier->>'email'), ''),
        nullif(btrim(v_supplier->>'phone'), ''), nullif(btrim(v_supplier->>'website'), ''),
        nullif(btrim(v_supplier->>'address'), ''), p_authenticated_user_id
      ) returning id into v_supplier_id;
    elsif v_supplier_decision = 'LINK_EXISTING' then
      select supplier.id into v_supplier_id
        from public.expense_suppliers as supplier
       where supplier.id = (p_payload->>'supplier_id')::uuid and supplier.status = 'active';
      if not found then raise exception 'n55_supplier_not_found_or_inactive' using errcode = 'P0002'; end if;
    end if;

    if v_supplier_id is not null then
      update public.expenses as expense set supplier_id = v_supplier_id where expense.id = v_expense_id;
      if not found then raise exception 'n55_supplier_expense_link_failed' using errcode = 'P0002'; end if;
      perform public.record_audit_event(
        'expense', v_expense_id::text, 'upsert', array['supplier_id'],
        jsonb_build_object('supplier_id', v_supplier_id),
        jsonb_build_object('operation', 'confirm_expense_capture_supplier_link')
      );
    end if;
  end if;

  return v_result || jsonb_build_object('supplier_id', v_supplier_id);
end;
$$;

alter function public.confirm_expense_capture_with_supplier(uuid, uuid, uuid, uuid, text, text, uuid, jsonb) owner to postgres;
revoke all on function public.confirm_expense_capture_with_supplier(uuid, uuid, uuid, uuid, text, text, uuid, jsonb) from public, anon;
grant execute on function public.confirm_expense_capture_with_supplier(uuid, uuid, uuid, uuid, text, text, uuid, jsonb) to authenticated;

commit;
