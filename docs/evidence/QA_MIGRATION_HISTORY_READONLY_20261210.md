# Supabase QA migration history — read-only comparison

**Observed:** 2026-12-10
**Target:** CostaClean QA, `kpvvydthlxupjjqqdpxy`
**Access:** read-only Supabase inspection; no SQL writes, `db push`, or migration repair
**Production:** not queried or changed

## Observed database state

- `supabase_migrations.schema_migrations` exists.
- 116 migration versions were returned; all versions were unique.
- Latest version: `20261209180029`, named `crm_intake_permissions_p0`.
- PR #40 SQL filename `20261209100000_public_quote_customer_type_to_crm.sql` maps to remote version `20261209155417`; the remote name retains the local timestamp/name in its suffix.
- PR #41 SQL filename `20261209180029_crm_intake_permissions_p0.sql` maps to version `20261209180029`.

## Checkout comparison

The inspected checkout has 30 migration SQL files. Comparing only the leading numeric filename version against remote version strings yields:

| Comparison | Count |
|---|---:|
| Exact local filename-prefix matches | 2 |
| Local prefixes with no exact remote version | 28 |
| Remote versions with no exact local file prefix | 114 |

A read-only comparison of QA's registered `statements` arrays and local files adds these findings:

- 15 of the 30 migration files have an exact normalized basename in the QA list. A repository-wide search across 127 SQL files finds 16 exact names; this also includes non-migration evidence files and is not a migration mapping.
- Three local migration files have exact raw MD5 matches to the registered statement text.
- PR #40: registered version `20261209155417` stores name `20261209100000_public_quote_customer_type_to_crm`; remote `statements` has one entry and 4,273 characters. A token comparison that preserves string literals, identifiers, numbers and operators matches the local file exactly after discarding comments/whitespace. The local SHA-256 remains `40D07E8B71E06F87C411FE84BB90A80964624273F81F339D0BA0BB301980B00C`.
- PR #41: registered version `20261209180029` stores name `crm_intake_permissions_p0`; remote `statements` has one entry, 5,111 characters, MD5 `1cb681757ae875484f62ca09698b1076`. The local SQL has the same 735-token sequence when the local counter `v_policy_count` is renamed to remote `v_count`; a literal-preserving comparison found exactly nine differences, all `RAISE EXCEPTION` message strings. Policy names, predicates, grants, relation names, control flow, and all other SQL string literals match. This resolves the PR #41 source discrepancy as wording/variable-name drift; it does not authorize replacing or rerunning the registered migration. The reviewed local file SHA-256 remains `F40D2E7E236DF02AFF9251E6C91DFA9E94DA07F7AF3E9AE8E20A3C544CB9329D`.
- A read-only scan of every Git ref available in this checkout found 104 distinct historical migration basenames. After stripping only leading numeric timestamp prefixes, 69 QA migration names map to a historical filename and 47 do not. Exact content identity is still unproven for most mapped names; three raw MD5 matches were previously confirmed in the current checkout. The missing 47 sources include QA fixture/marker migrations as well as schema work; their SQL has not been classified.

This is an inventory, not a pending-migration calculation. It does not resolve aliases, renamed files, versions applied from another checkout, or SQL held in historical bundles. PR #40 and #41 are now content-correlated with their registered sources, but the remaining 47 unmapped names and unverified content identity mean the complete history is still unreconciled. No safe conclusion can be drawn that `db push` has zero pending changes. Do not repair metadata or rewrite historical migration files from these counts.

## Disposition

Migration history is **BLOCKED / UNRESOLVED** for `db push`. The immediate PR #40/#41 discrepancy is resolved by comparing the read-only registered statement text; the full history is not. Keep the repository lock in force. A separate reconciliation must establish provenance and exact contents for the 47 unmapped versions, distinguish intentional non-migration SQL from migrations, then produce and review a disposable-environment plan with no unexpected SQL. Any QA metadata repair or migration execution requires a separate exact authorization. Production requires its own separate evidence and authorization and is outside this review.
