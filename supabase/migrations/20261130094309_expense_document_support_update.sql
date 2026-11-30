-- Narrow authenticated update for expense document status and notes.
-- SECURITY INVOKER preserves the existing expenses RLS policies.
create or replace function public.update_expense_document_support(
  p_expense_id uuid,
  p_document_support_status text,
  p_notes text,
  p_expected_document_support_status text,
  p_expected_notes text,
  p_expected_receipt_file_path text,
  p_expected_attachment_count integer
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog
as $$
declare
  v_previous_status text;
  v_previous_notes text;
  v_receipt_file_path text;
  v_attachment_count integer;
  v_new_notes text := nullif(pg_catalog.btrim(p_notes), '');
  v_changed_fields text[] := array[]::text[];
  v_new_values jsonb := '{}'::jsonb;
begin
  if auth.uid() is null then
    raise exception using errcode = '28000', message = 'authentication_required';
  end if;

  if not public.expense_staff_access(true) then
    raise exception using errcode = '42501', message = 'financial_staff_authorization_required';
  end if;

  if p_expense_id is null
     or p_document_support_status is null
     or p_expected_document_support_status is null
     or p_expected_attachment_count is null
     or p_expected_attachment_count < 0 then
    raise exception using errcode = '22023', message = 'expense_document_support_input_invalid';
  end if;

  if p_document_support_status <> all(array['missing', 'ticket', 'invoice_valid', 'pending_review']::text[]) then
    raise exception using errcode = '22023', message = 'expense_document_support_status_invalid';
  end if;

  if pg_catalog.char_length(v_new_notes) > 2000 then
    raise exception using errcode = '22023', message = 'expense_document_support_notes_too_long';
  end if;

  select e.document_support_status, e.notes, e.receipt_file_path, e.attachment_count
    into v_previous_status, v_previous_notes, v_receipt_file_path, v_attachment_count
    from public.expenses as e
   where e.id = p_expense_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'expense_not_found_or_forbidden';
  end if;

  if v_previous_status is distinct from p_expected_document_support_status
     or v_previous_notes is distinct from p_expected_notes
     or v_receipt_file_path is distinct from p_expected_receipt_file_path
     or v_attachment_count is distinct from p_expected_attachment_count then
    raise exception using errcode = '40001', message = 'expense_document_support_changed';
  end if;

  if v_previous_status is not distinct from p_document_support_status
     and v_previous_notes is not distinct from v_new_notes then
    return pg_catalog.jsonb_build_object(
      'expense_id', p_expense_id,
      'document_support_status', v_previous_status,
      'notes', v_previous_notes,
      'changed_fields', v_changed_fields
    );
  end if;

  if v_previous_status is distinct from p_document_support_status then
    v_changed_fields := pg_catalog.array_append(v_changed_fields, 'document_support_status');
    v_new_values := v_new_values || pg_catalog.jsonb_build_object(
      'document_support_status', p_document_support_status
    );
  end if;

  if v_previous_notes is distinct from v_new_notes then
    v_changed_fields := pg_catalog.array_append(v_changed_fields, 'notes');
    v_new_values := v_new_values || pg_catalog.jsonb_build_object('notes', v_new_notes);
  end if;

  update public.expenses as e
     set document_support_status = p_document_support_status,
         notes = v_new_notes
   where e.id = p_expense_id
  returning e.document_support_status, e.notes
       into v_previous_status, v_previous_notes;

  if not found then
    raise exception using errcode = '42501', message = 'expense_update_not_allowed';
  end if;

  perform public.record_audit_event(
    'expense',
    p_expense_id::text,
    'status_update',
    v_changed_fields,
    v_new_values,
    pg_catalog.jsonb_build_object(
      'operation', 'expense_document_support_update',
      'previous_values', pg_catalog.jsonb_build_object(
        'document_support_status', p_expected_document_support_status,
        'notes', p_expected_notes
      )
    )
  );

  return pg_catalog.jsonb_build_object(
    'expense_id', p_expense_id,
    'document_support_status', v_previous_status,
    'notes', v_previous_notes,
    'changed_fields', v_changed_fields
  );
end;
$$;

revoke all on function public.update_expense_document_support(
  uuid, text, text, text, text, text, integer
) from public, anon, service_role;

grant execute on function public.update_expense_document_support(
  uuid, text, text, text, text, text, integer
) to authenticated;
