begin;

-- Extend the P0 authorization helper for the private capture path contract
-- without changing the existing expense receipt authorization behavior.
create or replace function public.expense_receipt_storage_access(
  p_object_name text,
  p_operation text
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_capture_session_id uuid;
begin
  if p_object_name is null
     or p_operation is null
     or p_operation not in ('select', 'insert', 'update', 'delete') then
    return false;
  end if;

  if p_object_name ~ '^captures/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{64}$' then
    v_capture_session_id := split_part(p_object_name, '/', 2)::uuid;

    if p_operation = 'select' then
      return public.expense_staff_access(false)
        and exists (
          select 1 from public.expense_capture_sessions s
          where s.id = v_capture_session_id
            and s.created_by = auth.uid()
        );
    end if;

    if p_operation = 'delete' then
      return public.expense_staff_access(true)
        and exists (
          select 1 from public.expense_capture_sessions s
          where s.id = v_capture_session_id
            and s.created_by = auth.uid()
        );
    end if;

    return public.expense_staff_access(true)
      and exists (
        select 1 from public.expense_capture_sessions s
        where s.id = v_capture_session_id
          and s.created_by = auth.uid()
          and s.status <> 'CANCELLED'
      );
  end if;

  if p_operation = 'select' then
    if not public.expense_staff_access(false) then
      return false;
    end if;

    if exists (select 1 from public.expenses e where e.receipt_file_path = p_object_name) then
      return true;
    end if;

    if not public.expense_staff_access(true)
       or p_object_name !~* '^expenses/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}-[0-9]{2}-[0-9]{2}-[0-9]{3}Z-[a-z0-9_-]+\.(pdf|jpg|jpeg|png|webp)$' then
      return false;
    end if;
    return exists (select 1 from public.expenses e where e.id::text = split_part(p_object_name, '/', 2));
  end if;

  if not public.expense_staff_access(true) then
    return false;
  end if;
  if p_operation = 'delete' and exists (
    select 1 from public.expenses e where e.receipt_file_path = p_object_name
  ) then
    return true;
  end if;
  if p_object_name !~* '^expenses/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}-[0-9]{2}-[0-9]{2}-[0-9]{3}Z-[a-z0-9_-]+\.(pdf|jpg|jpeg|png|webp)$' then
    return false;
  end if;
  return exists (select 1 from public.expenses e where e.id::text = split_part(p_object_name, '/', 2));
end;
$function$;

alter function public.expense_receipt_storage_access(text, text) owner to postgres;
revoke all on function public.expense_receipt_storage_access(text, text) from public, anon, authenticated;
grant execute on function public.expense_receipt_storage_access(text, text) to anon, authenticated;

commit;
