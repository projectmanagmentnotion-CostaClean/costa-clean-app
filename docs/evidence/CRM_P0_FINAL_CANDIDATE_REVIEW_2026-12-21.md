# CRM P0 final candidate review

**Review date:** 2026-12-21

**Worktree:** `codex/crm-p0-final-candidate`

**Candidate base:** PR #41 exact head `275d911f7614cdef45a1327512e2ca633cc4aed6` (which includes PR #40)

**Remote PRs:** #40 `c76c960457a74e974036a5fb62bbfb07f9c192b2`; #41 `275d911f7614cdef45a1327512e2ca633cc4aed6`

**Production / merge / push / db push:** none performed

## Decision

**NOT READY for integration or publication.** The public form in this repository does not call the signed CP42B intake path. Its Production request is unsigned, falls through to the legacy handler, and is written using the server-side service-role key without the production intake gate, signed idempotency, or CP42B append-only audit. The signed QA evidence is valid for the separate CP42B route and does not certify the public form that this frontend submits.

The focused phone-match correction is implemented and locally verified, but it does not close this route/audit blocker. No remote candidate was updated.

## Exact source-path finding

- `src/features/publicIntake/publicQuoteRequestApi.ts` posts `/api/public-quote-request` with only `Content-Type`; it supplies no signed headers.
- `api/public-quote-request.js` routes requests without signed headers to `qaPreviewFormHandler` on Preview and `legacyHandler` otherwise. Therefore the current Production form uses `legacyHandler`; it does not enter `productionWebHandler`.
- In `api/_lib/publicQuoteRequestHandler.js`, `legacy` is not included in `isWebIntake` or `isSignedWebIntake`. The kill switch and `verifyPublicWebIntake` are therefore not applied. The handler uses `SUPABASE_SERVICE_ROLE_KEY` and writes `intake_submissions`, `leads`, and `lead_drafts` directly over REST.
- Idempotency is conditional on `isWebIntake`; the legacy Production route does not use it. It also does not write `public_quote_intake_audit` or `audit_events`.
- The signed QA CP42B flow and its eight audit records exercise a different endpoint/data contract (`public_lead_intake_requests` and `public_quote_draft_seeds`). That evidence cannot be transferred to this frontend path.
- Read-only inspection of Supabase QA `public-lead-intake` v31 (bundle SHA-256 `224579c3e3e3d910ac916ac7e6204a785becf2be45e1ae7fab931531b07a263b`) confirms it is pinned in code to the QA project ref, requires environment `qa`, a timestamp, idempotency key and HMAC secret, and uses `verify_jwt=false` with application-level verification. Its `cp42b-v2` branch calls the QA-only `submit_public_quote_request_qa` RPC and returns a receipt ID. No corresponding Production Edge Function source or route is present in this repository; the QA function cannot be reused as a Production target.
- A read-only Edge Function inventory of Production project `wfxnwfcdjainpojhbdri` returned only `submit-public-gym-manual-quiz` v7; no `public-lead-intake` function is deployed there. No Production function was called or changed. This confirms the public form's Vercel legacy route has no deployed Production CP42B function to delegate to today.

These are source-level findings, independently confirmed by a separate read-only reviewer. No Production request was sent.

## Contract mapping required before replacing the route

- The deployed QA CP42B v2 contract requires `environment: 'qa'`, `source: 'public_web'`, `submission_id` as a UUID, `customer_type`, privacy/consent fields, attribution, and bounded operational notes. Its idempotency header is `x-costa-idempotency-key`; its HMAC covers the exact raw JSON body with a five-minute timestamp window.
- The current browser API sends `source: 'public_quote_form'`, normalized form data, timing and a honeypot value. It sends no submission UUID and no signature. A Vercel-side relay would need to validate/map this payload, create a stable idempotency UUID, serialize the exact CP42B body, and sign it server-side. The Edge Function itself holds the service-role key; Vercel should not.
- CP42B returns a public `receiptId` only. The current UI contract requires internal `leadDraftId`/`leadId` fields and displays `leadDraftId` as the visitor's “Referencia”. The response contract therefore needs a deliberate change so the public UI uses a public receipt, not an internal CRM identifier.
- These are necessary implementation decisions, not runtime-certified behavior. The user has not supplied an existing Production endpoint contract; QA's HMAC secret is not present in the Vercel Preview metadata snapshot, and the exact Preview deployment is absent. No secret was read or transmitted, and no UI/API change was guessed.

## Phone-match correction

The local candidate now returns the matched existing lead without PATCHing it. A focused signed-request test covers an Empresa submission matching a Particular lead and asserts there is no lead POST/PATCH and the original lead classification, name, email and status stay intact. The new intake/draft keeps the requester's submitted customer type and is marked `matched_existing_lead`.

The draft still stores `matched_lead_id` based on phone/email matching. That association is explicitly pending staff review; the correction prevents the public request from rewriting the existing lead, but does not prove that the matched identity is correct. The original QA evidence documenting the earlier mutation remains historical evidence and is not erased.

## Test evidence

- Before this correction, the preserved checkpoint recorded 993 passing tests and 4 skipped.
- Exact candidate base plus this correction: the suite was run once under the documented Windows-safe temporary profile: **181 files passed, 980 tests passed, 4 skipped**. The first run's three failures were local CLI launcher/package errors (`supabase_cli_target_missing`, `command_failed:node.exe:redacted`); the successful rerun used the existing local Supabase CLI package copied temporarily into the worktree and removed afterward. No test or security gate was disabled.
- `npm run lint`: passed.
- `npm run build`: passed.
- The phone-match test is unit/mock coverage. It is not a new live QA or Production audit test.

## PR and migration status

- PR #40 is still open, draft, mergeable, head `c76c960457a74e974036a5fb62bbfb07f9c192b2`.
- PR #41 is still open, draft, mergeable, head `275d911f7614cdef45a1327512e2ca633cc4aed6`, based on #40.
- Neither remote PR head includes local candidate commit `e1a972a169df6a8ac13ccc3865b3b8671dd8c0db`. The local branch is one commit ahead of exact #41 head, and no new exact-head CI run exists for it. No push or merge occurred.
- #40's canonical file is `20261209100000_public_quote_customer_type_to_crm.sql`, SHA-256 `40D07E8B71E06F87C411FE84BB90A80964624273F81F339D0BA0BB301980B00C`. QA records the applied version as `20261209155417`; the version mismatch is a migration identity/numbering discrepancy. The QA execution used inline SQL rather than the tracked file byte-for-byte; the recorded differences were formatting and exception wording. The evidence supports semantic equivalence, not byte identity. Preserve this distinction in independent review and do not silently rewrite history.
- #41's canonical migration is `20261209180029_crm_intake_permissions_p0.sql`, SHA-256 `F40D2E7E236DF02AFF9251E6C91DFA9E94DA07F7AF3E9AE8E20A3C544CB9329D`.
- QA archival B is complete; its eight original audit events remain preserved and two archival audit events were appended. It was not repeated.
- `docs/DB_PUSH_LOCK.md` remains authoritative. Its collision/legacy-history/baseline conditions and absence of an approved zero-pending-SQL proof remain unresolved. No history repair or migration execution is part of this candidate.

## Vercel QA state

Read-only metadata for project `costa-clean-app-qa-v1` (`prj_KcET0Ik0k3YzVxpkeXnVuisza1QY`) returned only the public Preview Supabase URL, public publishable key, and `SUPABASE_URL` set to QA. It did not return `COSTA_PUBLIC_WEB_INTAKE_QA_SERVICE_ROLE_KEY` or the QA intake enable flag. The latest listed deployment is a documentation deployment for PR #41. An exact Vercel SHA query for the explicitly authorized commit `03c5bb35abfaf34b5e7f065824e3acaad849e0f0` returned zero deployments. No deployment was created in this review.

The environment metadata API is a snapshot; it cannot establish that the manually entered value was not just saved moments earlier. The user's latest message says the secret was saved, but the latest metadata response does not list it. Before a future Preview run, Vercel metadata must show the exact variable exists, scoped to Preview, without decrypting it, and deployment metadata must prove the exact reviewed commit and QA-only target. The current record does not provide that confirmation.

For the main Vercel project `costa-clean-app` (`prj_SjR3KtjAoBMhP5foigsyCEmxHojh`), the current alias lookup confirms `app.costacleanbcn.com` points to `dpl_8YnQ6xxs93MHvEJuy5fPMRSYDvb4`, commit `26dcf7fccf4dab88efe6e5a01e297c73874fb3da`. The workflow-only deployment `dpl_KVbdtcMzaThWXfrQT3znxJJp3JPL` remains a Production-target deployment record but is not the deployment returned for the production alias. This confirms the earlier rollback's current alias state; no routing change was made.

## Recovery and release controls

- Do not use a destructive inverse for #41 after real traffic: it restores anonymous `intake_submissions` insertion. Dropping #40's columns after classified traffic can discard `customer_type`. If an ordered Production rollout is ever approved and a step is ambiguous, stop and prepare a reviewed forward-fix; do not improvise rollback SQL.
- Existing restoration evidence does not establish a disposable Production-equivalent restore, and the reviewed lock criteria still require a separately controlled disposable proof. No Production dump, metadata repair, migration, or schema write was performed here.
- Keep `DB_PUSH_LOCK` active until unique migration identities and baseline separation are established, private schema/history backups are verified, a disposable bootstrap/repair proof passes, metadata repair receives separate exact QA/Production authorization, and a dry-run proves zero unexpected SQL. A release approval does not imply a `db push` approval.
- A future integration/publication sequence is: (1) resolve and certify the actual public form's audited Production endpoint and exact QA equivalent; (2) obtain independent security/recovery review and exact-head GitHub CI; (3) retain `DB_PUSH_LOCK` until its independent migration-history/disposable-restore gate is satisfied; (4) before any merge, review the connected Vercel Git settings and disable or safely constrain automatic Production assignment, verifying the current alias still points to `dpl_8YnQ6xxs93MHvEJuy5fPMRSYDvb4`; (5) with separate approval, apply #40 then #41 migration in order with each pre/postcheck; (6) merge #40 then #41 only after checks pass, and verify the resulting deployment commit, custom-domain alias, smoke checks, audit/idempotency and RLS; (7) stop/rollback traffic only under the approved recovery plan. The exact Vercel control cannot be chosen until its current Git settings are reviewed; no Vercel setting was changed in this review.

## Exact remaining gates

1. Define and implement the supported Production product route that calls the audited CP42B contract, or otherwise add the correct append-only audit and idempotency contract to the route actually used by this form. Keep any QA-only adapter out of shipped product code.
2. Verify that same route end-to-end in QA, including audit cardinality, denied requests, replay, and existing-lead match behavior. Do not rely on the separate signed CP42B route until the browser's real route is proven to reach it.
3. Re-run independent security review and CI on the exact final candidate after #1 and #2. Keep QA auth/migration evidence and archive B as already certified; do not repeat them without an invalidating code/schema change.
4. Reconcile migration identities and recovery/rollback evidence under the DB push lock. Obtain separate human review and exact authorization before any Production migration, merge, or deployment.

## Local implementation note

The only code change present over exact PR #41 is the no-mutation phone-match behavior in `api/_lib/publicQuoteRequestHandler.js` plus its regression test in `api/public-quote-request.test.js`. Because the branch starts at exact PR #41 rather than the QA harness branch, the temporary QA adapter commits are excluded from this candidate. A separate final reviewer confirmed compatibility with the PR #41 source and the critical Production route/audit blocker. No public-route architecture change was made because only a QA-specific audited Edge Function contract is available, not the corresponding Production implementation.
