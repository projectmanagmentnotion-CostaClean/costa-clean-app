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
- Required integration/publication order is: (1) agree and implement the audited contract on the actual product route, then prove that same route and existing-lead match in QA; (2) retain the completed disposable PostgreSQL proof for migration `20261222100000_preserve_existing_lead_customer_type_on_intake_match.sql`; perform any full-schema QA execution only under separate exact authorization; (3) obtain independent security/recovery review and exact-head GitHub CI for the final candidate; (4) keep `DB_PUSH_LOCK` until the independent migration-history, baseline-separation, disposable-restore, and zero-pending-SQL gate passes; (5) before merge, inspect Vercel Git settings, constrain automatic Production deployment, and verify the custom alias still points to `dpl_8YnQ6xxs93MHvEJuy5fPMRSYDvb4`; (6) with distinct approvals and pre/postchecks, integrate #40, then #41, then the forward migration; (7) verify the resulting commit, alias, SSO, smoke flows, audit/idempotency and RLS; (8) use only the separately approved recovery plan if rollback is needed. The Vercel control cannot be chosen until its current Git settings are reviewed; no Vercel setting was changed here.

## Exact remaining gates

1. Define and implement the supported Production product route that calls the audited CP42B contract, or otherwise add the correct append-only audit and idempotency contract to the route actually used by this form. Keep any QA-only adapter out of shipped product code.
2. Verify that same route end-to-end in QA, including audit cardinality, denied requests, replay, and existing-lead match behavior. Do not rely on the separate signed CP42B route until the browser's real route is proven to reach it.
3. Re-run independent security review and CI on the exact final candidate after #1 and #2. Keep QA auth/migration evidence and archive B as already certified; do not repeat them without an invalidating code/schema change.
4. Reconcile migration identities and recovery/rollback evidence under the DB push lock. Obtain separate human review and exact authorization before any Production migration, merge, or deployment.

## Local implementation note

The only code change present over exact PR #41 is the no-mutation phone-match behavior in `api/_lib/publicQuoteRequestHandler.js` plus its regression test in `api/public-quote-request.test.js`. Because the branch starts at exact PR #41 rather than the QA harness branch, the temporary QA adapter commits are excluded from this candidate. A separate final reviewer confirmed compatibility with the PR #41 source and the critical Production route/audit blocker. No public-route architecture change was made because only a QA-specific audited Edge Function contract is available, not the corresponding Production implementation.

## Code separation checkpoint — 2026-12-22

- The product candidate is maintained on local branch `codex/crm-p0-product-candidate`, based on exact PR #41 head plus the existing phone-match correction and review evidence. Its tree excludes the QA CP42B proxy and QA-only config/helper/tests.
- The separate local branch `codex/crm-p0-qa-preview-relay` contains commit `aba94029695d952d72224c9ff2c0e3262cfcabd8` with the Preview-only HMAC relay and mocked contract tests. It is an isolated QA experiment, not part of PR #40/#41 or the product candidate. It has not been pushed or deployed.
- The product candidate still has no verified Production audit route. `api/public-quote-request.js` in the product tree retains the previously diagnosed dispatcher; unsigned form requests still reach the legacy handler in Production. The phone-match fix prevents that handler from patching/reclassifying a matched lead, but this does not add the missing append-only audit. Do not integrate or publish the candidate until the supported Production route is implemented and independently reviewed.
- Read-only inspection of the deployed QA RPC `submit_public_quote_request_qa(jsonb,text,text,jsonb)` confirms its behavior is distinct: it creates a fresh `LEAD-CP42B-*` record for every accepted request, creates intake/draft seed and four audit events, and writes the idempotent replay event on exact payload replay. It does not exercise Production's phone-match path. The current #40 classified-intake trigger updates `leads.customer_type` from incoming `customerType` whenever a matching intake row is inserted; because its predicate does not exclude an existing phone match, that migration path can reclassify an existing lead. Review and correct this before any live Production application. No QA data or schema was changed by this read-only inspection.
- PR #40/#41 remain open/draft/mergeable at `c76c960457a74e974036a5fb62bbfb07f9c192b2` and `275d911f7614cdef45a1327512e2ca633cc4aed6`. Both retain Vercel success; exact-head GitHub Actions `push`/`pull_request` runs are absent. No remote state changed.

## Candidate closure review — 2026-12-22

- The branch `codex/crm-p0-product-candidate` now has a local forward-only correction in `supabase/migrations/20261222100000_preserve_existing_lead_customer_type_on_intake_match.sql`. It changes only `create_crm_draft_from_classified_public_intake()`: a lead is classified only when its `public_intake_last_submission_id` matches the intake's `raw_payload.submission_id` and its type is null. Other matches keep their existing lead fields and create a `matched_existing_lead` draft. This file has not been applied to QA or Production.
- The focused existing-lead HTTP-handler suite passed: 11/11 tests; `npm run lint`, `npm run build`, and `git diff --check` passed on the current source. The previously recorded full candidate run remains 980 passed / 4 skipped after the phone-match correction; it was not repeated for the SQL/test/documentation-only addition.
- The new self-contained proof `supabase/qa/crm_customer_type_match_guard_disposable_proof.sql` passed against a fresh PostgreSQL 17.12 Supabase image in an ephemeral local container. It applied the candidate migration, verified four conditions (new lead classification and linked `ready_for_review` draft; matched existing lead classification and identity preservation plus linked `matched_existing_lead` draft), rolled the transaction back, and the container was stopped/removed. No live Supabase project was contacted. This verifies trigger behavior in the disposable minimal schema; it does not certify full production-schema integration, the browser-to-Production route, audit cardinality, RLS or idempotency.
- The independent reviewer confirmed that the disposable proof closes the trigger-specific regression gap. It does not close the live Production audit route or prove full-schema RLS, request idempotency, or recovery. The reviewer recommendation remains: do not integrate or publish yet.
- Current remote checks: GitHub confirms #40 open/draft/mergeable at `c76c960457a74e974036a5fb62bbfb07f9c192b2` and #41 open/draft/mergeable at `275d911f7614cdef45a1327512e2ca633cc4aed6`; exact-head workflow queries returned no runs for either. Vercel has READY deployment records for each exact SHA (`dpl_HAeL8TcnTvpUGPsaL3rLFSev5axJ` for #40 and `dpl_3VDQCApgp5VEWs9d8G4xo9JgadMo` for #41, both `target=null`). The production alias `app.costacleanbcn.com` still points to `dpl_8YnQ6xxs93MHvEJuy5fPMRSYDvb4`. The project is Git-connected to `projectmanagmentnotion-CostaClean/costa-clean-app`, and SSO is enabled for non-custom domains.
- Read-only Vercel UI inspection of Project Settings → Build and Deployment showed `Ignored Build Step` behavior `Automatic` and `Deployment Checks: No checks configured`. The Production Branch control was not exposed in the inspected settings surfaces. No Vercel settings were changed. Since the repository is connected and there is no configured deployment check, a future eligible main-branch push/merge may auto-deploy; production promotion protection is therefore unverified and must be explicitly checked or gated before integration.
- The current default-branch workflow `.github/workflows/ci.yml` has `push`, `pull_request`, and `workflow_dispatch` triggers. Its manual input only toggles the read-only QA project-scope job; checkout uses the dispatch event's ref and has no candidate-SHA input. Therefore manual dispatch cannot validate an arbitrary exact PR head. No workflow runs are present on #40/#41's exact heads, and no new event/push was created to trigger CI. Exact CI for the local final candidate additionally requires publishing that commit to GitHub under an explicitly authorized action.
- Audit evidence is route-specific. The deployed QA `submit_public_quote_request_qa` RPC's audit events prove that QA RPC path only. In this product branch, `src/features/publicIntake/publicQuoteRequestApi.ts` sends a JSON POST to `/api/public-quote-request` with only `Content-Type`, source, normalized input and bot-honeypot fields; it does not supply the signed production headers. `api/public-quote-request.js` consequently dispatches that form to the legacy `publicQuoteRequestHandler` in Production. The handler writes intake/draft and returns internal IDs but does not append the required audit events; its signed `production-web` mode is not reachable from the shipped form. The temporary Preview relay is on a separate local branch and is not part of this product candidate. Therefore the observed audit gap affects the actual route that would reach Production; it is not adapter-only.
- Exact #40/#41 migration discrepancy remains a version/identity mismatch plus SQL-text difference: canonical #40 file version `20261209100000` vs QA recorded `20261209155417`; prior evidence supports semantic equivalence of the noted differences, not byte identity. This new local forward migration is a distinct artifact and does not repair historical migration metadata.
- `DB_PUSH_LOCK.md` remains active. This candidate provides no disposable restore proof, history reconciliation, or zero-pending-SQL plan; do not run `db push`, migration repair, or Production migrations under this checkpoint.
- No push, merge, Vercel deployment, alias change, live QA/Production write, or schema change occurred. The separate QA relay branch and its prior evidence are preserved. The candidate is not release-ready until the actual product route has an audited contract and route-specific QA proof, the new migration is validated against the authorized full-schema target, exact-head GitHub Actions checks run, the Production auto-deploy guard is verified, and the independent human security/recovery review is completed.
