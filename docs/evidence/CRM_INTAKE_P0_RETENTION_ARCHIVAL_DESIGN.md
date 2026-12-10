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

Use a single authenticated Postgres function call, not three browser/API writes, so the state transition is atomic. The prepared candidate is in `docs/evidence/CRM_INTAKE_P0_RETENTION_CANDIDATE.sql`; it is deliberately outside `supabase/migrations` while the repository migration-history lock remains active. Before claiming archival is terminal, the candidate also installs a quote guard limited to archived `qa` / `cp42b-v2` leads. It obtains a conflicting row lock so a concurrent insert is ordered against archival. It does not change quote behavior for non-CP42B or active leads. The archival RPC is narrowly scoped `SECURITY DEFINER`, not invoker: `public_lead_intake_requests` has FORCE RLS and no authenticated read policy, so invoker code cannot verify the idempotency link. Before any privileged read, the function calls the existing role-aware `public.require_authenticated_write()` gate; it has an empty search path, accepts only the two exact verified QA IDs, and is executable only by `authenticated`.

1. Accept only the intake row ID; derive the linked lead, draft, idempotency request, seed, and audit set from stored foreign-key relationships.
2. Verify an authorized CRM writer using `public.require_authenticated_write()`. This preserves the existing role check and denies active `readonly` memberships. Do not widen table policies or direct lead grants.
3. For this one-time operation, allow only the two exact verified QA intake IDs in the evidence record. Also recheck the QA environment and `cp42b-v2` metadata, matching submission links, expected current/final statuses, exactly one linked draft/lead/seed/request, and four audit rows per lead. Reject any mismatch.
4. Lock in lead → intake → draft → idempotency-request order. Locking the lead first serializes with the candidate quote guard; after all locks, revalidate the relationships and state. Update the lead only through `public.update_lead(jsonb)`. Read the seed and four audit records without modifying them. Reject converted leads, quotes, clients, or any unexpected commercial child.
5. Set the lead `archived_at` using the existing authenticated `update_lead` RPC; set the draft to `dismissed`; set intake status to `rejected`. All three changes must commit or roll back together.
6. Preserve `public_lead_intake_requests`, `public_quote_draft_seeds`, and all eight `public_quote_intake_audit` rows unchanged. Do not cascade, delete, redact, rewrite, or append an unsupported event type. Append the lead lifecycle event through the existing `public.record_audit_event(...)` internal-staff-gated CRM audit path; do not write directly to `audit_events`.
7. Re-running the operation on the already archived/rejected/dismissed state should return an idempotent no-op. Unexpected partial states should fail closed for manual review.

The candidate adds `EXECUTE` only for `authenticated` on the one archive RPC; it revokes execute from `PUBLIC`, `anon`, and `service_role`. It adds quote and client guard triggers scoped to CP42B QA provenance, and does not alter table grants, RLS policies, FK rules, the append-only audit trigger, or existing RPC definitions. An independent code review has since passed; runtime post-install verification in QA and separate exact QA write authorization are still required.

This approach is deliberately a one-off exact-ID action. For future automated QA submissions, the scalable design is a server-authenticated `fixture_run_id`/fixture registry created by the trusted QA harness, propagated through intake/lead/draft/seed, with archive eligibility derived from that immutable registration. Do not infer synthetic status from a name, phone, or user-supplied flag.

### Audit of the archival action itself

`public_quote_intake_audit` is an intake-event stream whose current constraint does not include an archive event. The archival function must not mutate it. The existing `public.record_audit_event(...)` function is SECURITY DEFINER and checks active internal staff before inserting CRM lifecycle events into `audit_events`; use that narrow path with an explicit old/new `archived_at` value. The generic table is not append-only, so the claim is specifically that the eight intake audit rows remain immutable and the archive action is recorded through the existing staff-gated CRM audit API. Do not claim a stronger append-only guarantee for `audit_events` than the schema provides.

## Test plan required before QA

Run against a disposable PostgreSQL instance populated with the exact current table/FK/trigger definitions; never use QA or Production as the test database.

1. Anonymous, authenticated-without-active-membership, and active `readonly` calls fail and change no rows.
2. An active internal user can archive exactly one verified fixture through the authenticated RPC.
3. Wrong intake IDs, non-QA metadata, wrong contract version, mismatched lead/draft/request/seed, missing or extra audit rows, changed statuses, converted lead, quote/client child, or any unexpected child fail closed.
4. Success changes only lead `archived_at`, draft `status`, and intake `status`; request, seed, all eight audit rows, and their digests remain identical.
5. The audit append-only trigger remains enabled; direct audit `UPDATE`/`DELETE` remains denied.
6. A second call is idempotent and does not create duplicate events.
7. Two concurrent calls yield one state transition and one no-op; a late injected error rolls the entire transition back.
8. Postcheck confirms no synthetic chain is active in lead/draft queues and no quote/client/job was created.
9. Direct authenticated calls to both quote-save RPCs cannot create a quote for an archived lead; editing a pre-existing quote remains compatible; an archived intake cannot be converted concurrently while the archive transaction runs.

The first baseline-only test was insufficient and that container was stopped. I then recovered the versioned CP42B table/trigger SQL from the local QA replay bundle, combined it in a new network-isolated disposable PostgreSQL container with the repository baseline plus PR #40 and PR #41 SQL, and exercised the candidate with synthetic fixtures only. The role-aware local matrix passed: unauthenticated, nonmember, and active `readonly` denials; exact-ID scope; quote/client preconditions; late-failure transaction rollback; both archive transitions; idempotent retry; unchanged eight-row audit digest; CRM audit insertion; enabled append-only trigger; denied `service_role` audit update; FK-restricted lead deletion; and rejection of a quote after archival. Both existing quote-write RPCs (`save_quote_with_lines` and `save_lead_quote_with_lines`) were also called as authorized staff and rejected the archived fixture without leaving quote rows. A separate two-session race test confirmed a concurrent quote insert blocks behind the lead row lock and is rejected after archival commits; postcondition was archived lead / zero quote rows. The test script refuses to run unless `CRM_RETENTION_LOCAL_OK=1` is explicitly supplied. The disposable container has been stopped and removed. This is local schema/behavior evidence only, not a QA write or independent review.

## Local checks on the work branch

- `docs/evidence/CRM_INTAKE_P0_RETENTION_CANDIDATE.sql`: installed successfully in the network-isolated local PostgreSQL instance.
- `scripts/qa/crmIntakeP0RetentionCandidate.test.sql`: PASS with `CRM_RETENTION_LOCAL_OK=1`; an unapproved run was refused with exit code 3 before fixture writes.
- Two-session quote/archive race check: PASS; quote insert returned the candidate's archived-CP42B rejection, and the postcondition was `archived_at IS NOT NULL`, zero quote rows.
- `npm.cmd run lint`: PASS.
- `npm.cmd run build`: PASS.
- Initial `npm test` in the bare worktree: 976 passed, 4 skipped, 3 failed across 181 files. The environment had no local Supabase CLI package under this worktree's `node_modules`, and the Codex sandbox's temporary path contained command metacharacters that invalidated Windows launcher fixtures.
- Controlled local rerun: copied the already-installed Supabase CLI 2.109.1 wrapper and Windows binary from the main checkout into ignored worktree `node_modules`, used an isolated temporary profile under the worktree, and removed Supabase tokens/database URLs from the test process. CLI invocations were limited to `--version`; no Supabase project listing, database command, or remote write was issued. Full suite PASS: 181 files, 979 passed, 4 skipped. The two affected files also passed independently: 25 passed, 1 skipped.
- No application source files were changed by the environment correction; temporary CLI copies and test profile were removed after the run.
- `git diff --check`: PASS before commit.

## Repository and release gates

- PR #40 is open/draft on `codex/crm-customer-type-intake`, head `c76c960457a74e974036a5fb62bbfb07f9c192b2`, based on `main`.
- PR #41 is open/draft on `codex/crm-intake-p0-permissions`, head `275d911f7614cdef45a1327512e2ca633cc4aed6`, based on PR #40's candidate. Vercel reports success for both heads; GitHub Actions returned no run for the current PR #41 head.
- Keep both PRs unmerged. The P0 branch depends on the customer-type candidate and must be integrated only after the parent candidate has been reviewed and the combined head reruns required CI/Vercel checks.
- The repository's `db push` lock remains active. QA migration source provenance is now reconciled read-only for all 116 registered records, but the active checkout has only 30 migration files and no complete ordered chain or disposable zero-pending plan. Do not add a runnable migration under `supabase/migrations` or run `db push` until that remaining chain/bootstrap gate is reviewed; no migration is included by this design commit.
- Production is a separate release gate: exact artifact/hash and schema preflight, backup/recovery proof, independent security review, separate owner authorization, then staged application and postchecks. Nothing in PR #40/#41 or this QA design authorizes Production.

## Go / no-go

**NO-GO** for merge, QA archival, or Production release. The archival candidate and local tests pass, independent code review passed, and QA migration-source provenance is resolved. Still pending: a complete ordered migration chain/zero-pending plan for any `db push`; QA runtime compatibility postchecks; separate exact QA write authorization; and successful required GitHub Actions checks on the final combined PR head. PRs #40 and #41 remain drafts. Production remains a separate release gate and has not been modified.

## Next actions

1. Keep `db push` locked until a complete ordered chain is staged in a reviewed disposable environment and its plan shows no unexpected SQL.
2. Obtain runtime QA schema preflight/postchecks for the candidate and a separate exact QA-only authorization before applying it and the two bounded archive calls; make no Production changes.
3. Review PR #40 first, then PR #41 against #40, and integrate the retention solution after both approved changes; run required GitHub Actions and Vercel checks on the final combined head.
4. Verify row/status/FK/audit invariants and update evidence. Production requires its own separate release review and authorization.

## Follow-up review — 2026-12-10

The read-only QA schema review found a mismatch that the prior disposable fixture did not model: `intake_submissions.id` differs from the canonical `public_lead_intake_requests.submission_id` / audit `submission_id`. The prior candidate and test reused one UUID for both. The candidate and local SQL test have now been edited to derive the canonical public ID from `intake_submissions.raw_payload->>'submission_id'`, then cross-check it against the lead's last submission ID and metadata. Request and seed cardinality is checked explicitly; the seed row is locked before checking the four original audit event types. Test fixture IDs now model the distinct IDs observed in QA.

The review also found that the existing `public.convert_lead_to_client(text,text)` authenticated SECURITY DEFINER RPC does not reject an archived lead. The quote trigger alone was insufficient. The candidate now adds a narrow SECURITY DEFINER `BEFORE INSERT OR UPDATE OF source_lead_id` trigger on `public.clients`; it locks the referenced lead and rejects only archived QA `cp42b-v2` leads. Its helper has an empty search path and no EXECUTE grants for `PUBLIC`, `anon`, `authenticated`, or `service_role`. It leaves the shared conversion RPC and its existing grants unchanged. The local test now calls the conversion RPC and asserts no client row remains.

The candidate was subsequently exercised in a disposable local Supabase Postgres 17 container (`public.ecr.aws/supabase/postgres:17.6.1.143`, no network, ports, or persistent volume). The current candidate hash `6DDA40732F57233A189CE4A59900EFBDB7EE40E40F66F4C99EADA34933007C9C` and rollback hash `67E07A736D03B56E624F8E0256AF340867994A584FF367FDE9C5676B29BBEB69` were confirmed. The test applied the baseline, CP42B intake/seed sources, PR #40 and #41 SQL, the existing staff authorization sources, and the candidate; then the disposable `/retention.test.sql` harness completed with `ROLLBACK`. Both distinct-ID fixtures archived, the repeated call returned `already_archived`, quote and client conversion attempts were rejected, the two original audit sets remained four rows each, and the final transaction rolled back. No SQL test was run against remote QA.

The first local test attempt exposed two omissions in the selected baseline, not a candidate defect: the fixture omitted the `portal_private` staff helper and `public.update_lead(jsonb)`. Both were identified in existing migrations and restored only inside the disposable container before the passing rerun. Read-only QA catalog inspection confirms both `portal_private` and `app_private` helpers exist in the actual QA schema, plus the required `public.update_lead(jsonb)`, `public.require_authenticated_write()`, and `public.record_audit_event(...)` functions. The local image is patch-version `17.6.1.143`, while QA reports `17.6.1.147`; this is a small environmental difference, not a schema contract mismatch.

The implementer's local security pass found the candidate bounded to the two exact intake IDs; the archive RPC calls the existing role-aware writer gate, uses an empty search path, and grants execution only to `authenticated`. Helper triggers have no direct execute grants. The quote and client guards lock the lead row, serializing their writes with archival. Audit rows are read and count-checked, never updated or deleted; the archive write uses the existing general CRM audit trail. The local tests cover the distinct canonical IDs, authorization, quote/client rejection, exact four-event sets, and idempotent retry. This is implementation evidence; see the independent review outcome below.

The current QA migration-history inventory is documented in [QA_MIGRATION_HISTORY_READONLY_20261210.md](QA_MIGRATION_HISTORY_READONLY_20261210.md). It classifies all 116 registered QA records by source and SQL content across available worktrees; the active checkout still has only 30 migration files. The overall `db push` lock remains active because there is no complete ordered local chain or disposable zero-pending plan. The candidate stays outside `supabase/migrations`; its locally validated SHA-256 is `6DDA40732F57233A189CE4A59900EFBDB7EE40E40F66F4C99EADA34933007C9C`. No `db push`, migration repair, QA write, merge, or deployment was performed.

### QA-only execution and rollback boundary

After the candidate's independent review (PASS) and a separate exact QA write authorization are recorded (the updated disposable PostgreSQL SQL test now passes), use a one-off QA-only application path. Do not use `db push`; its repository lock remains in force because the active checkout has no complete migration chain or disposable zero-pending plan:

1. Reconfirm that the selected Supabase project ref is exactly `kpvvydthlxupjjqqdpxy`; abort on any mismatch. Do not use the Production project.
2. Read-only preflight: verify both exact intake IDs still map to the same two lead IDs and canonical public submission IDs in their raw payloads/lead metadata; statuses remain `received` / `ready_for_review` / `new`; there remains exactly one request and seed per target, exactly four expected audit events per public ID, and zero linked quotes or clients. Verify the two candidate trigger names do not already belong to another object.
3. Verify the candidate file SHA-256 against the specifically approved artifact. Apply only `CRM_INTAKE_P0_RETENTION_CANDIDATE.sql` to QA through one exact, reviewed migration action with a unique descriptive migration name. Record the version returned by Supabase. This installs the bounded RPC and quote/client guards; it does not call the archival RPC or alter business rows. Do not also run `db push`.
4. Read-only postcheck: confirm the new functions use `SECURITY DEFINER` and empty search paths; the archive RPC is executable only by `authenticated`; both trigger helpers have no direct execute grants; both triggers are enabled on the expected tables; the eight intake audit rows and digest are unchanged; and no lead/intake/draft/request/seed/quote/client business row changed.
5. Before any archive RPC invocation, use the exact rollback in [CRM_INTAKE_P0_RETENTION_QA_ROLLBACK.sql](CRM_INTAKE_P0_RETENTION_QA_ROLLBACK.sql), SHA-256 `67E07A736D03B56E624F8E0256AF340867994A584FF367FDE9C5676B29BBEB69`. It drops only the two candidate triggers and three candidate functions in one transaction, without `CASCADE`; any unexpected dependency aborts the transaction. Verify both triggers and all three functions are absent. If the archive RPC has ever been called, stop: a separate authenticated compensating state transition with a new CRM audit record must be reviewed and approved; never delete or rewrite any of the eight intake audit rows.

This procedure is prepared, not authorized or executed. The independent code review and read-only provenance comparison are complete; the remaining gates are the disposable zero-pending path if `db push` is proposed, runtime QA compatibility/postchecks, exact QA write authorization, and successful checks on an approved combined PR head.

## Independent review and integration status — 2026-12-10

- Independent read-only review of the candidate SQL and rollback: **PASS**, with no high/critical findings. It confirmed the exact two-ID scope, existing role-aware authorization before privileged reads, empty `search_path`, authenticated-only archive RPC execution, ungranted trigger helpers, row-lock serialization for quote/client paths, fail-closed state checks, idempotent retry, preservation of the eight intake audit rows/FKs/triggers, and non-cascading transactional rollback. This reviews code and local evidence; it does not certify runtime QA behavior or authorize deployment.
- Read-only PR check: #40 remains open/draft at `c76c960457a74e974036a5fb62bbfb07f9c192b2`, base `main`; #41 remains open/draft at `275d911f7614cdef45a1327512e2ca633cc4aed6`, based on #40. Vercel status is `success` for both. GitHub Actions returned no workflow runs for either current pull-request head or for the push event queried on #41.
- Integration order is prepared: review/approve #40 and rerun checks; then review #41 on top of #40 and rerun checks; then bring the retention candidate onto the approved combined head and rerun all required checks. No merge or push was performed. Pushing is held because previous documentation-only pushes caused an automatic Vercel Preview deployment; require a deployment-safe path or explicit approval of that exact Preview side effect first.
- Read-only QA catalog compatibility check matched every column the candidate references, including `intake_submissions.lead_draft_id`, `lead_drafts.matched_lead_id`, the lead archival/provenance fields, request/seed/audit links, `quotes.lead_id`, and `clients.source_lead_id`. The candidate does not require `lead_drafts.lead_id`; that column is absent in QA, while the actual `matched_lead_id` link is present. Required helper signatures (`require_authenticated_write()`, `update_lead(jsonb)`, and six-argument `record_audit_event(...)`) are present. The original append-only audit trigger is enabled (`O`), and neither candidate trigger name currently exists. No required-column discrepancy was found. QA PostgreSQL is 17.6.1.147; the disposable test image was 17.6.1.143. This is a catalog compatibility check, not execution against live QA data.
- Follow-up Vercel CLI inspection from this worktree was read-only. `vercel project inspect --non-interactive` returned `link_required` because this worktree has no `.vercel/project.json`; explicit inspection by project name/team failed with `fetch failed`. No `vercel link` was run and no project settings were changed. The actual Ignore Build Step value therefore remains unverified. The local branch is now 15 commits ahead; no push was made.
- After the user's device-authorization screenshot, a read-only `vercel whoami` check still could not reach `api.vercel.com` because DNS resolution failed (`network_error`). Device authorization is visible in the screenshot, but the CLI session and project Ignore Build Step remain unverified from this worktree. No project settings were changed.

## Current remote-state recheck — 2026-12-10

- GitHub currently reports PR #40 and PR #41 as open, unmerged drafts. Both are mergeable but have no submitted reviews and no inline review threads. PR #41 is based on PR #40. The local retention branch's merge base is exactly PR #41 head `275d911f7614cdef45a1327512e2ca633cc4aed6`; it has 16 commits after that head, including the archival implementation and subsequent evidence/checkpoint commits. The local upstream branch is 16 commits behind the local HEAD. No remote ref was updated.
- PR #40's current description reports the QA-only customer-type migration, a signed-request-to-client-conversion synthetic runtime pass, and cleanup. PR #41's current description reports its QA permission migration and authenticated/anonymous authorization checks. These are PR-reported results; this recheck did not repeat the runtime tests or write to QA.
- PR #41's description also reports that cleanup of two synthetic submissions was rejected because it would delete eight append-only audit events. The exact rows remain pending cleanup; this task has not deleted, changed, or detached those events or their references.
- Read-only GitHub Actions queries returned zero workflow runs for both `pull_request` and `push` events at the current PR #40/#41 heads. Their combined commit status contains Vercel success only. Vercel deployment history independently returned `READY`, Preview (`target: null`) deployments for `c76c960...` (`dpl_HAeL8TcnTvpUGPsaL3rLFSev5axJ`) and `275d911...` (`dpl_3VDQCApgp5VEWs9d8G4xo9JgadMo`).
- An initial Vercel project-details read with an incorrect team selector returned 403, and the CLI fallback could not resolve the Vercel API hostname. A subsequent read with the known team slug succeeded but did not include Ignore Build Step. Historical deployments for both PR heads confirm that Preview builds are produced; the exact branch behavior is confirmed in the dashboard check below. No push or project setting change was made.
- Integration remains prepared, not complete: the PRs are still draft and have no submitted reviews; required GitHub Actions evidence is absent for their present heads. QA is `NO-GO` for the retention candidate until an approved exact QA application and postchecks are recorded; Production is `NO-GO` under the active restriction. No Production access or write occurred.

### QA audit reference preservation recheck

- Read-only SQL was run against QA `kpvvydthlxupjjqqdpxy` using the QA project identifier. The two synthetic submission IDs `344e18f8-c0c7-4bc4-b6be-7afc11d587a8` and `bde16c79-4ad0-4fb4-a1cc-4931e9bed6af` each have four unique audit events (eight total), with no missing lead, seed, or intake-request references. The append-only trigger remains enabled and all three audit foreign keys remain `ON DELETE RESTRICT`.
- The exact eight event IDs, associated lead/seed IDs, event types, and timestamps are recorded in [CRM_INTAKE_P0_QA_2026-12-10.md](CRM_INTAKE_P0_QA_2026-12-10.md). No audit row or reference was changed. The earlier failed DELETE query was scoped to 2026-12-10 UTC; these records occurred on 2026-12-09 UTC and the corrected 30-day read-only query is the authoritative current check.

### Vercel setting confirmed in dashboard

- The read-only Vercel project-details call succeeded when scoped by the known team slug `projectmanagmentnotion-costacleans-projects`, and confirmed the selected project is `costa-clean-app`. Its API response still does not expose the Ignore Build Step configuration.
- The authenticated project settings page (`Settings → Build and Deployment → Ignored Build Step`) visibly reports `Behavior: Automatic`; no custom Bash/Node script is configured. The page explains that Automatic skips previously deployed SHAs and otherwise allows the build. The local head is a new SHA, so publishing it through the connected Git repository would be expected to create a Preview deployment. The branch cannot be pushed under the current no-unauthorized-deployment restriction. No setting was changed.

### Original seven-commit checkpoint

- The checkpoint HEAD `b34801334b8bbd23561b01e4eb2d10ede3cca334` was exactly seven commits ahead of its then-current upstream `df4de22` (`origin/codex/crm-intake-audit-retention`): `69a91ef`, `6be685c`, `97c2f36`, `91f3f38`, `4a94edc`, `f1963c2`, `b348013`, in that order. Their aggregate diff changed four files: the archival candidate SQL, local QA test SQL, design evidence, and retrospective; it did not change application runtime files or a tracked migration.
- Thirteen local commits followed `b348013`: one code/test correction (`b013779`, aligning QA archival IDs and the client guard), then twelve evidence/documentation commits. At the recheck HEAD was `f407ae9ed89d010df22d7ad47097b58adb293e21`, 20 commits ahead of that upstream. No remote ref was updated. This separates the requested original seven-commit payload from subsequent local hardening/evidence.
