begin;

do $preflight$
begin
  if to_regclass('storage.objects') is null
     or to_regclass('public.expenses') is null
     or to_regclass('public.expense_capture_sessions') is null
     or to_regprocedure('public.expense_staff_access(boolean)') is null then
    raise exception 'QA P0 adaptation preflight failed: required contracts are missing';
  end if;

  if not exists (
    select 1 from pg_class c
    where c.oid = 'storage.objects'::regclass and c.relrowsecurity
  ) then
    raise exception 'QA P0 adaptation preflight failed: storage.objects RLS is disabled';
  end if;

  if not exists (
    select 1 from storage.buckets where id = 'expense-receipts' and public = false
  ) then
    raise exception 'QA P0 adaptation preflight failed: expense-receipts bucket is missing or public';
  end if;

  if to_regprocedure('public.expense_receipt_storage_access(text,text)') is not null then
    raise exception 'QA P0 adaptation preflight failed: helper already exists; refusing to replace it';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname in (
        'QA P0 expense receipts financial canonical read',
        'P0 expense receipts SELECT guard',
        'P0 expense receipts INSERT guard',
        'P0 expense receipts UPDATE guard',
        'P0 expense receipts DELETE guard'
      )
  ) then
    raise exception 'QA P0 adaptation preflight failed: an adapted policy name already exists';
  end if;

  if (select count(*) from pg_policies
      where schemaname = 'storage' and tablename = 'objects'
        and policyname in (
          'Role-scoped read expense receipts',
          'Role-scoped upload expense receipts',
          'Role-scoped update expense receipts',
          'Role-scoped delete expense receipts',
          'n51_capture_select',
          'n51_capture_insert',
          'n51_capture_update',
          'n51_capture_delete'
        )
        and permissive = 'PERMISSIVE'
        and roles = array['authenticated']::name[]) <> 8 then
    raise exception 'QA P0 adaptation preflight failed: expected QA permissive policies differ';
  end if;
end;
$preflight$;

create function public.expense_receipt_storage_access(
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

    if exists (
      select 1 from public.expenses e where e.receipt_file_path = p_object_name
    ) then
      return true;
    end if;

    if not public.expense_staff_access(true)
       or p_object_name !~* '^expenses/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}-[0-9]{2}-[0-9]{2}-[0-9]{3}Z-[a-z0-9_-]+\.(pdf|jpg|jpeg|png|webp)$' then
      return false;
    end if;

    return exists (
      select 1 from public.expenses e
      where e.id::text = split_part(p_object_name, '/', 2)
    );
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

  return exists (
    select 1 from public.expenses e
    where e.id::text = split_part(p_object_name, '/', 2)
  );
end;
$function$;

alter function public.expense_receipt_storage_access(text, text) owner to postgres;
revoke all on function public.expense_receipt_storage_access(text, text) from public, anon, authenticated;
grant execute on function public.expense_receipt_storage_access(text, text) to anon, authenticated;

-- The existing QA policies remain. This extra SELECT supports only financial
-- upsert flows for canonical expense paths; capture reads keep their current
-- owner and session-status checks.
create policy "QA P0 expense receipts financial canonical read"
on storage.objects as permissive for select to authenticated
using (
  bucket_id = 'expense-receipts'
  and public.expense_staff_access(true)
  and public.expense_receipt_storage_access(name, 'select')
  and name ~* '^expenses/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}-[0-9]{2}-[0-9]{2}-[0-9]{3}Z-[a-z0-9_-]+\.(pdf|jpg|jpeg|png|webp)$'
);

create policy "P0 expense receipts SELECT guard"
on storage.objects as restrictive for select to public
using (
  bucket_id <> 'expense-receipts'
  or public.expense_receipt_storage_access(name, 'select')
);

create policy "P0 expense receipts INSERT guard"
on storage.objects as restrictive for insert to public
with check (
  bucket_id <> 'expense-receipts'
  or public.expense_receipt_storage_access(name, 'insert')
);

create policy "P0 expense receipts UPDATE guard"
on storage.objects as restrictive for update to public
using (
  bucket_id <> 'expense-receipts'
  or public.expense_receipt_storage_access(name, 'update')
)
with check (
  bucket_id <> 'expense-receipts'
  or public.expense_receipt_storage_access(name, 'update')
);

create policy "P0 expense receipts DELETE guard"
on storage.objects as restrictive for delete to public
using (
  bucket_id <> 'expense-receipts'
  or public.expense_receipt_storage_access(name, 'delete')
);

do $postcheck$
begin
  if (select count(*) from pg_policies
      where schemaname = 'storage' and tablename = 'objects'
        and policyname in (
          'P0 expense receipts SELECT guard',
          'P0 expense receipts INSERT guard',
          'P0 expense receipts UPDATE guard',
          'P0 expense receipts DELETE guard'
        )
        and permissive = 'RESTRICTIVE'
        and roles = array['public']::name[]) <> 4 then
    raise exception 'QA P0 adaptation postcheck failed: restrictive guards are incomplete';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'QA P0 expense receipts financial canonical read'
      and cmd = 'SELECT' and permissive = 'PERMISSIVE'
      and roles = array['authenticated']::name[]
  ) then
    raise exception 'QA P0 adaptation postcheck failed: finance upsert SELECT policy is missing';
  end if;

  if (select count(*) from pg_policies
      where schemaname = 'storage' and tablename = 'objects'
        and policyname in (
          'Role-scoped read expense receipts',
          'Role-scoped upload expense receipts',
          'Role-scoped update expense receipts',
          'Role-scoped delete expense receipts',
          'n51_capture_select',
          'n51_capture_insert',
          'n51_capture_update',
          'n51_capture_delete'
        )) <> 8 then
    raise exception 'QA P0 adaptation postcheck failed: existing QA policies changed';
  end if;

  if not exists (
    select 1 from pg_proc p
    join pg_roles r on r.oid = p.proowner
    where p.oid = 'public.expense_receipt_storage_access(text,text)'::regprocedure
      and p.prosecdef
      and r.rolname = 'postgres'
      and p.proconfig @> array['search_path=""']
  ) then
    raise exception 'QA P0 adaptation postcheck failed: helper owner or search_path is unsafe';
  end if;

  if not has_function_privilege('anon', 'public.expense_receipt_storage_access(text,text)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.expense_receipt_storage_access(text,text)', 'EXECUTE')
     or exists (
       select 1
       from pg_proc p
       cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
       where p.oid = 'public.expense_receipt_storage_access(text,text)'::regprocedure
         and acl.grantee = 0 and acl.privilege_type = 'EXECUTE'
     ) then
    raise exception 'QA P0 adaptation postcheck failed: helper grants are unsafe';
  end if;
end;
$postcheck$;

commit;