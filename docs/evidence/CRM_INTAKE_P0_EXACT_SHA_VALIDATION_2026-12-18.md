# CRM Intake P0 — exact-SHA CI and QA certificate

Date: 2026-12-18  
Repository: `projectmanagmentnotion-CostaClean/costa-clean-app`  
Status: candidate CI complete; Production release remains NO-GO.

## Candidate commits

- PR #40: `c76c960457a74e974036a5fb62bbfb07f9c192b2`
- PR #41: `275d911f7614cdef45a1327512e2ca633cc4aed6`
- Both remain open and draft. Neither candidate SHA changed.

## Exact-source CI method and results

GitHub's manual dispatch UI rejected #40/#41 because those refs lack the workflow. A temporary runner was created on `codex/crm-ci-candidate-runner-20261218`, based on workflow-only `main` commit `c1b806fdcbbcd65b160788bef2f23e9b10775f4c`. Runner HEAD: `9df0aa4d717fa2a9580ff84c5490751894dd1a5e`.

The runner accepts a full SHA input, validates it, checks out that SHA, and asserts the resolved `git rev-parse HEAD`. It publishes check runs against the original candidate commit. This produces exact-source checks without adding commits to the CRM branches. These are `workflow_dispatch` checks, not `push` or `pull_request` event runs.

- #40 dispatch [50280786293](https://github.com/projectmanagmentnotion-CostaClean/costa-clean-app/actions/runs/50280786293): Ubuntu check [155086381687](https://github.com/projectmanagmentnotion-CostaClean/costa-clean-app/runs/155086381687) PASS (179 files, 954 passed, 3 skipped); Windows [155086373863](https://github.com/projectmanagmentnotion-CostaClean/costa-clean-app/runs/155086373863) PASS (181 files, 979 passed, 4 skipped).
- #41 dispatch [50280854903](https://github.com/projectmanagmentnotion-CostaClean/costa-clean-app/actions/runs/50280854903): Ubuntu check [155086553028](https://github.com/projectmanagmentnotion-CostaClean/costa-clean-app/runs/155086553028) PASS (179 files, 954 passed, 3 skipped); Windows [155086607272](https://github.com/projectmanagmentnotion-CostaClean/costa-clean-app/runs/155086607272) PASS (181 files, 979 passed, 4 skipped).
- `npm ci`, lint, tests and build passed on both runners for both candidates. The optional credentialed QA-scope job was skipped.
- The first helper run failed because `checks: write` was missing; that was corrected on the helper branch. The corrected helper run [50280523018](https://github.com/projectmanagmentnotion-CostaClean/costa-clean-app/actions/runs/50280523018) passed. This failure preceded candidate checkout and was not a CRM test failure.

## Supabase QA state (read-only)

All queries targeted CostaClean QA `kpvvydthlxupjjqqdpxy`; Production was not queried or written.

- Migration `20261209100000_public_quote_customer_type_to_crm` is recorded as remote version `20261209155417`.
- Migration `crm_intake_permissions_p0` is recorded as `20261209180029`.
- `leads.customer_type` and `clients.customer_type` exist, are nullable, and have the expected `particular` / `empresa` constraints.
- Classified-intake/draft and client conversion triggers are present.
- This was a metadata/state confirmation. Previously approved runtime, RLS and cleanup tests were not repeated; archival B was not repeated.

## Review and release gates

- Vercel reports success for both candidate Preview deployments, but current Vercel API access returned 403 when checking environment metadata. The Preview's server-side Supabase target therefore remains NOT VERIFIED; no Preview API endpoint was called.
- No formal reviews are submitted in GitHub. Previously recorded independent findings remain gates: #40 still needs Production ACL verification; #41's preflight/postcheck does not establish exact full policy definitions and all effective grants.
- The Production migration order remains #40 SHA-256 `40D07E8B71E06F87C411FE84BB90A80964624273F81F339D0BA0BB301980B00C`, then #41 SHA-256 `F40D2E7E236DF02AFF9251E6C91DFA9E94DA07F7AF3E9AE8E20A3C544CB9329D`.
- Production migration history must be reconciled in full; backup/restore proof and independent forward-only contingency review are incomplete. Keep `DB_PUSH_LOCK`. The QA archival/retention migration is excluded from Production.
- Production changes in this closure: **zero**. No CRM merge, `db push`, migration, deployment, DNS change or intake activation occurred.

## Decision

Exact-head CI: PASS. QA schema state: PASS. Preview backend isolation: NOT VERIFIED. Production readiness: NO-GO. Continue only after the remaining independent review, recovery, environment and authorization gates are met.
