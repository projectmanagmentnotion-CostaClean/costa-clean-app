# Retrospectiva — retención de auditoría CRM

## Fase

Preparación local de una solución para los dos intakes sintéticos QA cuya
limpieza física fue rechazada por proteger ocho eventos de auditoría
append-only.

## Problema y evidencia

Las filas de intake y sus referencias forman una cadena protegida por claves
foráneas `RESTRICT`; los eventos de `public_quote_intake_audit` tienen una
protección append-only. El borrado en cascada o la eliminación de los eventos
rompería la integridad y la trazabilidad. PR #41 documenta que la transacción
de limpieza fue rechazada antes de ejecutarse. Los registros sintéticos siguen
en QA; no se modificaron QA ni Production durante este trabajo.

## Solución preparada

Se preparó, fuera de `supabase/migrations`, un candidato SQL para archivar
únicamente las dos cadenas QA identificadas, tras comprobar rol y membresía,
IDs y metadatos exactos, estados y relaciones esperados, ausencia de
dependencias comerciales, y conteo de cuatro eventos por cadena. La operación
conserva intakes, solicitudes, semillas y los ocho eventos; registra la
transición mediante la API de auditoría CRM existente. Un trigger acotado a
leads archivados de `qa` / `cp42b-v2` serializa y rechaza nuevos presupuestos
para esas cadenas. No altera políticas RLS, grants, FK ni triggers
append-only.

## Verificación local

- PostgreSQL desechable local, sin red: el test del candidato pasó con
  `CRM_RETENTION_LOCAL_OK=1`.
- Matriz negativa para anónimo, no miembro, rol `readonly`, ID incorrecto,
  metadatos incompatibles y dependencias quote/client: PASS.
- Atomicidad ante error inyectado, repetición idempotente, digest idéntico de
  los ocho eventos, trigger append-only activo, bloqueo de UPDATE y FK RESTRICT:
  PASS.
- RPCs existentes de guardado de presupuesto y carrera presupuesto/archivo:
  PASS; la inserción concurrente espera el lock y se rechaza tras el archivo.
- `npm run lint`, `npm run build` y `git diff --check`: PASS.
- Primera `npm test` en el worktree sin preparar: 976 aprobadas, 4 omitidas y
  3 fallidas por falta del CLI local y por la ruta temporal con metacaracteres
  del sandbox de Codex en pruebas del launcher Windows.
- Reejecución controlada: 181 archivos, 979 aprobadas, 4 omitidas, 0 fallidas.
  Se usaron copias temporales en `node_modules` del CLI local 2.109.1, perfil
  aislado y `TEMP` bajo el worktree; se retiraron las variables de acceso y
  URLs de Supabase. Las llamadas del CLI fueron solo `--version`. Se retiraron
  las copias temporales tras terminar. Los dos archivos afectados también
  pasaron individualmente: 25 aprobadas, 1 omitida.
- Sin escrituras remotas; el contenedor desechable fue detenido y eliminado.

## Estado y límites

El candidato y la prueba están guardados en la rama local
`codex/crm-intake-audit-retention`, HEAD `91f3f38`. Su SQL SHA-256 es
`595774BCA0826EA1D533662887DD541F3D598EC6D90F6C157E33BD57A7551FC6`. La rama
tiene cuatro commits locales aún no publicados. PR #40 sigue abierta en draft
y PR #41 sigue abierta en draft, con bases/head distintos de esta rama. Vercel
reporta éxito para el head remoto de PR #41; no se encontró ejecución de
GitHub Actions para ese SHA. No es evidencia de la nueva solución local.

**NO-GO** para merge, migración QA o Production. Antes hacen falta reconciliar
el bloqueo de historial de migraciones, revisión de seguridad independiente,
integración explícita de esta solución en la línea de PR #40/#41, aprobación
puntual para la acción QA y checks requeridos sobre el head combinado. No se
realizó push, merge, despliegue, activación de intake ni cambio en Production.

## Aprendizaje transferible

No se propone una regla nueva al framework maestro. La evidencia corresponde
a una sola incidencia de QA. La opción de retener y archivar registros, en vez
de borrar auditoría protegida, se documenta como decisión específica de este
proyecto y requiere revisión antes de generalizarse.
