# CRM Intake P0 — Audit-Preserving QA Archival Design

**Status:** implementation design prepared; not applied  
**Work branch:** `codex/crm-intake-audit-retention`  
**QA project:** `kpvvydthlxupjjqqdpxy`  
**Production:** untouched  
**Last read-only QA verification:** 2026-12-10

## Decision

Do not physically delete this intake chain. Archive its operational rows in place and preserve every referenced row and all eight existing append-only audit events. This leaves an intact evidence graph and removes the leads/drafts from active operational work without weakening foreign keys or audit controls.

No database write, migration, policy change, trigger change, merge, or explicit deployment command was made for this design. Pushing the documentation branch triggered an automatic Vercel Preview deployment (`dpl_DKXacJENkE5obQ5yPq6u1yqvqR3o`, `READY`, `target: null`); it was not promoted or assigned a Production domain. Do not push another commit until the side effect is explicitly accepted or Vercel automation is otherwise safely prevented.

## Verified state

The exact two CP42B QA submissions currently have:

| Relation | Rows | Current state |
|---|---:|---|
| `intake_submissions` | 2 | `received` |
| `lead_drafts` | 2 | `ready_for_review` |
| `leads` | 2 | `new`, not archived, not converted |
| `public_lead_intake_requests` | 2 | `pending_review` |
| `public_quote_draft_seeds` | 2 | linked to the same leads/submissions |
| `public_quote_intake_audit` | 8 | four events per submission |
| Quotes linked to these leads | 0 | — |
| Clients sourced from these leads | 0 | — |

The lead metadata confirms `environment=qa`, `contract_version=cp42b-v2`, and a matching submission ID for both rows. These indicators, the exact IDs in the QA evidence record, and the relationship graph are the required scope guard; names or contact values must never be used to select rows.

| Fixture | Lead | Intake row | Draft | Request/audit submission | Seed |
|---|---|---|---|---|---|
| Empresa | `LEAD-CP42B-947eefab-0dd0-43bc-b53c-7e209e0042e9` | `b76946f1-cd7a-4e6e-8942-c97a8a1f0963` | `313bc074-ac16-4456-bc5a-6924ad267448` | `344e18f8-c0c7-4bc4-b6be-7afc11d587a8` | `04cb1064-1f36-4fb3-b398-c2de94377823` |
| Particular | `LEAD-CP42B-2ffbe802-e547-4217-a9a2-d58686f8cb1a` | `12e5e271-6a2c-4343-8767-f43cc958472d` | `d9b5c810-5e47-4958-80d7-d2d2bc5aa83b` | `bde16c79-4ad0-4fb4-a1cc-4931e9bed6af` | `c94d6944-6bd8-4ebf-8f06-2149599c7458` |

The audit table has `RESTRICT` foreign keys to the lead, draft seed, and idempotency request. The seed and idempotency request also restrict deletion of their lead. The trigger `public_quote_intake_audit_append_only` rejects `UPDATE` and `DELETE`. Its event constraint allows only the six intake lifecycle event names currently present; an archival event must not be forced into this table or enabled by broadening that constraint in this work.

No intake/fixture cleanup or retention function was found in the inspected `public`/`portal_private` function names. `pg_cron` is installed, but a read-only scan found no scheduled job whose command matches intake, fixture, lead-draft, or quote cleanup. This does not establish a general retention policy for unrelated data.

## Authorization and current write paths

- `intake_submissions` and `lead_drafts` have RLS enabled, with authenticated internal-staff `ALL` policies and row-level CRUD grants.
- `leads` has RLS enabled and forced. Its current policy is read-only. Lead changes use `public.update_lead(jsonb)`, a narrow `SECURITY DEFINER` RPC that calls `public.require_authenticated_write()` and accepts `archived_at` among its limited fields.
- The existing lead-draft conversion path accepts `ready_for_review`/`matched_existing_lead`; dismissal is a terminal draft state. Archiving only the lead is insufficient because a ready draft could still expose a quote action.
- The database quote write paths also need to be considered: the inspected `save_quote_with_lines(jsonb,jsonb)` and `save_lead_quote_with_lines(text,text,jsonb,jsonb)` do not reject an archived lead. A UI-only archive check or dismissed draft therefore does not close a direct authenticated RPC call or a concurrent conversion. This is a concrete release blocker for claiming the archive operation closes the synthetic intake.
- Supabase guidance confirms RLS is evaluated independently of table grants and that `SECURITY DEFINER` functions must be treated as privileged code. Any proposed RPC must preserve the existing active-internal-staff check and avoid public/anonymous execute grants. See [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security).

## Proposed one-time QA archival operation

Use a single authenticated Postgres function call, not three browser/API writes, so the state transition is atomic. Before claiming that archival is terminal, add a separately reviewed guard to both quote write RPCs: reject a new quote tied to an archived lead, while preserving edits to existing historical quotes unless business rules require otherwise; reject lead-intake conversion when the lead is archived. This is an application/schema behavior change and must be prepared and tested on the dependent CRM candidate before QA application. The archival RPC must be a narrowly scoped `SECURITY INVOKER` wrapper where possible:

1. Accept only the intake row ID; derive the linked lead, draft, idempotency request, seed, and audit set from stored foreign-key relationships.
2. Verify active internal staff using the existing authenticated membership helper and rely on current internal-staff RLS for intake/draft updates. Do not assume the lead table is writable through invoker RLS.
3. For this one-time operation, allow only the two exact verified QA intake IDs in the evidence record. Also recheck the QA environment and `cp42b-v2` metadata, matching submission links, expected current/final statuses, exactly one linked draft/lead/seed/request, and four audit rows per lead. Reject any mismatch.
4. Lock the target intake and draft rows in a consistent order; both are writable under internal-staff RLS. Read and validate the lead and linked evidence rows under existing staff read access. Update the lead only through `public.update_lead(jsonb)`, which performs the authorized row update. Requests/seeds/audit evidence must not be locked or mutated unnecessarily. Reject converted leads, quotes, clients, or any unexpected commercial child. Revalidate conversion state after the lead update and fail the whole transaction if a concurrent commercial conversion won.
5. Set the lead `archived_at` using the existing authenticated `update_lead` RPC; set the draft to `dismissed`; set intake status to `rejected`. All three changes must commit or roll back together.
6. Preserve `public_lead_intake_requests`, `public_quote_draft_seeds`, and all eight `public_quote_intake_audit` rows unchanged. Do not cascade, delete, redact, rewrite, or append an unsupported event type. Append the lead lifecycle event through the existing `public.record_audit_event(...)` internal-staff-gated CRM audit path; do not write directly to `audit_events`.
7. Re-running the operation on the already archived/rejected/dismissed state should return an idempotent no-op. Unexpected partial states should fail closed for manual review.

The function would add only `EXECUTE` on that single RPC for `authenticated`, revoked from `PUBLIC` and `anon`; it must not alter table grants, policies, FK rules, audit triggers, or the existing lead RPC. Since the lead RPC is itself `SECURITY DEFINER`, the wrapper must call it rather than widening direct lead UPDATE access. The operation must be independently reviewed for authorization, SQL search path, locking, and exact scope before any QA application.

This approach is deliberately a one-off exact-ID action. For future automated QA submissions, the scalable design is a server-authenticated `fixture_run_id`/fixture registry created by the trusted QA harness, propagated through intake/lead/draft/seed, with archive eligibility derived from that immutable registration. Do not infer synthetic status from a name, phone, or user-supplied flag.

### Audit of the archival action itself

`public_quote_intake_audit` is an intake-event stream whose current constraint does not include an archive event. The archival function must not mutate it. The existing `public.record_audit_event(...)` function is SECURITY DEFINER and checks active internal staff before inserting CRM lifecycle events into `audit_events`; use that narrow path with an explicit old/new `archived_at` value. The generic table is not append-only, so the claim is specifically that the eight intake audit rows remain immutable and the archive action is recorded through the existing staff-gated CRM audit API. Do not claim a stronger append-only guarantee for `audit_events` than the schema provides.

## Test plan required before QA

Run against a disposable PostgreSQL instance populated with the exact current table/FK/trigger definitions; never use QA or Production as the test database.

1. Anonymous and authenticated-without-active-membership calls fail and change no rows.
2. An active internal user can archive exactly one verified fixture through the authenticated RPC.
3. Wrong intake IDs, non-QA metadata, wrong contract version, mismatched lead/draft/request/seed, missing or extra audit rows, changed statuses, converted lead, quote/client child, or any unexpected child fail closed.
4. Success changes only lead `archived_at`, draft `status`, and intake `status`; request, seed, all eight audit rows, and their digests remain identical.
5. The audit append-only trigger remains enabled; direct audit `UPDATE`/`DELETE` remains denied.
6. A second call is idempotent and does not create duplicate events.
7. Two concurrent calls yield one state transition and one no-op; injected errors at each update roll back the entire transition.
8. Postcheck confirms no synthetic chain is active in lead/draft queues and no quote/client/job was created.
9. Direct authenticated calls to both quote-save RPCs cannot create a quote for an archived lead; editing a pre-existing quote remains compatible; an archived intake cannot be converted concurrently while the archive transaction runs.

The exact database integration matrix was not run. I started a temporary local PostgreSQL container with `--network none` and loaded `20260721_qa_baseline_schema.sql`; catalog inspection showed that this baseline does not include the current CRM P0 request/seed/audit tables or their constraints. The container was stopped and removed without remote connectivity. Re-running against this incomplete schema would give false confidence. Prepare an exact disposable schema from the reviewed CRM/PR migrations before implementing the candidate matrix. Existing PR #40/PR #41 lint/build and QA functional evidence are not substitutes for this new authorization/archival matrix.

## Local checks on the work branch

- `npm.cmd run lint`: PASS.
- `npm.cmd run build`: PASS.
- `npm test`: 976 passed, 4 skipped, 3 failed across 181 files. The failures are isolated to the existing CP-2B Windows launcher/sandbox tests: two `supabase_cli_target_missing`/child-command failures in `cp2bWindowsLauncherV3.test.mjs` and one `supabase_cli_target_missing` in `cp2bSandboxCompatibilityV6.test.mjs`. The expected local `node_modules/supabase/dist/cli` target is missing in this worktree environment. No application source files were changed by this design work.
- `git diff --check`: PASS before commit.

## Repository and release gates

- PR #40 is open/draft on `codex/crm-customer-type-intake`, head `c76c960457a74e974036a5fb62bbfb07f9c192b2`, based on `main`.
- PR #41 is open/draft on `codex/crm-intake-p0-permissions`, head `275d911f7614cdef45a1327512e2ca633cc4aed6`, based on PR #40's candidate. Vercel reports success for both heads; GitHub Actions returned no run for the current PR #41 head.
- Keep both PRs unmerged. The P0 branch depends on the customer-type candidate and must be integrated only after the parent candidate has been reviewed and the combined head reruns required CI/Vercel checks.
- The repository's migration-history/`db push` lock remains active. Before adding an active migration, reopen a scoped CRM security roadmap and resolve the documented migration-history/bootstrap gate. Do not add a runnable migration under `supabase/migrations` until that path is reviewed; no migration is included by this design commit.
- Production is a separate release gate: exact artifact/hash and schema preflight, backup/recovery proof, independent security review, separate owner authorization, then staged application and postchecks. Nothing in PR #40/#41 or this QA design authorizes Production.

## Go / no-go

**NO-GO** for merge or Production release. The P0 security behavior has prior QA evidence, but the cleanup is not yet executed, the archival RPC and database tests are not implemented, the current PRs are drafts, and CI evidence for PR #41's latest head is incomplete. QA archival remains a separately authorized write after the new RPC passes the disposable database matrix and is reviewed.

## Next actions

1. Open a scoped CRM intake-retention roadmap gate and reconcile the migration-history path before creating a runnable migration.
2. Implement the archived-lead guards on both quote-write entry points plus the minimal authenticated atomic archive RPC and disposable PostgreSQL test package in a dedicated security work branch.
3. Run all listed negative, concurrency, rollback, and preservation tests; obtain independent review.
4. Request exact QA-only approval for the tested migration and one bounded archival call; make no Production changes.
5. Verify rows/statuses/FKs/audit digests and update evidence; then review PR #41 with #40, run required checks on the final combined head, and proceed only through a separate Production release approval.
