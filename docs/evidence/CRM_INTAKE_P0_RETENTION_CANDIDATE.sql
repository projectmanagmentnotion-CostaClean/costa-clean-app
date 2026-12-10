-- REVIEW-ONLY CANDIDATE. Do not place in supabase/migrations or apply remotely
-- until the migration-history lock is resolved and the exact local SQL matrix
-- and independent security review pass.
-- Purpose: archive only the two verified CP42B QA submissions while retaining
-- every referenced row and all append-only public_quote_intake_audit events.

begin;

create function public.reject_new_quote_for_archived_cp42b_qa_lead()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_archived_at timestamptz;
  v_metadata jsonb;
begin
  if new.lead_id is null then
    return new;
  end if;

  if tg_op = 'UPDATE' and new.lead_id is not distinct from old.lead_id then
    return new;
  end if;

  select l.archived_at, l.public_intake_metadata
    into v_archived_at, v_metadata
    from public.leads as l
   where l.id = new.lead_id
   for update;

  if found
     and v_archived_at is not null
     and v_metadata->>'environment' = 'qa'
     and v_metadata->>'contract_version' = 'cp42b-v2' then
    raise exception 'Archived QA intake leads cannot receive a new quote.'
      using errcode = '23514';
  end if;

  return new;
end;
$function$;

alter function public.reject_new_quote_for_archived_cp42b_qa_lead() owner to postgres;
revoke all on function public.reject_new_quote_for_archived_cp42b_qa_lead() from public, anon, authenticated, service_role;

create trigger reject_new_quote_for_archived_cp42b_qa_lead
before insert or update of lead_id on public.quotes
for each row execute function public.reject_new_quote_for_archived_cp42b_qa_lead();

-- convert_lead_to_client() is also SECURITY DEFINER and does not reject an
-- archived CP42B lead. Guard the client write boundary without changing that
-- shared RPC or its grants.
create function public.reject_client_for_archived_cp42b_qa_lead()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_archived_at timestamptz;
  v_metadata jsonb;
begin
  if new.source_lead_id is null then
    return new;
  end if;

  if tg_op = 'UPDATE' and new.source_lead_id is not distinct from old.source_lead_id then
    return new;
  end if;

  select l.archived_at, l.public_intake_metadata
    into v_archived_at, v_metadata
    from public.leads as l
   where l.id = new.source_lead_id
   for update;

  if found
     and v_archived_at is not null
     and v_metadata->>'environment' = 'qa'
     and v_metadata->>'contract_version' = 'cp42b-v2' then
    raise exception 'Archived QA intake leads cannot be converted into a client.'
      using errcode = '23514';
  end if;

  return new;
end;
$function$;

alter function public.reject_client_for_archived_cp42b_qa_lead() owner to postgres;
revoke all on function public.reject_client_for_archived_cp42b_qa_lead() from public, anon, authenticated, service_role;

create trigger reject_client_for_archived_cp42b_qa_lead
before insert or update of source_lead_id on public.clients
for each row execute function public.reject_client_for_archived_cp42b_qa_lead();

create function public.archive_cp42b_qa_intake(p_intake_submission_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_allowed_ids constant uuid[] := array[
    'b76946f1-cd7a-4e6e-8942-c97a8a1f0963'::uuid,
    '12e5e271-6a2c-4343-8767-f43cc958472d'::uuid
  ];
  v_lead_id text;
  v_lead public.leads%rowtype;
  v_intake public.intake_submissions%rowtype;
  v_draft public.lead_drafts%rowtype;
  v_request public.public_lead_intake_requests%rowtype;
  v_seed public.public_quote_draft_seeds%rowtype;
  v_audit_count integer;
  v_request_count integer;
  v_seed_count integer;
  v_draft_count integer;
  v_audit_events text[];
  v_public_submission_id uuid;
  v_archived_at timestamptz;
  v_updated_lead jsonb;
  v_rows integer;
begin
  -- Match the existing role-aware CRM write boundary used by update_lead.
  perform public.require_authenticated_write();

  if p_intake_submission_id is null or not (p_intake_submission_id = any(v_allowed_ids)) then
    raise exception 'Only the two verified CP42B QA fixtures may be archived.'
      using errcode = '42501';
  end if;

  -- Read the link first, then lock lead -> intake -> draft. Quote insertion on
  -- these QA leads takes a conflicting lead lock in its trigger, so either the
  -- quote commits first and this function rejects it, or archival commits first
  -- and the quote trigger rejects the later write.
  select i.lead_id
    into v_lead_id
    from public.intake_submissions as i
   where i.id = p_intake_submission_id;

  if not found or v_lead_id is null then
    raise exception 'QA intake or lead link is missing.' using errcode = 'P0002';
  end if;

  select l.*
    into v_lead
    from public.leads as l
   where l.id = v_lead_id
   for update;

  if not found then
    raise exception 'QA lead is missing.' using errcode = 'P0002';
  end if;

  select i.*
    into v_intake
    from public.intake_submissions as i
   where i.id = p_intake_submission_id
   for update;

  if not found or v_intake.lead_id is distinct from v_lead_id then
    raise exception 'QA intake link changed during archival.' using errcode = '40001';
  end if;

  -- intake_submissions.id is not the public request submission_id. Resolve
  -- the canonical public ID from the stored intake payload and verify both
  -- representations agree before touching request, seed, or audit rows.
  v_public_submission_id := nullif(v_intake.raw_payload->>'submission_id', '')::uuid;
  if v_public_submission_id is null
     or v_intake.raw_payload->>'environment' is distinct from 'qa'
     or v_intake.raw_payload->>'version' is distinct from 'cp42b-v2'
     or v_lead.public_intake_last_submission_id is distinct from v_public_submission_id
     or v_lead.public_intake_metadata->>'environment' is distinct from 'qa'
     or v_lead.public_intake_metadata->>'contract_version' is distinct from 'cp42b-v2'
     or v_lead.public_intake_metadata->>'submission_id' is distinct from v_public_submission_id::text then
    raise exception 'QA lead provenance does not match the authorized fixture.' using errcode = '42501';
  end if;

  select count(*)::integer
    into v_draft_count
    from public.lead_drafts as d
   where d.intake_submission_id = p_intake_submission_id;

  if v_draft_count <> 1 then
    raise exception 'Expected exactly one QA draft for the submission.' using errcode = '55000';
  end if;

  select d.*
    into v_draft
    from public.lead_drafts as d
   where d.id = v_intake.lead_draft_id
     and d.intake_submission_id = p_intake_submission_id
     and d.matched_lead_id = v_lead_id
   for update;

  if not found then
    raise exception 'QA lead draft link is missing or inconsistent.' using errcode = 'P0002';
  end if;

  -- Idempotent success only for the exact completed state. Partial states fail
  -- closed and require manual review; no evidence rows are changed on a retry.
  if v_lead.archived_at is not null
     and v_intake.status = 'rejected'
     and v_draft.status = 'dismissed' then
    return jsonb_build_object('status', 'already_archived', 'intake_id', p_intake_submission_id);
  end if;

  if v_lead.archived_at is not null
     or v_intake.status <> 'received'
     or v_intake.quote_id is not null
     or v_draft.status <> 'ready_for_review'
     or v_lead.status <> 'new'
     or v_lead.deleted_at is not null
     or v_lead.cancelled_at is not null
     or v_lead.converted_client_id is not null
     or v_lead.converted_at is not null
     or v_intake.source <> 'public_quote_request'
     or v_intake.raw_payload->>'version' is distinct from 'cp42b-v2' then
    raise exception 'QA fixture state differs from the verified precondition.' using errcode = '55000';
  end if;

  select count(*)::integer
    into v_request_count
    from public.public_lead_intake_requests as r
   where r.submission_id = v_public_submission_id
     and r.lead_id = v_lead_id
     and r.contract_version = 'cp42b-v2'
     and r.processing_status = 'pending_review';

  if v_request_count <> 1 then
    raise exception 'Expected exactly one QA idempotency request.' using errcode = '55000';
  end if;

  select r.*
    into v_request
    from public.public_lead_intake_requests as r
    where r.submission_id = v_public_submission_id
     and r.lead_id = v_lead_id
     and r.contract_version = 'cp42b-v2'
     and r.processing_status = 'pending_review'
   for update;

  if not found then
    raise exception 'QA idempotency request is missing or inconsistent.' using errcode = 'P0002';
  end if;

  select count(*)::integer
    into v_seed_count
    from public.public_quote_draft_seeds as s
   where s.submission_id = v_public_submission_id
     and s.lead_id = v_lead_id;

  if v_seed_count <> 1 then
    raise exception 'Expected exactly one QA quote seed.' using errcode = '55000';
  end if;

  select s.*
    into v_seed
    from public.public_quote_draft_seeds as s
    where s.submission_id = v_public_submission_id
     and s.lead_id = v_lead_id
   for update;

  if not found then
    raise exception 'QA quote seed is missing or inconsistent.' using errcode = 'P0002';
  end if;

  select count(*)::integer, array_agg(a.event_type order by a.event_type)
    into v_audit_count, v_audit_events
    from public.public_quote_intake_audit as a
   where a.submission_id = v_public_submission_id
     and a.lead_id = v_lead_id
     and a.seed_id = v_seed.seed_id;

  if v_audit_count <> 4
     or v_audit_events <> array[
       'lead_created', 'review_initialized', 'seed_created', 'submission_accepted'
     ]::text[] then
    raise exception 'QA append-only audit evidence does not match the verified four-event set.' using errcode = '55000';
  end if;

  if exists (select 1 from public.quotes as q where q.lead_id = v_lead_id)
     or exists (select 1 from public.clients as c where c.source_lead_id = v_lead_id) then
    raise exception 'QA lead has a commercial quote or client and cannot be archived.' using errcode = '55000';
  end if;

  v_archived_at := pg_catalog.clock_timestamp();
  v_updated_lead := public.update_lead(jsonb_build_object(
    'id', v_lead_id,
    'archived_at', v_archived_at::text
  ));

  if v_updated_lead->>'id' is distinct from v_lead_id
     or nullif(v_updated_lead->>'archived_at', '') is null then
    raise exception 'Existing authorized lead update did not archive the QA lead.' using errcode = '55000';
  end if;

  update public.lead_drafts
     set status = 'dismissed'
   where id = v_draft.id
     and status = 'ready_for_review';
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'QA draft state changed during archival.' using errcode = '40001';
  end if;

  update public.intake_submissions
     set status = 'rejected'
   where id = p_intake_submission_id
     and status = 'received'
     and quote_id is null;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'QA intake state changed during archival.' using errcode = '40001';
  end if;

  perform public.record_audit_event(
    'lead',
    v_lead_id,
    'status_update',
    array['archived_at']::text[],
    jsonb_build_object('archived_at', v_archived_at),
    jsonb_build_object(
      'source', 'cp42b_qa_fixture_archival',
      'intake_submission_id', p_intake_submission_id,
      'contract_version', 'cp42b-v2',
      'previous_archived_at', v_lead.archived_at
    )
  );

  if (select count(*) from public.public_quote_intake_audit where submission_id = v_public_submission_id) <> 4 then
    raise exception 'The append-only intake audit set changed during archival.' using errcode = '55000';
  end if;

  return jsonb_build_object(
    'status', 'archived',
    'intake_id', p_intake_submission_id,
    'public_submission_id', v_public_submission_id,
    'lead_id', v_lead_id,
    'draft_id', v_draft.id,
    'audit_rows_preserved', v_audit_count
  );
end;
$function$;

alter function public.archive_cp42b_qa_intake(uuid) owner to postgres;
revoke all on function public.archive_cp42b_qa_intake(uuid) from public, anon, authenticated, service_role;
grant execute on function public.archive_cp42b_qa_intake(uuid) to authenticated;

commit;
