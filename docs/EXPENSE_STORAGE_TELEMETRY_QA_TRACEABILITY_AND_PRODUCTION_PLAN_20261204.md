# Expense Storage and Telemetry — QA Traceability and Production Plan

Status: QA findings recorded; Production plan prepared, not authorized or executed.
Scope: CostaClean QA `kpvvydthlxupjjqqdpxy` and PR #38 only. Production was not accessed or changed for this record.

## QA migration history and source artifacts

The confirmed QA migration history contains:

| Version | Name | Local artifact / identity |
| --- | --- | --- |
| `20261204110537` | `qa_adapt_expense_receipt_storage_p0` | The applied QA adaptation source was not found in the PR checkout. The prior execution record identifies SHA-256 `A80CD0AAC92EF1F6F8FB6E04B9E0721804B96B2DFD73E6676F43FBF9F0B97646`, but the exact bytes are unavailable for independent hashing. |
| `20261204110623` | `expense_ai_usage_token_telemetry` | Canonical local file [`20261204150100_expense_ai_usage_token_telemetry.sql`](../supabase/migrations/20261204150100_expense_ai_usage_token_telemetry.sql), SHA-256 `BE61B3A9DE78848B996B4636F8098D167534735EC60F84F8F017C35DD9AFC496`. |

The repository also contains [`20261204150000_expense_capture_storage_guard.sql`](../supabase/migrations/20261204150000_expense_capture_storage_guard.sql), SHA-256 `96A2F86370695CE82736717DCC300AE09B84BB3320F758A49851281FA01F2761`. This is a related canonical artifact, not proof of byte identity with the applied QA adaptation. Do not assign its filename or hash to QA version `20261204110537`.

The original adaptation SQL must be recovered from its authoring/approval artifact or a trusted immutable execution record before the QA history can be documented byte-for-byte. Do not reconstruct it from catalog state, replace the migration record, or edit remote migration history to make filenames match.

The canonical local artifacts' SHA-256 values were independently recomputed in this checkout and match the values above. The executed adaptation remains recorded only by its prior reported hash until its exact source bytes are recovered; this document does not claim that hash is independently reproducible.

## QA cancellation finding

An authenticated owner flow created two synthetic capture sessions while substituting a synthetic document. One earlier session became `CANCELLED` while its Storage object remained. The active Preview code calls `cancel_expense_capture_session` before Storage `remove`; the database cancellation changes session status before returning its paths. The current QA Storage guard then prevents the required post-cancellation read/removal path. This leaves an orphan.

The local correction prepared for PR #38 in commit `1ea5a1152ffd4159184709c302d37520054a3676` selects only the authenticated user's RLS-visible `storage_path` values, validates the canonical `captures/<session UUID>/<sha256>` path, removes those objects, and only then calls the cancellation RPC. A Storage error leaves the session active. If the RPC fails after removal, retrying removal of the absent path can proceed to cancellation. This does not widen RLS or add privileged client access. It has not yet been deployed to QA or exercised against the live Storage policy.

## Financial-role enforcement risk

The operator login displayed the expense edit action and opened the full editor; no submit was made. Live QA catalog inspection then showed the current `Internal staff update` policy uses `expense_staff_access(true)`, which requires exactly one active membership and `internal_staff_role_can_write_financially(role)`. The current `Internal staff read` policy uses `app_private.is_active_internal_staff(auth.uid())`, which does not filter by role. Grants provide `authenticated` SELECT/INSERT/UPDATE; row authorization is determined by RLS. This supersedes the older source-only assumption from the checked-in 2026-07 boundary migration, but does not prove browser behavior for each temporary user.

Source review found that `src/features/expenses/expenseApi.ts` implements `updateExpense()` as a direct `expenses.update(...)` call. Before the local follow-up fix, it then recorded an audit event without selecting an affected row. A zero-row RLS-filtered update could therefore be reported as success and create a misleading audit event. The local follow-up change requires a returned expense ID before recording audit; it does not change RLS or server authorization.

The current policy definition supports the expected operator write denial, but the live role behavior remains untested. Before marking operator financial-write denial PASS, run one authorized operator update against a disposable synthetic expense and verify rejection plus unchanged row/audit state. Do not use any existing QA business expense. If the live path accepts the update, stop and prepare a separately authorized QA security correction; do not broaden or alter Production access.

## Telemetry contract from code

The PR's `expense-document-openai-extraction` handler writes model, request start/completion times, token counts, estimated USD cost and pricing-rate version to `expense_ai_extraction_usage` after the provider response. It leaves `billed_cost_usd` null. The write uses the trusted Edge `adminClient`; failure is logged with a bounded event and does not expose telemetry values. The telemetry migration adds nonnegative checks for token/cost fields and limits table grants to `service_role` (including column-scoped updates).

No additional paid request was made for this certification. Therefore a new end-to-end row containing live token/cost values has not been verified. Historical billed cost remains unavailable; estimated and billed cost are separate fields.

### Live QA metadata check (read-only, 2026-12-04)

- `expense_ai_extraction_usage` exists with the expected model, request timestamps, input/cached-input/output/reasoning/total token counts, estimated and billed USD costs, and pricing-rate version columns.
- The table has primary/unique/foreign-key constraints and nonnegative checks for token counts and costs. RLS is enabled and forced; no row policies are installed. Table grants are present for `service_role` and the table owner `postgres`; no `anon` or `authenticated` table grants were returned.
- `expense-document-openai-extraction` is active at Edge version 18 with `verify_jwt=true`. Its deployed bundle metadata hash is `9bf35f44c07efd9604099dce632f544c544ac41b72f5f907d78afe78a7be8ea2`. Read-only source inspection confirms the handler writes telemetry through its server-side admin client, leaves `billed_cost_usd` null, and emits a bounded warning if the update fails.
- These metadata/source checks do not prove a new successful provider response populated token values. No additional provider request was made and no quota was changed.

## Production sequence — plan only

Production has a distinct Storage configuration and does not yet have the complete N51–N55 capture/extraction schema. The QA adaptation must not be copied blindly. `db push`, migration-history repair, Production SQL, and Edge deployment are outside this plan.

Before a future separately authorized Production change:

1. Perform a read-only identity check against the exact Production project and capture a fresh private schema/policy/grant/Storage prestate. Confirm the current bucket privacy, the installed P0 helper and all restrictive Storage guards. Stop if target or prestate differs from the reviewed plan.
2. Reconcile the complete required foundation against Production catalogs. The PR contains these relevant migration artifacts: N51 capture; N52 extraction foundation and runtime/ownership/idempotency revisions; N53 normalization; N55 confirmation, concurrency and OpenAI provider contract; and the AI usage-cap ledger migration `20261201113521_smart_expense_ai_usage_caps.sql`. The current repository inventory has no migration explicitly named N54, so establish the canonical N54 dependency (or prove it is not required) before any apply. Do not infer this from QA.
3. Prepare and independently review exact, additive Production artifacts in dependency order. Apply missing capture/extraction foundation revisions individually; verify each postcondition before proceeding. Do not replay versions already present and do not write migration-history metadata to suppress work.
4. Prepare a Production-specific Storage change against its actual P0 policy setup. Preserve the existing four restrictive checks and receipt access contract; add only ownership-checked capture-path behavior once N51 tables and functions are present. Pin the exact SQL and hash, preconditions, postconditions and rollback before requesting execution approval.
5. Apply telemetry only after the usage ledger exists. Verify columns, nonnegative constraints, RLS/FORCE RLS, function/table grants and service-role-only update path. Keep historical billed cost null/unknown.
6. Deploy the reviewed Edge handler only after the schema contract passes. Keep JWT verification enabled, confirm runtime secrets/config without reading or printing secret values, and verify Edge version/health.
7. Require a separate exact Production authorization for each database or Edge mutation. Use one operation at a time with an immediate postcheck. Stop on any drift. No general `db push`, branch promotion, or frontend release is implied by this plan.

## Evidence limits

- The QA SQL adaptation's exact bytes and reproducible hash remain a blocker.
- QA browser evidence is partial: authenticated owner upload/read succeeded; the cancellation orphan was reproduced; operator edit UI was visible but no write was attempted. Live policy metadata supports finance-only writes and active-staff reads, but the live operator database denial, full role matrix, same-path upsert, synthetic receipt replacement, foreign-owner denial and no-membership/anonymous Storage denial are not certified.
- QA's current active memberships include owner, admin, finance and operator roles; this catalog count is not evidence that each role's Storage operations were exercised.
- The local cancellation fix and zero-row expense-update/audit guard passed focused tests, lint and build, but the current QA Preview still runs the earlier build. A QA-only Preview deploy and live retest are required before the new cancellation sequence can be certified.
- Production migration ordering remains conditional on an exact read-only Production dependency/prestate review; this document is not an application authorization.
