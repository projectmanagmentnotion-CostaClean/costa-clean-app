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
- PR #40: registered version `20261209155417` stores name `20261209100000_public_quote_customer_type_to_crm`; its statement matches the local file after normalizing comments and whitespace. The raw lengths differ by two characters, so byte identity is not claimed.
- PR #41: registered version `20261209180029` has the same named migration, but the stored statement and current local file do not match after normalization (5,111 versus 5,535 characters). The local artifact must not replace or re-run the already registered version. The exact executed source/semantic differences need provenance review.
- The other 100 remote migration names have no exact basename among the repository's 127 SQL files. The remote digest inventory alone does not identify their source file or prove semantic equivalence.

This is an inventory, not a pending-migration calculation. It does not resolve aliases, renamed files, versions applied from another checkout, or SQL held in historical bundles. Even though PR #40 is content-correlated and PR #41's version/name is identified, the different PR #41 SQL and 100 remote names without repository basenames leave the complete history unreconciled. No safe conclusion can be drawn that `db push` has zero pending changes. Do not repair metadata or rewrite historical migration files from these counts.

## Disposition

Migration history is **BLOCKED / UNRESOLVED** for `db push`. Keep the repository lock in force. A separate reconciliation must establish the provenance and exact contents for every applied version, distinguish intentional non-migration SQL from migrations, then produce and review a disposable-environment plan with no unexpected SQL. Any QA metadata repair or migration execution requires a separate exact authorization. Production requires its own separate evidence and authorization and is outside this review.
