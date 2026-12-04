# Smart Expenses and Suppliers V1 — QA migration plan

Status: this plan records the preparation state from 2026-12-01. A later read-only migration-history check on 2026-12-04 confirms the five planned migrations were applied in Supabase QA `kpvvydthlxupjjqqdpxy`; do not replay them. Production remains out of scope.

## Reconciliation evidence (2026-12-01)

The read-only QA migration list contains the existing N51–N55 chain under these versions:

- `20260924161238` `n51_smart_expense_capture`
- `20260928173312` `n52_document_extraction_foundation`
- `20260930104548` `20260930095656_n53_expense_capture_normalization_runtime`
- `20261001150521` `n55_confirm_expense_capture`
- `20261001193451` `n55_confirm_expense_capture_concurrency`
- `20261002095036` `n55_openai_provider_contract`

Do not replay or rewrite those entries. QA's current migration list has no `20261201…` versions. A targeted read-only schema query found the existing base `confirm_expense_capture(uuid,uuid,uuid,uuid,text,text,uuid,jsonb)`, but no `expense_vat_lines`, `expense_ai_extraction_usage`, `expense_suppliers`, `expenses.supplier_id`, `confirm_expense_capture_with_supplier(...)`, or `reserve_expense_ai_extraction_usage(...)`. The current `expenses.document_type_check` also lacks the additional document types accepted by the local capture contract. The read-only current function definition has the same signature, auth/financial-role guards, owner/session/document/normalization checks and locked idempotency flow as the local replacement; it does not yet validate/store `vat_lines` or record the new expense audit event. Thus five new local migrations remain unapplied.

## QA migration state (read-only, 2026-12-04)

The current QA migration history contains these five planned migrations under the recorded QA versions:

| QA version | Migration name |
|---|---|
| `20261201161800` | `smart_expense_capture_audit_and_document_types` |
| `20261201161828` | `smart_expense_ai_usage_caps` |
| `20261201161852` | `smart_expense_supplier_master` |
| `20261201162736` | `smart_expense_capture_supplier_confirmation` |
| `20261201162758` | `link_existing_expense_supplier` |

This is a read-only reconciliation of existing history. It does not repair or rewrite migration records. The applied QA versions must not be inferred to be Production history.

## Exact ordered artifacts

Verify each SHA-256 immediately before execution. Apply one artifact at a time, in this order; stop on any preflight, execution, or postcheck failure.

| Order | Local migration | SHA-256 | Scope |
|---|---|---|---|
| 1 | `supabase/migrations/20261201112459_smart_expense_capture_audit_and_document_types.sql` | `EC0B78BC966F972C8E96E8077B5A5569E946E046758183642BD1AD465D9FEE03` | Extends the document-type check; adds RLS-protected `expense_vat_lines`; replaces the existing confirmation RPC body with the same signature so it validates/persists VAT lines and audits their values. |
| 2 | `supabase/migrations/20261201113521_smart_expense_ai_usage_caps.sql` | `3EBE27BA8642F5F55860897AF959FD9C8680312D9AF94CAAE9E2779837073B3D` | Adds the service-role-only extraction-usage ledger and daily reservation RPC (5 per user, 30 per project, UTC day). |
| 3 | `supabase/migrations/20261201114518_smart_expense_supplier_master.sql` | `5ADC855E1E6C0D3ABD95B169F292B8459916370F45CE48278DF0C7650DE86F83` | Adds supplier master, RLS/grants and audit trigger; adds nullable `expenses.supplier_id`, restrictive FK, index, and the `expense_supplier` audit entity type. It contains no historical expense backfill. |
| 4 | `supabase/migrations/20261201115106_smart_expense_capture_supplier_confirmation.sql` | `07CD0AEEC715BEF85D398A9DF5312B9EA9DCF40C1CE1B2F800E9A06FF3D87B47` | Adds the authenticated financial-role wrapper that creates or links a supplier in the capture transaction and records the link audit event. |
| 5 | `supabase/migrations/20261201122316_link_existing_expense_supplier.sql` | `BC0A537C83E579A4DB5F8A61AC18121C5670162CFFD281E545EEF287CEFDBEB7` | Adds the authenticated financial-role historical-link RPC with row locks, conflict guards, idempotent same-link response, and field-scoped audit. |

These are not all pure `CREATE` migrations: item 1 deliberately replaces the body of an existing same-signature RPC and widens a check constraint; item 3 adds a constraint value. The read-only comparison verified that item 1 preserves the currently installed RPC's signature, authentication, financial-role check, idempotency, and session/document/normalization ownership contract, while adding VAT-line validation/storage and the expense audit event. Re-capture the exact QA function definition and the `expenses.document_type_check` in the change record immediately before applying item 1; do not proceed if either has changed since this reconciliation.

## Historical execution procedure (QA only)

1. Reconfirm target ref `kpvvydthlxupjjqqdpxy`, active/healthy status, current migration history, and the five absent objects listed above. Confirm the five versions are still absent. Do not use `supabase db push`, generic migration repair, `schema_migrations` edits, branch merge, Production, or another project.
2. Read and save the current `pg_get_functiondef` result for the core confirmation RPC, the `expenses.document_type_check` definition, and existing relevant ACL/RLS state as a QA-only pre-change record. Record all five artifact hashes above.
3. Use the Supabase migration-apply operation once per exact file, with its exact migration name and file contents. Wait for each result. Do not issue the next migration if the current one fails or its recorded version is missing.
4. After each apply, verify exactly one expected version/name is recorded and run the object's postchecks before continuing. Never mark an old N51–N55 migration as applied under a new name to suppress execution.
5. After all five, run the schema, grants, policies, and function checks below. Only then consider an isolated QA Preview. Keep Production untouched.

## Required postchecks

Read-only checks must establish:

- `expense_vat_lines`, `expense_ai_extraction_usage`, and `expense_suppliers` exist with their expected primary and foreign keys; `expenses.supplier_id` is nullable and references `expense_suppliers` with `ON DELETE RESTRICT`.
- `expense_vat_lines` and `expense_ai_extraction_usage` have RLS enabled and forced. VAT-line reads require internal staff; direct browser writes are unavailable. Extraction-usage table access and `reserve_expense_ai_extraction_usage(uuid,uuid)` are limited to `service_role`.
- `expense_suppliers` has RLS enabled and forced: internal staff can read; financial staff can insert/update; anonymous access is revoked. The insert policy requires `created_by = auth.uid()`. There is no unique tax-ID constraint, so duplicate warnings remain advisory.
- `expense_suppliers` insert/update trigger is present and `audit_expense_supplier_change()` records only changed fields. `audit_events` accepts `expense_supplier` while retaining all existing entity types.
- `confirm_expense_capture(...)` retains authenticated execution and its existing identity/role/idempotency guards. `confirm_expense_capture_with_supplier(...)` and `link_expense_to_supplier(...)` execute as authenticated only, reject non-financial roles with SQLSTATE `42501`, and call `record_audit_event` on writes. `reserve_expense_ai_extraction_usage(...)` executes as service-role only.
- `expense-receipts` remains private and the N51 capture object policies still scope access to the owning active internal user/session. None of these five migrations changes Storage policies.
- Existing expenses remain unlinked (`supplier_id IS NULL`) unless a separately approved QA test explicitly links a designated fixture. No migration statement backfills existing expenses.

## Isolated QA behavior checks after migration approval

Use only a designated disposable QA identity and disposable capture/expense. Do not use Production data or a real historical expense.

1. Verify unauthenticated and non-financial authenticated create/link attempts fail; verify internal read access and financial-role create/edit/link access follow the policies.
2. Create one synthetic supplier through authenticated UI/API. Verify its trigger emitted an `expense_supplier` audit event with the exact changed fields.
3. Link one unlinked synthetic expense. Verify only `supplier_id` is listed in its link audit event. Retry the same link and verify `reused: true` and no second link event; try a different supplier and verify a conflict with no data change.
4. Confirm one synthetic capture with a supplier decision. Verify the expense, VAT lines, supplier/link, capture confirmation, and audit events committed together. Retry the identical idempotency key/payload and verify the same expense/supplier IDs with no duplicate financial rows or audit events. Reuse that key with changed payload and verify rejection.
5. Verify the original PDF/image remains in private `expense-receipts`, with capture path and SHA-256 tied to the capture document; verify anonymous and unrelated-user reads are denied.
6. Clean only the designated synthetic fixture using its approved cleanup procedure; verify no fixture expense, supplier, capture, or audit rows remain. Preserve existing QA records.

The initial plan did not itself execute a migration. The current QA migration history above records later approved applications. The synthetic behavior run remains a separate QA certification activity; it does not authorize applying these migrations again.

## Isolated Vercel Preview plan (not deployed)

Read-only Vercel inspection on 2026-12-01 identified project `costa-clean-app-qa-v1`, ID `prj_KcET0Ik0k3YzVxpkeXnVuisza1QY`. Its latest deployment is CLI-created, `READY`, has no target/alias, and is not Production. Preview environment metadata lists `VITE_SUPABASE_URL` and `SUPABASE_URL` pointing to `https://kpvvydthlxupjjqqdpxy.supabase.co`, plus the browser publishable key variable `VITE_SUPABASE_ANON_KEY`; no service-role variable was listed and no Production env entry was exposed. The environment values were not decrypted. The repository has no `.vercel/project.json` link in this worktree.

When publication is separately allowed:

1. Re-read the Vercel project and Preview env metadata immediately before deployment; require the same project ID, QA URL, no service-role key, and Preview-only targets. Stop if any differ.
2. Link this checkout to the exact QA project `costa-clean-app-qa-v1` (ID above) using the existing authenticated Vercel CLI. Do not add/change environment variables, domains, aliases, project settings, or Git connections.
3. Deploy the reviewed branch head as Preview only. Do not pass Production target flags, do not promote, and do not assign an alias. Record the commit SHA, deployment ID and hostname.
4. Verify the deployment belongs to that project, reports Preview (`target: null`), has no alias, and its visible build commit matches the reviewed local SHA. Compare the deployed `VITE_SUPABASE_URL` against the QA URL without printing keys or values to logs.
5. After the five migrations pass and a QA financial-role session is available, run the approved behavior checks above and visible browser review at 390×844, 768×1024, and 1440×900. Do not provision users or create fixture financial rows unless separately authorized.

No Preview deployment, promotion, alias change, or Production operation has been performed by this plan.
