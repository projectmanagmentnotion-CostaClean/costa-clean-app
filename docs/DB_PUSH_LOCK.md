# Supabase DB Push Lock

## Estado vigente — 2026-12-22

`db push` y cualquier migración remota siguen bloqueados. Los metadatos de historial fueron reparados anteriormente en QA y Production: ambos registran las tres versiones incrementales canónicas `20260707120336`, `20260721183811` y `20260722114751`; la baseline QA-only `20260721134926` no se registró. Esas operaciones fueron metadata-only: no ejecutaron cuerpos de migración ni cambiaron schema/datos de negocio. Véanse [QA_MIGRATION_METADATA_REPAIR_GATE_20260722.md](QA_MIGRATION_METADATA_REPAIR_GATE_20260722.md) y [PRODUCTION_MIGRATION_METADATA_REPAIR_GATE_20260722.md](PRODUCTION_MIGRATION_METADATA_REPAIR_GATE_20260722.md).

Existe evidencia de restauración completa local de la copia previa a P0 de Production en una imagen oficial Supabase PostgreSQL 17.6.1.143. El dump de origen es `production-2026-11-27.dump`, tamaño 972,908 bytes, SHA-256 `16D7F93DF1E48C5C4E4F3651B7615613F99582805BBC34D4B1F513B849F0D04D`; el restore con `pg_restore --exit-on-error` terminó sin errores SQL. El expediente externo `C:\Users\USUARIO\AppData\Local\CostaClean-Recovery\wfxnwfcdjainpojhbdri\2026-11-27\evidence\RECOVERY_EVIDENCE.md` registra comparación de inventario, filas, digests y catálogo. Este restore acredita recuperación de la copia anterior a P0 en el contenedor indicado; no acredita el historial remoto actual, un plan CLI sin SQL pendiente, ni la recuperabilidad de los cambios posteriores.

Una validación adicional de migración/upgrade se completó el 2026-12-22 sobre un clon desechable del dump completo, en la imagen oficial Supabase PostgreSQL 17.6.1.143. Desde una base `template0` limpia se restauró el dump pre-P0 y se aplicaron #40, #41, el guard de coincidencia telefónica y la migración transaccional final, incluidos su postcheck ACL ampliado. #41 pasó con `search_path=public,extensions`; con el search path por defecto su comparación textual de policy falló porque PostgreSQL renderizó `uid()` en lugar de `auth.uid()`, aunque el predicado inspeccionado era semánticamente el esperado.

En ese clon se ejecutó un proof transaccional sintético de esquema completo: creación/clasificación de lead nuevo, draft y evento `accepted`; replay idempotente con un único intake/draft y evento `replayed`; lectura de auditoría denegada a `authenticated` inactivo; coincidencia por teléfono conservando nombre, correo y tipo del lead existente; conflicto de teléfono/correo rechazado sin escritura parcial; y actualización de auditoría denegada por el trigger append-only. El proof terminó con `ROLLBACK`; una consulta de conteos confirmó cero filas sintéticas residuales. El contenedor se retiró. Esto valida el upgrade/migraciones y esos casos sobre el snapshot restaurado, no el historial remoto, la ruta Vercel, una sesión de personal activo, concurrencia real ni un plan CLI sin SQL pendiente. No se hicieron escrituras remotas.

El lock se mantiene porque:

- la historia remota legacy no está reconciliada contra una lista completa de migraciones materialmente aplicadas;
- dos archivos históricos comparten el prefijo `20260721` y la baseline QA-only sigue en `supabase/migrations`;
- no existe una ejecución revisada de `supabase migration list`/plan CLI que certifique cero SQL inesperado después de la reconciliación;
- las migraciones candidatas `20261222100000` y `20261222110000` no forman parte de un plan de `db push`; la aplicación QA de la versión `20261222100000` se realizó únicamente bajo excepción puntual, y la aplicación QA de `20261222110000` quedó pendiente tras una reversión transaccional;
- una restauración de backup no sustituye una prueba de upgrade desde el estado remoto actual ni una prueba de rollback de esas candidatas.

## Excepción puntual de QA — 2026-12-23

La excepción autorizada cubrió la aplicación individual de estos artefactos en CostaClean QA `kpvvydthlxupjjqqdpxy`; no levanta el lock ni autoriza `db push`, `migration repair`, escritura del historial, otras migraciones ni Production.

- `20261222100000_preserve_existing_lead_customer_type_on_intake_match.sql`, SHA-256 `BECAE32DEF509495FF53B4C16B8448438A8ADEEE40A774EF6BA82BF8D4B567A1`: aplicada individualmente y verificada en QA.
- `20261222110000_public_quote_request_transactional_audit.sql`, SHA-256 inicialmente autorizado `1E03F6FA01C5DDF83DBCC6988753A9DD93C694340A10F8992243947EB20690BB`: su transacción falló al reclamar el nombre de índice histórico `public_quote_intake_audit_submission_idx` y revirtió sin registrar la versión ni crear la tabla/RPC candidatas. El índice histórico no se modificó.
- Variante corregida de esa migración, SHA-256 `B6365B0E5386629821AD9BEF2CAF9F36B0DF62C61480F9146DE4526192685344`: autorizada posteriormente de forma expresa y aplicada individualmente en QA como versión `20261222110000`. El cambio de nombre del índice evita la colisión y el postcheck valida que el índice nuevo sea válido y pertenezca a la nueva tabla.
- El preflight CLI aislado confirmó una sola migración local pendiente y cero versiones remotas sin marcador local. `supabase migration up --linked --yes` aplicó solo la versión aprobada. Postchecks confirmaron ambas versiones, tabla/RPC, grants, RLS forzado, trigger append-only, política interna e índices; el índice histórico permanece intacto.

La excepción puntual quedó consumida. `DB_PUSH_LOCK` continúa activo: no autoriza `db push`, `migration repair`, escritura manual de historial, migraciones adicionales ni Production.

## Operaciones prohibidas mientras el lock esté activo

- `npx supabase db push` o `supabase db push`;
- `supabase migration repair`;
- INSERT/UPDATE/DELETE manual en historial de migraciones;
- cualquier wrapper que registre versiones como aplicadas;
- ejecución remota de migraciones, incluso si se denomina “solo QA”, sin autorización puntual.

Los scripts `npm run db:push` y `npm run supabase:db:push` fallan intencionadamente. No interceptan un CLI invocado directamente.

## Condiciones para levantar el lock

1. Resolver las identidades/versiones duplicadas y separar la baseline QA-only de incrementales productivas sin reescribir silenciosamente el historial.
2. Completar inventario y respaldo privados del historial/schema en cada destino que se vaya a modificar.
3. Obtener una revisión independiente del plan de reconciliación y demostrar en un entorno desechable el bootstrap, upgrade desde una copia representativa y recuperación.
4. Obtener autorizaciones exactas e independientes para cualquier escritura de metadata o schema en QA y Production.
5. Ejecutar una consulta/plan CLI revisado que muestre cero SQL pendiente inesperado, incluyendo el estado de cada migración candidata.
6. Verificar los postchecks, permisos, RLS, auditoría e idempotencia de la candidata final y contar con aprobación independiente de seguridad/recuperación.

Informes de historial y reparación:

- [SUPABASE_MIGRATION_HISTORY_RECONCILIATION_20260722.md](SUPABASE_MIGRATION_HISTORY_RECONCILIATION_20260722.md)
- [SUPABASE_MIGRATION_MANIFEST_20260722.md](SUPABASE_MIGRATION_MANIFEST_20260722.md)
- [SUPABASE_MIGRATION_REPAIR_PLAN_20260722.md](SUPABASE_MIGRATION_REPAIR_PLAN_20260722.md)
- [SUPABASE_DISPOSABLE_REPAIR_PROOF_20260722.md](SUPABASE_DISPOSABLE_REPAIR_PROOF_20260722.md)
