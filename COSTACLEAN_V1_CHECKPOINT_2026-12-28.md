# CostaClean V1 — checkpoint 2026-12-28

## Active goal
Close CostaClean V1 safely. Keep Production protected, keep `DB_PUSH_LOCK` active, and do not merge or publish. Do not repeat migrations or previously certified work.

## Candidate and verification

- Worktree: `C:\Users\USUARIO\costa-clean-app\.worktrees\crm-p0-customer-type-fix`
- Branch: `codex/crm-p0-product-candidate`
- Parent candidate: `e5d9fb7d43ba56ecbd5e4046a3630797f6ee5ccc`.
- Security-remediation code commit: `38ba17ccd4142bb288ed813886e5ee529903bec4` (candidate branch; push is being completed now).
- The code commit adds server-authenticated issuer-profile delivery, removes static issuer/bank values from invoice and quote A4 modules, wires previews and document exports, and adds endpoint/client validation tests.
- Verification: lint PASS; build PASS; Vitest 183 files, 1,000 passed, 4 skipped; API handler `node --test` 6/6 PASS. The Windows launcher requires a worktree-local TEMP/TMP/TMPDIR and `SUPABASE_TELEMETRY_DISABLED=1` plus `SUPABASE_NO_UPDATE_NOTIFIER=1`; with those controls the full suite passes. CI workflow sets the telemetry controls. The launcher failure was environmental, not an app regression.
- Build scan of `dist` found no files matching Spanish NIF or IBAN patterns. This scan does not prove a complete privacy audit.

## Sensitive bundle review and correction

- Invoice A4 and quote A4 had hard-coded issuer identity, tax ID, and address. The invoice also had a hard-coded bank account. These were in client bundles. They originated in the document components introduced by the March 2026 commits. Do not copy the values into tickets, reports, or chat.
- There was no existing authenticated issuer-profile runtime source. The candidate now reads a server-only `COSTACLEAN_ISSUER_PROFILE_JSON` configuration through `/api/issuer-profile`. The endpoint requires Preview on the exact candidate branch, the exact QA Supabase project reference, a valid Supabase access token, and an active internal-staff membership read permitted by RLS. It uses only the public anon key with the caller token; it does not use service-role credentials or change schema/policies. Responses are `private, no-store`; errors do not reveal configuration or upstream details. Missing configuration fails closed.
- No real issuer values were added to source or local config. Before a Preview can render fiscal documents, the owner must privately verify the issuer details and enter the approved profile in branch-scoped Preview environment variables. Production remains disabled unless separately configured and authorized.
- `public/branding/share-cover.jpg` has zero EXIF entries; decoded pixels and dimensions match the preserved parent blob exactly.

## Vercel and visual QA

- `.vercel/project.json` points to QA project `costa-clean-app-qa-v1` (`prj_KcET0Ik0k3YzVxpkeXnVuisza1QY`).
- Official Preview mechanism: `vercel deploy` from the QA-linked worktree, without `--prod`. CLI access in the prior session could not resolve the Vercel API; no alternate API/bypass was used.
- No Preview has been deployed for this remediation. Browser visual certification is therefore pending. No alias, promotion, Production change, Supabase write, migration, or schema change occurred.

## Browser-to-RPC QA preparation

- App path can target `/api/public-quote-request-qa`.
- QA-only Vercel handler requires Preview, exact branch `codex/crm-p0-product-candidate`, explicit QA flag, and Supabase URL pinned to `kpvvydthlxupjjqqdpxy`; it calls `submit_public_quote_request_transactional`.
- The QA service-role environment variable was removed under the prior cleanup approval. It remains absent; do not re-add or use Production credentials.
- After the exact isolated Preview exists and the owner-profile config is verified, request exact QA synthetic-write approval before two synthetic submissions (Particular and Empresa). Verify classification, privacy acknowledgment, idempotency, permissions, audit events; perform only approved logical cleanup and verify zero residue. No Supabase writes have occurred in this checkpoint.

## Legal package

- The four exact 7/12 originals and their approval manifest still match. V1.1 remains a separate editorial variant. Clean V1.3 drafts derive from the 7/12 originals through V1.2 redlines and remain proposals.
- Legal worktree: `C:\Users\USUARIO\costa-clean-app\.worktrees\costaclean-v1-owner-review`
- Branch `codex/v1-owner-review`, local commit `ed445b66b444132f6bb5275cf22f74ffa0712fe5`.
- V1.3 is not editorially approved, not reviewed by professional counsel, and not authorized for publication. The V1.2 working file still reports Git status `M`, but `git diff` is empty; preserve it and do not reset.

## Next actions

1. Get one bundled owner response to the legal questionnaire: editorial baseline; identity/contact verification; legal basis and separate privacy acknowledgment vs optional marketing; proof/exceptions for 12-month deletion; processors/transfers/cookies inventory; counsel review of distance contracting/withdrawal/complaints; final editorial approval and separate publication authorization.
2. Owner verifies the issuer details privately and configures the branch-specific Preview variables without sharing values in chat. Check active Preview access before storing personal/fiscal/banking details.
3. Deploy the exact candidate only through the official Vercel Preview workflow. Verify deployment SHA and SSO, then complete visual QA at required viewports.
4. Obtain separate exact QA synthetic-write approval before browser-to-RPC submits. Keep `DB_PUSH_LOCK` active; do not rerun migrations.
5. Do not merge or publish. Production remains untouched.
