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

- PostgreSQL local Supabase 17.6.1.143 en contenedor desechable `--network=none`,
  sin puerto publicado ni volumen persistente: el harness `/retention.test.sql`
  terminó correctamente con `CRM_RETENTION_LOCAL_OK=1` y `ROLLBACK`.
- Cargó baseline, fuentes CP42B, PR #40 y #41, helpers de autorización ya
  versionados y candidato. Detectó dos ausencias del baseline parcial (`portal_private`
  y `public.update_lead(jsonb)`); se repusieron dentro del contenedor desde sus
  definiciones existentes y se repitió el harness.
- Los dos fixtures con IDs internos/públicos distintos archivaron; se rechazó
  presupuesto y conversión a cliente para leads archivados; la repetición devolvió
  `already_archived`; los ocho eventos originales (4 por fixture) permanecieron
  intactos. La transacción del harness revirtió los fixtures de prueba.
- Lectura de catálogo de QA confirma que allí existen los helpers `portal_private`
  y `app_private`, `public.update_lead(jsonb)`, `public.require_authenticated_write()`
  y `public.record_audit_event(...)`. QA está en Postgres 17.6.1.147; la diferencia
  con el contenedor local es solo el parche de versión. No hubo escrituras remotas.
- `npm run lint`, `npm run build` y `git diff --check`: PASS. La construcción
  terminó correctamente tras la documentación. La matriz SQL es local, no runtime QA.
- El contenedor local se elimina al terminar esta revisión; sin cambios a QA o
  Production.

## Estado y límites

El candidato y la evidencia están en la rama local
`codex/crm-intake-audit-retention`, HEAD `1fd7724825511672011ea7516eff582107305259`
(10 commits delante del upstream antes de registrar esta actualización). Su SQL
SHA-256 es `6DDA40732F57233A189CE4A59900EFBDB7EE40E40F66F4C99EADA34933007C9C`.
PR #40 y #41 siguen abiertas en draft: #40 (`c76c960`) apunta a `main`; #41
(`275d911`) apunta a la rama candidata de #40. La solución de retención sigue
local y no integrada. El push de documentación anterior activó un Preview Vercel;
por tanto no se empujará esta rama sin autorización específica para ese efecto.

**NO-GO** para merge, migración QA o Production. La revisión técnica local no
sustituye la firma de un revisor independiente. También siguen pendientes la
reconciliación segura del historial de migraciones, integración explícita de
retención después de PR #40/#41, autorización exacta de la escritura QA y los
checks del head combinado. No se realizó push, merge, despliegue, activación de
intake ni cambio en Production.

## Aprendizaje transferible

No se propone una regla nueva al framework maestro. La evidencia corresponde
a una sola incidencia de QA. La opción de retener y archivar registros, en vez
de borrar auditoría protegida, se documenta como decisión específica de este
proyecto y requiere revisión antes de generalizarse.
