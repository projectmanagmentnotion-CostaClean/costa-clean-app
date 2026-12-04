# QA-only applied migration archive

`20261204110537_qa_adapt_expense_receipt_storage_p0.sql` preserves the exact
statement recorded for migration `20261204110537` (`qa_adapt_expense_receipt_storage_p0`)
in Supabase QA project `kpvvydthlxupjjqqdpxy`.

- SHA-256: `A80CD0AAC92EF1F6F8FB6E04B9E0721804B96B2DFD73E6676F43FBF9F0B97646`
- Size: 9,284 bytes
- Source: read-only recovery from `supabase_migrations.schema_migrations.statements[1]`
- Verification: recovered SQL and archive file have the same SHA-256.

This is an archive of an already-applied, QA-specific adaptation. It is kept
outside `supabase/migrations` so the normal migration runner will not replay
it. Do not apply it again or treat it as a production migration: its preflight
expects the eight existing QA Storage policies. No Production application is
authorized or recorded here.
