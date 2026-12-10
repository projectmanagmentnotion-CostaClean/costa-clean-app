-- QA-only rollback for CRM_INTAKE_P0_RETENTION_CANDIDATE.sql.
-- Use only after confirming project ref kpvvydthlxupjjqqdpxy and only if
-- archive_cp42b_qa_intake(uuid) has never been invoked.
-- This removes only the three functions and two triggers created by candidate.
-- No CASCADE: any unexpected dependency aborts the transaction.

begin;

drop trigger if exists reject_client_for_archived_cp42b_qa_lead on public.clients;
drop trigger if exists reject_new_quote_for_archived_cp42b_qa_lead on public.quotes;

drop function if exists public.archive_cp42b_qa_intake(uuid);
drop function if exists public.reject_client_for_archived_cp42b_qa_lead();
drop function if exists public.reject_new_quote_for_archived_cp42b_qa_lead();

commit;
