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

This is a coarse inventory, not a pending-migration calculation. It does not resolve aliases, renamed files, versions applied from another checkout, or SQL held in historical bundles. Therefore no safe conclusion can be drawn that `db push` has zero pending changes. Do not repair metadata or rewrite historical migration files from these counts.

## Disposition

Migration history is **BLOCKED / UNRESOLVED** for `db push`. Keep the repository lock in force. A separate reconciliation must establish the provenance and exact contents for every applied version, distinguish intentional non-migration SQL from migrations, then produce and review a disposable-environment plan with no unexpected SQL. Any QA metadata repair or migration execution requires a separate exact authorization. Production requires its own separate evidence and authorization and is outside this review.
