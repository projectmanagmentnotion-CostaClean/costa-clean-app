\set ON_ERROR_STOP on
\if :{?CRM_RETENTION_LOCAL_OK}
  \if :CRM_RETENTION_LOCAL_OK
  \else
    \echo "Set CRM_RETENTION_LOCAL_OK=1 only for the disposable local PostgreSQL test database."
    SELECT 1 / 0;
  \endif
\else
  \echo "Refusing to run without CRM_RETENTION_LOCAL_OK=1."
  SELECT 1 / 0;
\endif
-- Run only against the named disposable local PostgreSQL container built from
-- the repository baseline + the CP42B / PR #40 / PR #41 SQL sources.
-- No remote Supabase target is accepted by this test file.
-- Install CRM_INTAKE_P0_RETENTION_CANDIDATE.sql separately before running.

begin;

insert into auth.users (id, aud, role, email, created_at, updated_at)
values (
  'c7eaf6a3-516a-4a27-9f7b-65c2cc17d314',
  'authenticated',
  'authenticated',
  'crm-retention-local-test@invalid.local',
  now(), now()
);

insert into auth.users (id, aud, role, email, created_at, updated_at)
values (
  '1b640a0f-1f24-483d-93b1-59f9f876e021',
  'authenticated',
  'authenticated',
  'crm-retention-local-readonly@invalid.local',
  now(), now()
);

insert into public.internal_staff_memberships (user_id, role, status)
values ('c7eaf6a3-516a-4a27-9f7b-65c2cc17d314', 'admin', 'active');

insert into public.internal_staff_memberships (user_id, role, status)
values ('1b640a0f-1f24-483d-93b1-59f9f876e021', 'readonly', 'active');

with fixtures(submission_id, lead_id, draft_id, seed_id, person_label, phone) as (
  values
    ('b76946f1-cd7a-4e6e-8942-c97a8a1f0963'::uuid,
     'LEAD-CP42B-947eefab-0dd0-43bc-b53c-7e209e0042e9',
     '313bc074-ac16-4456-bc5a-6924ad267448'::uuid,
     '04cb1064-1f36-4fb3-b398-c2de94377823'::uuid,
     'Synthetic local fixture Empresa', '600000001'),
    ('12e5e271-6a2c-4343-8767-f43cc958472d'::uuid,
     'LEAD-CP42B-2ffbe802-e547-4217-a9a2-d58686f8cb1a',
     'd9b5c810-5e47-4958-80d7-d2d2bc5aa83b'::uuid,
     'c94d6944-6bd8-4ebf-8f06-2149599c7458'::uuid,
     'Synthetic local fixture Particular', '600000002')
)
insert into public.leads (
  id, full_name, phone, service_type, status, public_intake_last_submission_id,
  public_intake_metadata, customer_type
)
select lead_id, person_label, phone, 'residential', 'new',
       case person_label when 'Synthetic local fixture Empresa' then '344e18f8-c0c7-4bc4-b6be-7afc11d587a8'::uuid else 'bde16c79-4ad0-4fb4-a1cc-4931e9bed6af'::uuid end,
       jsonb_build_object(
         'source', 'public_web', 'environment', 'qa',
          'submission_id', case person_label when 'Synthetic local fixture Empresa' then '344e18f8-c0c7-4bc4-b6be-7afc11d587a8' else 'bde16c79-4ad0-4fb4-a1cc-4931e9bed6af' end,
         'review_state', 'pending_review',
         'contract_version', 'cp42b-v2'
       ),
       case when person_label like '%Empresa' then 'empresa' else 'particular' end
from fixtures;

with fixtures(submission_id, lead_id, person_label, phone, customer_type, public_submission_id) as (
  values
    ('b76946f1-cd7a-4e6e-8942-c97a8a1f0963'::uuid,
     'LEAD-CP42B-947eefab-0dd0-43bc-b53c-7e209e0042e9',
      'Synthetic local fixture Empresa', '600000001', 'empresa', '344e18f8-c0c7-4bc4-b6be-7afc11d587a8'::uuid),
    ('12e5e271-6a2c-4343-8767-f43cc958472d'::uuid,
     'LEAD-CP42B-2ffbe802-e547-4217-a9a2-d58686f8cb1a',
      'Synthetic local fixture Particular', '600000002', 'particular', 'bde16c79-4ad0-4fb4-a1cc-4931e9bed6af'::uuid)
)
insert into public.intake_submissions (
  id, source, status, normalized_input, raw_payload, lead_id
)
select submission_id, 'public_quote_request', 'received',
       jsonb_build_object(
         'fullName', person_label, 'phone', phone,
         'consentQuoteProcessing', true
       ),
        jsonb_build_object('version', 'cp42b-v2', 'environment', 'qa', 'submission_id', public_submission_id::text),
       lead_id
from fixtures;

with fixtures(submission_id, lead_id) as (
  values
     ('344e18f8-c0c7-4bc4-b6be-7afc11d587a8'::uuid,
     'LEAD-CP42B-947eefab-0dd0-43bc-b53c-7e209e0042e9'),
     ('bde16c79-4ad0-4fb4-a1cc-4931e9bed6af'::uuid,
     'LEAD-CP42B-2ffbe802-e547-4217-a9a2-d58686f8cb1a')
)
insert into public.public_lead_intake_requests (
  submission_id, payload_sha256, lead_id, receipt_id, abuse_key,
  contract_version, processing_status, operational_request
)
select submission_id, repeat('a', 64), lead_id,
       'QA-CP42B-' || upper(submission_id::text), repeat('b', 64),
       'cp42b-v2', 'pending_review', '{}'::jsonb
from fixtures;

with fixtures(submission_id, lead_id, draft_id, seed_id, person_label, phone) as (
  values
    ('b76946f1-cd7a-4e6e-8942-c97a8a1f0963'::uuid,
     'LEAD-CP42B-947eefab-0dd0-43bc-b53c-7e209e0042e9',
     '313bc074-ac16-4456-bc5a-6924ad267448'::uuid,
     '04cb1064-1f36-4fb3-b398-c2de94377823'::uuid,
     'Synthetic local fixture Empresa', '600000001'),
    ('12e5e271-6a2c-4343-8767-f43cc958472d'::uuid,
     'LEAD-CP42B-2ffbe802-e547-4217-a9a2-d58686f8cb1a',
     'd9b5c810-5e47-4958-80d7-d2d2bc5aa83b'::uuid,
     'c94d6944-6bd8-4ebf-8f06-2149599c7458'::uuid,
     'Synthetic local fixture Particular', '600000002')
)
insert into public.lead_drafts (
  id, intake_submission_id, suggested_full_name, phone, status,
  matched_lead_id, normalized_input, quote_draft_seed, pricing_breakdown
)
select draft_id, submission_id, person_label, phone, 'ready_for_review',
       lead_id, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb
from fixtures;

update public.intake_submissions as i
   set lead_draft_id = d.id
  from public.lead_drafts as d
 where d.intake_submission_id = i.id
   and i.id in (
     'b76946f1-cd7a-4e6e-8942-c97a8a1f0963'::uuid,
     '12e5e271-6a2c-4343-8767-f43cc958472d'::uuid
   );

with fixtures(submission_id, lead_id, seed_id) as (
  values
     ('344e18f8-c0c7-4bc4-b6be-7afc11d587a8'::uuid,
     'LEAD-CP42B-947eefab-0dd0-43bc-b53c-7e209e0042e9',
     '04cb1064-1f36-4fb3-b398-c2de94377823'::uuid),
     ('bde16c79-4ad0-4fb4-a1cc-4931e9bed6af'::uuid,
     'LEAD-CP42B-2ffbe802-e547-4217-a9a2-d58686f8cb1a',
     'c94d6944-6bd8-4ebf-8f06-2149599c7458'::uuid)
)
insert into public.public_quote_draft_seeds (seed_id, submission_id, lead_id)
select seed_id, submission_id, lead_id from fixtures;

with fixtures(submission_id, lead_id, seed_id) as (
  values
     ('344e18f8-c0c7-4bc4-b6be-7afc11d587a8'::uuid,
     'LEAD-CP42B-947eefab-0dd0-43bc-b53c-7e209e0042e9',
     '04cb1064-1f36-4fb3-b398-c2de94377823'::uuid),
     ('bde16c79-4ad0-4fb4-a1cc-4931e9bed6af'::uuid,
     'LEAD-CP42B-2ffbe802-e547-4217-a9a2-d58686f8cb1a',
     'c94d6944-6bd8-4ebf-8f06-2149599c7458'::uuid)
), events(submission_id, lead_id, seed_id, event_type) as (
  select f.submission_id, f.lead_id, f.seed_id, e.event_type
    from fixtures as f
    cross join (values
      ('submission_accepted'), ('lead_created'),
      ('seed_created'), ('review_initialized')
    ) as e(event_type)
)
insert into public.public_quote_intake_audit (
  submission_id, lead_id, seed_id, event_type
)
select submission_id, lead_id, seed_id, event_type from events;

create temporary table qa_retention_audit_before on commit drop as
select count(*)::integer as row_count,
       md5(string_agg(to_jsonb(a)::text, '' order by a.event_id)) as digest
  from public.public_quote_intake_audit as a
 where a.submission_id in (
   '344e18f8-c0c7-4bc4-b6be-7afc11d587a8'::uuid,
   'bde16c79-4ad0-4fb4-a1cc-4931e9bed6af'::uuid
 );

-- The authenticated role without a staff subject must fail closed.
set local role authenticated;
set local request.jwt.claim.sub = '';
do $test$
begin
  begin
    perform public.archive_cp42b_qa_intake('b76946f1-cd7a-4e6e-8942-c97a8a1f0963'::uuid);
    raise exception 'expected unauthenticated call to fail';
  exception when insufficient_privilege then
    null;
  end;
end;
$test$;

set local request.jwt.claim.sub = '9c03db30-4391-4fdb-99fa-8670c6ce081b';
do $test$
begin
  begin
    perform public.archive_cp42b_qa_intake('b76946f1-cd7a-4e6e-8942-c97a8a1f0963'::uuid);
    raise exception 'expected nonmember call to fail';
  exception when insufficient_privilege then
    null;
  end;
end;
$test$;

set local request.jwt.claim.sub = '1b640a0f-1f24-483d-93b1-59f9f876e021';
do $test$
begin
  begin
    perform public.archive_cp42b_qa_intake('b76946f1-cd7a-4e6e-8942-c97a8a1f0963'::uuid);
    raise exception 'expected readonly staff call to fail';
  exception when insufficient_privilege then
    null;
  end;
end;
$test$;

set local request.jwt.claim.sub = 'c7eaf6a3-516a-4a27-9f7b-65c2cc17d314';
do $test$
begin
  begin
    perform public.archive_cp42b_qa_intake('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid);
    raise exception 'expected wrong fixture id to fail';
  exception when insufficient_privilege then
    null;
  end;
end;
$test$;

reset role;

-- Inject a late failure after the candidate has updated lead and draft. The
-- enclosing call must roll all three state changes and its CRM audit event back.
create function public.qa_retention_test_fail_intake_update()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $test$
begin
  if new.id = 'b76946f1-cd7a-4e6e-8942-c97a8a1f0963'::uuid
     and new.status = 'rejected' then
    raise exception 'injected late archival failure';
  end if;
  return new;
end;
$test$;

create trigger qa_retention_test_fail_intake_update
before update of status on public.intake_submissions
for each row execute function public.qa_retention_test_fail_intake_update();

set local role authenticated;
set local request.jwt.claim.sub = 'c7eaf6a3-516a-4a27-9f7b-65c2cc17d314';
do $test$
declare
  v_message text;
begin
  begin
    perform public.archive_cp42b_qa_intake('b76946f1-cd7a-4e6e-8942-c97a8a1f0963'::uuid);
    raise exception 'expected late failure injection';
  exception when raise_exception then
    get stacked diagnostics v_message = message_text;
    if v_message <> 'injected late archival failure' then
      raise;
    end if;
  end;
end;
$test$;
reset role;

drop trigger qa_retention_test_fail_intake_update on public.intake_submissions;
drop function public.qa_retention_test_fail_intake_update();

do $test$
begin
  if (select count(*) from public.intake_submissions
       where id = 'b76946f1-cd7a-4e6e-8942-c97a8a1f0963'::uuid and status = 'received') <> 1
     or (select count(*) from public.lead_drafts
       where intake_submission_id = 'b76946f1-cd7a-4e6e-8942-c97a8a1f0963'::uuid and status = 'ready_for_review') <> 1
     or (select count(*) from public.leads
       where id = 'LEAD-CP42B-947eefab-0dd0-43bc-b53c-7e209e0042e9' and archived_at is null) <> 1
     or exists (select 1 from public.audit_events where entity_id = 'LEAD-CP42B-947eefab-0dd0-43bc-b53c-7e209e0042e9') then
    raise exception 'late failure did not roll back the full archival transaction';
  end if;
end;
$test$;

-- A commercial child must make archival fail without changing business state.
do $test$
begin
  begin
    insert into public.quotes (id, lead_id, status, subtotal, total)
    values ('QUOTE-LOCAL-ARCHIVE-PREFLIGHT', 'LEAD-CP42B-947eefab-0dd0-43bc-b53c-7e209e0042e9', 'draft', 1, 1);
    perform public.archive_cp42b_qa_intake('b76946f1-cd7a-4e6e-8942-c97a8a1f0963'::uuid);
    raise exception 'expected commercial child precondition to fail';
  exception when sqlstate '55000' then
    null;
  end;
end;
$test$;

set local role authenticated;
set local request.jwt.claim.sub = 'c7eaf6a3-516a-4a27-9f7b-65c2cc17d314';
select public.archive_cp42b_qa_intake('b76946f1-cd7a-4e6e-8942-c97a8a1f0963'::uuid);
select public.archive_cp42b_qa_intake('12e5e271-6a2c-4343-8767-f43cc958472d'::uuid);
select public.archive_cp42b_qa_intake('b76946f1-cd7a-4e6e-8942-c97a8a1f0963'::uuid);

do $test$
declare
  v_quote jsonb := jsonb_build_object(
    'id', 'QUOTE-LOCAL-ARCHIVED-RPC',
    'client_id', null,
    'lead_id', 'LEAD-CP42B-947eefab-0dd0-43bc-b53c-7e209e0042e9',
    'property_id', null,
    'status', 'draft',
    'subtotal', 1,
    'tax_amount', 0,
    'total', 1
  );
  v_lines jsonb := jsonb_build_array(jsonb_build_object(
    'id', 'QUOTE-LINE-LOCAL-ARCHIVED-RPC',
    'sort_order', 1,
    'concept', 'Prueba QA local',
    'quantity', 1,
    'unit', 'servicio',
    'unit_price', 1,
    'line_subtotal', 1
  ));
begin
  begin
    perform public.save_quote_with_lines(v_quote, v_lines);
    raise exception 'expected save_quote_with_lines to reject archived QA lead';
  exception when check_violation then
    null;
  end;

  begin
    perform public.save_lead_quote_with_lines(
      'LEAD-CP42B-947eefab-0dd0-43bc-b53c-7e209e0042e9', null, v_quote, v_lines
    );
    raise exception 'expected save_lead_quote_with_lines to reject archived QA lead';
  exception when check_violation then
    null;
  end;

  begin
    perform public.convert_lead_to_client(
      'LEAD-CP42B-947eefab-0dd0-43bc-b53c-7e209e0042e9', null
    );
    raise exception 'expected convert_lead_to_client to reject archived QA lead';
  exception when check_violation then
    null;
  end;
end;
$test$;

reset role;

-- service_role bypasses RLS but must not bypass the append-only trigger.
set local role service_role;
do $test$
begin
  begin
    update public.public_quote_intake_audit
       set metadata = metadata || '{"tampered": true}'::jsonb
     where submission_id = '344e18f8-c0c7-4bc4-b6be-7afc11d587a8'::uuid;
    raise exception 'expected append-only trigger to reject update';
  exception when insufficient_privilege then
    null;
  end;
end;
$test$;
reset role;

do $test$
declare
  v_before record;
  v_after record;
  v_state_count integer;
begin
  select * into v_before from qa_retention_audit_before;
  select count(*)::integer,
         md5(string_agg(to_jsonb(a)::text, '' order by a.event_id))
    into v_after
    from public.public_quote_intake_audit as a
   where a.submission_id in (
     '344e18f8-c0c7-4bc4-b6be-7afc11d587a8'::uuid,
     'bde16c79-4ad0-4fb4-a1cc-4931e9bed6af'::uuid
   );
  if v_before.row_count <> 8 or v_after.count <> 8 or v_before.digest <> v_after.md5 then
    raise exception 'append-only audit evidence changed';
  end if;

  select count(*)::integer into v_state_count
    from public.intake_submissions as i
    join public.lead_drafts as d on d.id = i.lead_draft_id
    join public.leads as l on l.id = i.lead_id
   where i.id in (
     'b76946f1-cd7a-4e6e-8942-c97a8a1f0963'::uuid,
     '12e5e271-6a2c-4343-8767-f43cc958472d'::uuid
   )
     and i.status = 'rejected'
     and d.status = 'dismissed'
     and l.archived_at is not null;
  if v_state_count <> 2 then
    raise exception 'expected both QA fixtures to be archived atomically';
  end if;

  if (select count(*) from public.audit_events where entity_type = 'lead' and action = 'status_update'
        and metadata->>'source' = 'cp42b_qa_fixture_archival') <> 2 then
    raise exception 'expected one generic CRM audit event per archive';
  end if;

  if not has_table_privilege('authenticated', 'public.intake_submissions', 'UPDATE')
     or has_table_privilege('authenticated', 'public.public_quote_intake_audit', 'UPDATE') then
    raise exception 'unexpected effective grant on intake or append-only audit table';
  end if;

  if has_function_privilege('anon', 'public.archive_cp42b_qa_intake(uuid)', 'EXECUTE')
     or has_function_privilege('service_role', 'public.archive_cp42b_qa_intake(uuid)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.archive_cp42b_qa_intake(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.reject_client_for_archived_cp42b_qa_lead()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.reject_client_for_archived_cp42b_qa_lead()', 'EXECUTE')
     or has_function_privilege('service_role', 'public.reject_client_for_archived_cp42b_qa_lead()', 'EXECUTE') then
    raise exception 'archive RPC execute grants exceed the authenticated boundary';
  end if;

  if not exists (
    select 1 from pg_trigger
     where tgrelid = 'public.public_quote_intake_audit'::regclass
       and tgname = 'public_quote_intake_audit_append_only'
       and tgenabled = 'O'
  ) then
    raise exception 'append-only audit trigger is not enabled';
  end if;

  begin
    delete from public.leads where id = 'LEAD-CP42B-947eefab-0dd0-43bc-b53c-7e209e0042e9';
    raise exception 'expected lead deletion to fail through RESTRICT foreign keys';
  exception when foreign_key_violation then
    null;
  end;

  begin
    insert into public.quotes (id, lead_id, status, subtotal, total)
    values ('QUOTE-LOCAL-ARCHIVED-LEAD', 'LEAD-CP42B-947eefab-0dd0-43bc-b53c-7e209e0042e9', 'draft', 1, 1);
    raise exception 'expected new quote for archived CP42B QA lead to fail';
  exception when check_violation then
    null;
  end;

  if exists (select 1 from public.quotes where id = 'QUOTE-LOCAL-ARCHIVED-LEAD') then
    raise exception 'archived QA quote guard left a quote row';
  end if;

  if exists (
    select 1 from public.clients
     where source_lead_id = 'LEAD-CP42B-947eefab-0dd0-43bc-b53c-7e209e0042e9'
  ) then
    raise exception 'archived QA client conversion left a client row';
  end if;

  if exists (
    select 1 from public.quotes
     where id in ('QUOTE-LOCAL-ARCHIVED-RPC', 'QUOTE-LOCAL-ARCHIVE-PREFLIGHT')
  ) then
    raise exception 'failed quote paths left a persistent quote row';
  end if;
end;
$test$;

rollback;
