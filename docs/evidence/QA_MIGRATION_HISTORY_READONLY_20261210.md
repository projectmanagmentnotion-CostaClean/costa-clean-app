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

- 16 of the 30 current migration files have an exact normalized basename in the QA list; 14 current filenames have no exact normalized-name match. A previous repository-wide search across 127 SQL files found 16 names including non-migration evidence files; those are not migration mappings.
- Three local migration files have exact raw MD5 matches to the registered statement text.
- PR #40: registered version `20261209155417` stores name `20261209100000_public_quote_customer_type_to_crm`; remote `statements` has one entry and 4,273 characters. A token comparison that preserves string literals, identifiers, numbers and operators matches the local file exactly after discarding comments/whitespace. The local SHA-256 remains `40D07E8B71E06F87C411FE84BB90A80964624273F81F339D0BA0BB301980B00C`.
- PR #41: registered version `20261209180029` stores name `crm_intake_permissions_p0`; remote `statements` has one entry, 5,111 characters, MD5 `1cb681757ae875484f62ca09698b1076`. Re-lexing its two dollar-quoted preflight/postcheck bodies finds nine distinct `RAISE EXCEPTION` message literal differences and one counter rename (`v_policy_count` to `v_count`, three occurrences). Their body token counts are equal (130 and 365 respectively); policy names, predicates, grants, relations, and control flow match. This is wording/local-variable drift, not a policy or permission difference; do not rewrite or rerun the executed migration. Source SHA-256: `F40D2E7E236DF02AFF9251E6C91DFA9E94DA07F7AF3E9AE8E20A3C544CB9329D`.
- A scan of every Git ref available in this checkout found 104 distinct historical migration basenames; 69 remote names map to one of those Git-history basenames and 47 do not. That count is not a source-availability count: a wider read-only scan of the present `.worktrees` and `.codex/worktrees` found normalized filename sources for all 116 remote names. Across those sources, the first lexical comparison matched 112 registered SQL payloads exactly. The four remaining cases are now classified:
  - PR #41 (`20261209180029`): the registered payload and local file have the same control flow, predicates, relations, grants, and policy definitions. Differences are one local counter name (`v_policy_count` versus `v_count`) and nine exception-message strings. This is wording/identifier drift, not a policy or permission difference; do not rewrite or rerun the executed migration.
  - `20261120120000` (`role_scoped_expense_receipt_access`): the private replay-bundle source is token-identical to the registered payload after normalizing statement-boundary semicolons. The alternate `v1-validation-c870a` copy is not the matching source and must not be used as provenance.
  - `20260924084714` (`20260924100000_n4_lock_recurring_table_acl`): the double-timestamp replay-bundle filename matches the registered payload exactly after comment/whitespace and statement-boundary normalization (39 tokens).
  - `20260924091226` (`20260924101500_n4_restore_canonical_after_rc3_contamination_qa`): the double-timestamp replay-bundle filename matches exactly under the same normalization (858 tokens).

This establishes read-only filename and SQL-content provenance for the 116 registered QA records using files available across local worktrees; it does not mean those files are all present in the active checkout or in one reviewed migration chain. The active checkout still has only 30 migration files. No single local chain, ordered dependency manifest, or disposable zero-pending `db push` plan has been established. The currently registered QA content was compared, but no claim is made that every historical source is committed in the current PR branch or comes from an immutable historical bundle. No migration file was changed.

This is a provenance reconciliation, not a pending-migration calculation. It resolves the remaining filename/content source gaps in this QA snapshot without rewriting any applied migration, but the evidence spans sibling worktrees and replay bundles rather than a complete checked-in chain in the active worktree. No safe conclusion can be drawn that `db push` has zero pending changes. Do not repair metadata or rewrite historical migration files from these counts.

## Disposition

Migration history is **RESOLVED for QA provenance; `db push` remains BLOCKED**. All 116 registered records have a source filename in currently available worktrees and a content comparison classification; the known PR #41 string/variable drift is documented and the four previously outstanding records are accounted for. The active checkout still lacks a complete migration chain and there is no disposable zero-pending plan, so do not run `db push`, `migration repair`, metadata writes, or historical migrations. Any QA migration/application requires a separate exact authorization. Production was not queried and remains outside this review.

## Follow-up verification — 2026-12-10

- Read-only target was explicitly Supabase QA `kpvvydthlxupjjqqdpxy`; no write query was run.
- Re-read the registered statement arrays for the two N4 records and the role-scoped expense receipt record, then compared them to their exact replay-bundle/worktree SQL sources. Using the manifest tokenizer (dollar-quoted bodies preserved as tokens), the exact sequence counts are 39/39, 858/858, and 720/720 tokens respectively. For the receipt migration, the private replay-bundle file matches; the alternate copy is longer and does not.
- A reproducible per-version source/hash comparison is now recorded in [QA_MIGRATION_SOURCE_MANIFEST_20261210.json](QA_MIGRATION_SOURCE_MANIFEST_20261210.json). It scans 3,505 SQL files across available worktrees, finds source filenames for all 116 remote versions, and classifies 115 as exact token matches plus the reviewed PR #41 message/counter drift; unmatched and other drift count are zero. The token comparison preserves quoted strings/identifiers and treats dollar-quoted bodies as tokens; the PR #41 body blocks were also re-lexed internally to confirm only nine exception-message literals and one variable rename (three occurrences) differ.
- The QA registry remains at 116 unique versions, latest `20261209180029`; this check does not alter it.
- A current local liveness/integrity check found all 116 manifest-selected source paths still present and all 116 file SHA-256 values equal to the manifest. Of these selected paths, 85 are under project `.worktrees` and 31 under `.codex/worktrees`; the active checkout still contains 30 migration files. This confirms current local source availability only; it does not make the scattered sources a portable checked-in chain.
- Production was not queried. No Supabase write, migration, repair, push, deployment, merge, or data change occurred.
