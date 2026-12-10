# Supabase DB Push Lock

## Current read-only status — 2026-12-10

`db push` remains **BLOCKED**. The July 22 snapshots below are historical and do not describe the current QA project. A read-only inspection of CostaClean QA (`kpvvydthlxupjjqqdpxy`) found the `supabase_migrations` schema and `schema_migrations` table, with 116 unique registered versions; the latest is `20261209180029` (`crm_intake_permissions_p0`). PR #40's local migration file `20261209100000_public_quote_customer_type_to_crm.sql` is registered remotely as version `20261209155417`; PR #41 is registered as `20261209180029`.

The active checkout contains 30 local migration SQL files. A numeric-prefix-only comparison found 2 exact local-prefix matches and 114 remote versions without an exact local prefix; normalizing names maps 16 current files. A wider read-only scan found a filename source for all 116 QA records across available worktrees and replay bundles. The per-version manifest classifies 115 registered SQL payloads as exact token matches and PR #41 as reviewed exception-message/counter drift; unmatched and other-content-drift counts are zero. See [QA_MIGRATION_HISTORY_READONLY_20261210.md](evidence/QA_MIGRATION_HISTORY_READONLY_20261210.md) and [QA_MIGRATION_SOURCE_MANIFEST_20261210.json](evidence/QA_MIGRATION_SOURCE_MANIFEST_20261210.json) for source paths, SHA-256 fingerprints, and comparison scope. QA migration provenance is reconciled, but the active checkout still lacks a complete ordered chain, and no disposable zero-pending plan exists. `db push` therefore remains locked. No `migration repair`, metadata write, `db push`, or migration execution was performed. Production was not queried as part of this current snapshot.

A current local liveness check confirms all 116 selected source paths in the manifest still exist and each file SHA-256 matches; 85 are in project worktrees and 31 in Codex worktrees. This does not make the sources a single committed, portable chain and does not change the `db push` lock.

Keep the lock and use [QA_MIGRATION_HISTORY_READONLY_20261210.md](evidence/QA_MIGRATION_HISTORY_READONLY_20261210.md) plus [QA_MIGRATION_SOURCE_MANIFEST_20261210.json](evidence/QA_MIGRATION_SOURCE_MANIFEST_20261210.json) as the current QA evidence. Do not edit or rewrite executed migration files to make the counts line up. Provenance is resolved for the observed QA history; an ordered, complete checked-in chain and isolated zero-pending plan are still required before any future `db push`.

## Historical snapshot — 2026-07-22: metadata repair in QA and Production

QA y produccion registran ahora exactamente las tres incrementales canonicas; la baseline QA-only sigue excluida. El lock permanece activo porque esas tres entradas no reconstruyen la historia legacy, los nombres fisicos `20260721` siguen siendo ambiguos, la baseline permanece dentro del directorio y no existe un gate CLI revisado que demuestre cero SQL pendiente. Metadata reconciliada no equivale a `db push` seguro. Evidencia: [PRODUCTION_MIGRATION_METADATA_REPAIR_GATE_20260722.md](PRODUCTION_MIGRATION_METADATA_REPAIR_GATE_20260722.md).

## Historical snapshot — 2026-07-22: QA metadata-only gate

QA oficial ya contiene exactamente las tres incrementales canonicas bajo `supabase_migrations`; la baseline QA-only sigue excluida. Produccion continua sin historial reconciliado y no existe un plan revisado de `db push` con cero SQL para la cadena completa. Por ello este lock sigue activo sin excepciones. Esta actualizacion prevalece sobre las descripciones historicas inferiores. Evidencia: [QA_MIGRATION_METADATA_REPAIR_GATE_20260722.md](QA_MIGRATION_METADATA_REPAIR_GATE_20260722.md).

## Historical state at last July 22 inspection

`db push` está bloqueado. QA y producción no contienen el schema `supabase_migrations` y, por tanto, no registran ninguna de las migraciones que ya están materialmente aplicadas.

Comandos prohibidos hasta un gate separado:

- `npx supabase db push`
- `supabase db push`
- `supabase migration repair`
- INSERT/UPDATE/DELETE manual sobre tablas de historial de migraciones
- cualquier wrapper que marque versiones como aplicadas

## Protección local

Los scripts siguientes fallan siempre de forma intencional:

```text
npm run db:push
npm run supabase:db:push
```

La protección npm no puede interceptar un `npx supabase db push` escrito directamente. Esa operación sigue prohibida por [CODEX_WORKFLOW.md](CODEX_WORKFLOW.md), [APP_QUALITY_GATES.md](APP_QUALITY_GATES.md) y este lock.

## Historical rationale at last July 22 inspection

- Hay cuatro archivos en `supabase/migrations`, pero QA y producción registran cero versiones.
- Dos archivos usan el mismo prefijo/version `20260721`.
- `20260721_qa_baseline_schema.sql` es una baseline exclusiva de QA y no debe ejecutarse en producción.
- Las migraciones ya aplicadas por `psql` podrían reejecutarse; la baseline contiene creación no idempotente de objetos ya existentes.
- Marcar versiones como aplicadas cambia metadata de base de datos y requiere autorización explícita separada.

## Condición para desbloquear

No se elimina este lock hasta que un sprint autorizado:

1. defina versiones únicas y una separación segura entre baseline QA/bootstrap e incrementales productivas;
2. capture backups privados de metadata/schema;
3. pruebe la reconciliación en un entorno desechable;
4. repare el historial de QA y producción con autorización explícita;
5. demuestre que el plan de `db push` resultante contiene cero SQL pendiente inesperado;
6. pase revisión de seguridad y gates completos.

El manifiesto ya propone aliases lógicos únicos, pero no los activa ni resuelve el historial remoto. La estrategia vigente mantiene temporalmente los archivos en su ubicación para no cambiar su identidad antes del proof; la baseline QA-only queda clasificada como `never-push` y fuera de cualquier historial incremental.

El proof desechable de este gate no se ejecutó: las únicas configuraciones locales apuntan a QA oficial y producción, ambos destinos prohibidos. El lock no se relaja hasta disponer de un tercer destino descartable, demostrar bootstrap/repair/plan de cero SQL y recibir autorizaciones separadas para metadata QA y producción.

Informes vigentes:

- [SUPABASE_MIGRATION_HISTORY_RECONCILIATION_20260722.md](SUPABASE_MIGRATION_HISTORY_RECONCILIATION_20260722.md)
- [SUPABASE_MIGRATION_MANIFEST_20260722.md](SUPABASE_MIGRATION_MANIFEST_20260722.md)
- [SUPABASE_MIGRATION_REPAIR_PLAN_20260722.md](SUPABASE_MIGRATION_REPAIR_PLAN_20260722.md)
- [SUPABASE_DISPOSABLE_REPAIR_PROOF_20260722.md](SUPABASE_DISPOSABLE_REPAIR_PROOF_20260722.md)
