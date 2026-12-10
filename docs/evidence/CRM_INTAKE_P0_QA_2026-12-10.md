# CRM intake permissions P0 — QA evidence

**Date:** 2026-12-10 (Europe/Madrid)  
**Candidate:** CRM PR #40, base commit `c76c960457a74e974036a5fb62bbfb07f9c192b2`  
**Target:** Supabase QA `kpvvydthlxupjjqqdpxy` only  
**Production:** read-only catalog inspection; no writes, migrations, function deployments, flags, or data changes.

## Migration

- File: `supabase/migrations/20261209180029_crm_intake_permissions_p0.sql`
- Supabase QA migration version: `20261209180029`, name `crm_intake_permissions_p0`
- Source-file SHA-256: `F40D2E7E236DF02AFF9251E6C91DFA9E94DA07F7AF3E9AE8E20A3C544CB9329D`
- Applied through the Supabase migration action to QA; the preflight and in-migration postchecks completed successfully. The action received an inline SQL equivalent, not byte-for-byte file contents; differences were formatting and exception wording only. The hash identifies the reviewed PR file, not the action payload bytes.
- Removes the public INSERT policy and broad legacy policies on `intake_submissions` and `lead_drafts`.
- Replaces them with one `FOR ALL TO authenticated` policy per table, using and checking `portal_private.is_active_internal_staff(auth.uid())`.
- Revokes all direct table privileges from `PUBLIC`, `anon`, and `authenticated`, then grants authenticated row-level CRUD only. `service_role` grants are preserved.
- No schema/table/trigger/function, flag, or application behavior change beyond those two tables’ policies and grants.

## Effective QA permissions after migration

| Table | anon SELECT/INSERT | authenticated CRUD | authenticated TRUNCATE/REFERENCES/TRIGGER | service_role CRUD |
|---|---|---|---|---|
| `intake_submissions` | denied / denied | granted, constrained by RLS | denied | preserved |
| `lead_drafts` | denied / denied | granted, constrained by RLS | denied | preserved |

The only policies on these tables are the canonical `CRM internal staff manage` policies. Both RLS expressions are `portal_private.is_active_internal_staff(auth.uid())`.

## Authorization matrix performed against live QA Postgres

- **Anonymous read:** denied with `permission denied for table intake_submissions`.
- **Anonymous write:** denied with `permission denied for table lead_drafts` before any row was inserted.
- **Authenticated without membership:** the live Postgres `authenticated` role with a QA-only synthetic, nonexistent subject saw zero rows. The role was reset in a rolled-back read-only transaction.
- **Active internal staff:** a temporary fixture pair was inserted inside a transaction, then the live `authenticated` role was evaluated with the subject of an existing active QA membership. It saw the linked intake and draft (`1` each); one draft UPDATE matched one row. The transaction was rolled back, including fixture and trigger effects.
- **Scope:** these CRM intake tables are workspace-wide and have no tenant/owner/assignment column. The app’s existing scope is active internal staff membership; no tenant partition exists to test. No membership is denied as out of scope.
- These SQL checks exercise the actual PostgreSQL role, grants, RLS policy, and helper, but are not an end-user Auth API login test.

## Privileged function / signed intake check

- `public.submit_public_lead_intake_qa(jsonb,text,text)` remains `SECURITY DEFINER`; EXECUTE is denied to `anon` and `authenticated`, retained only for `service_role`.
- `public.create_crm_draft_from_classified_public_intake()` remains a non-definer trigger function, not executable by `anon` or `authenticated`; service-role privileges remain.
- QA Edge Function `public-lead-intake` is active, version 31, `verify_jwt=false`; its application-level HMAC verification remains the public gate.
- From the Web PR #6 QA Preview, submitted exactly one synthetic `Particular` and one synthetic `Empresa` through the signed intake route. Both returned “Solicitud recibida”. Read-only QA confirmation showed the requested customer type propagated to each intake, lead, and draft. No Production endpoint or flag was used.

## Cleanup status and audit handling

The two signed QA submissions created two synthetic intakes, two drafts, two leads, two idempotency request rows, two draft seed rows, and eight append-only `public_quote_intake_audit` rows. No quotes, client conversions, or `audit_events` were linked to them.

An exact, guarded cleanup transaction was prepared to remove only these two QA fixtures. Automatic approval review rejected it because it would permanently delete the eight append-only intake-audit rows. **The rejected transaction was not executed.** No trigger was disabled. The audit rows and linked synthetic leads therefore remain; cleanup is incomplete. A subsequent read-only follow-up was not run because automatic approval review reported the account usage limit and said not to bypass the gate.

Resume cleanup only with a path that preserves the eight audit rows, or with a separate explicit decision to purge those QA audit rows. Do not retry the rejected transaction or route it through another executor.

## Production application procedure (prepared, not executed)

1. Re-run the exact catalog preflight in Production and compare table names, policy names, helper signature, grants, and active functions with the recorded baseline.
2. Verify the migration file’s SHA-256 above and confirm its target refs in the change record.
3. Take a normal pre-change backup under the Production release process; do not make a backup as part of this QA task.
4. Apply this one migration to the explicitly approved Production project only after a separate approval.
5. Verify the two canonical policies, effective table grants, helper EXECUTE boundary, and successful signed QA/Production smoke tests under the separate release gate.
6. If preflight differs or a postcheck fails, stop and use the organization’s migration rollback/recovery process; do not improvise a compensating policy change.

## Remaining

- Preserve-audit QA cleanup and post-cleanup zero-residue verification.
- Draft security PR #41 is open against PR #40’s candidate branch: `https://github.com/projectmanagmentnotion-CostaClean/costa-clean-app/pull/41`. Commit `89125b498e9790d6a288c3b21ca6f2a7d45aa813` is pushed. PR #40 has a link to #41; neither is merged.
- Production migration and publication remain unauthorized and unperformed.

## Recovery follow-up — 2026-12-10

- Recovered the existing worktree at `C:\Users\USUARIO\costa-clean-app\.worktrees\crm-intake-p0-permissions`; branch `codex/crm-intake-p0-permissions` was clean and matched `origin` at `5ce77d144efd93caf607c22f7f082c8f013a5458` before this documentation update. The older sibling path `C:\Users\USUARIO\costa-clean-app.worktrees\crm-intake-p0-permissions` is not the active checkout.
- Read-only verification against Supabase QA `kpvvydthlxupjjqqdpxy` confirmed the two exact synthetic fixture groups remain: 2 `intake_submissions`, 2 `lead_drafts`, 2 `leads`, 2 `public_lead_intake_requests`, 2 `public_quote_draft_seeds`, and 8 `public_quote_intake_audit` rows.
- The append-only trigger `public_quote_intake_audit_append_only` remains enabled (`O`) and rejects `UPDATE`/`DELETE`. The audit table has `RESTRICT` foreign keys to `leads`, `public_quote_draft_seeds`, and `public_lead_intake_requests`; request rows and seeds also have `RESTRICT` references to leads. Deleting those parents while preserving all eight audit rows is impossible under current referential constraints. Deleting audit rows, changing constraints, disabling triggers, or using privileged SQL to circumvent application authorization is out of scope and was not attempted. The audit event check currently allows only `submission_accepted`, `idempotent_replay`, `conflict`, `lead_created`, `seed_created`, and `review_initialized`.
- No cleanup write was performed. All eight audit events and their linked parents remain intact. The cleanup is **not complete**; it requires a separately designed, authorized archival/redaction path that preserves the audit contract or a schema owner decision about long-term retention. Do not retry the rejected full-delete transaction.
- No Production writes, migration applications, or deployments occurred during this recovery follow-up.

## Read-only audit preservation check — 2026-12-10

Queried only CostaClean QA (`kpvvydthlxupjjqqdpxy`). The two synthetic submissions still have four unique append-only audit events each (eight total); every event still resolves to its lead, seed, and request row. The append-only trigger is enabled (`O`) and all three audit foreign keys use `ON DELETE RESTRICT` (`r`). No update, delete, trigger change, or constraint change was issued.

| Submission | Lead | Seed | Event IDs and types |
|---|---|---|---|
| `344e18f8-c0c7-4bc4-b6be-7afc11d587a8` | `LEAD-CP42B-947eefab-0dd0-43bc-b53c-7e209e0042e9` | `04cb1064-1f36-4fb3-b398-c2de94377823` | `2d0f4df4-4e49-403c-9961-ed277571d771` submission_accepted; `4a2cfce1-fed8-4619-9a00-1c9a246d1e5f` review_initialized; `703478cb-d18b-43e3-83f4-10967865a781` lead_created; `ded75406-ead1-48c3-a665-856cf06db0a8` seed_created |
| `bde16c79-4ad0-4fb4-a1cc-4931e9bed6af` | `LEAD-CP42B-2ffbe802-e547-4217-a9a2-d58686f8cb1a` | `c94d6944-6bd8-4ebf-8f06-2149599c7458` | `555a4b29-fac9-4200-a119-771139c9e100` lead_created; `5a971198-ffae-454c-aba0-32414eb04682` review_initialized; `9932b5f7-6b10-4da5-8acd-389f426fec45` seed_created; `eaf4b348-7137-475d-b92f-a8e4692f52b6` submission_accepted |

The first submission's events occurred at `2026-12-09 18:08:54.420412+00`; the second's at `2026-12-09 18:08:06.209021+00`. The complete eight-ID list above is the preservation baseline for any future authorized cleanup design. Do not delete the audit rows, detach their references, or alter the append-only contract.

## Retrospective

The initial catalog check showed why grants and RLS must be evaluated separately: `lead_drafts` had anon table write grants in QA, and authenticated had table privileges outside row-level CRUD. The small fix closed those grants while preserving the existing active-staff predicate and server-side signed intake. Authorization tests should exercise both the real database role and the effective privilege catalog. Cleanup needs a fixture-specific path that preserves append-only audit evidence; a cleanup query must stop when its exact scope includes irreversible audit deletion, even when the remaining data is synthetic.
