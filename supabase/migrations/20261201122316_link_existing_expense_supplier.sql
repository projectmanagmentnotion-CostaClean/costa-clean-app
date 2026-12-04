begin;

do $preflight$
begin
  if to_regclass('public.expenses') is null
     or to_regclass('public.expense_suppliers') is null
     or to_regprocedure('public.expense_staff_access(boolean)') is null
     or to_regprocedure('public.record_audit_event(text,text,text,text[],jsonb,jsonb)') is null then
    raise exception 'supplier history link preflight failed: expected authorization or audit contract missing';
  end if;
end;
$preflight$;

create or replace function public.link_expense_to_supplier(
  p_expense_id uuid,
  p_supplier_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_existing_supplier_id uuid;
  v_supplier_status text;
begin
  if auth.uid() is null or not public.expense_staff_access(true) then
    raise exception 'expense_supplier_financial_staff_required' using errcode = '42501';
  end if;

  select supplier.status into v_supplier_status
    from public.expense_suppliers as supplier
   where supplier.id = p_supplier_id
   for update;
  if not found then
    raise exception 'expense_supplier_not_found_or_inactive' using errcode = 'P0002';
  end if;

  select expense.supplier_id into v_existing_supplier_id
    from public.expenses as expense
   where expense.id = p_expense_id
   for update;
  if not found then
    raise exception 'expense_not_found' using errcode = 'P0002';
  end if;
  if v_existing_supplier_id = p_supplier_id then
    return jsonb_build_object('linked', true, 'reused', true, 'expense_id', p_expense_id, 'supplier_id', p_supplier_id);
  end if;
  if v_supplier_status <> 'active' then
    raise exception 'expense_supplier_not_found_or_inactive' using errcode = 'P0002';
  end if;
  if v_existing_supplier_id is not null then
    raise exception 'expense_already_linked_to_supplier' using errcode = '23505';
  end if;

  update public.expenses as expense
     set supplier_id = p_supplier_id
   where expense.id = p_expense_id and expense.supplier_id is null;
  if not found then
    raise exception 'expense_supplier_link_conflict' using errcode = '40001';
  end if;

  perform public.record_audit_event(
    'expense', p_expense_id::text, 'upsert', array['supplier_id'],
    jsonb_build_object('supplier_id', p_supplier_id),
    jsonb_build_object('operation', 'link_existing_expense_to_supplier', 'supplier_id', p_supplier_id)
  );
  return jsonb_build_object('linked', true, 'reused', false, 'expense_id', p_expense_id, 'supplier_id', p_supplier_id);
end;
$$;

alter function public.link_expense_to_supplier(uuid, uuid) owner to postgres;
revoke all on function public.link_expense_to_supplier(uuid, uuid) from public, anon, authenticated;
grant execute on function public.link_expense_to_supplier(uuid, uuid) to authenticated;

commit;
