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

## Seguimiento — procedencia y revisión de seguridad

Una inspección read-only de QA y de los worktrees disponibles correlacionó los
116 registros del historial con sus fuentes SQL. Las dos fuentes N4 con doble
timestamp y la migración de Storage coincidieron en tokens SQL tras normalizar
comentarios, espacios y límites de sentencias; la migración de permisos PR #41
solo difiere en el nombre de una variable local y nueve mensajes de excepción.
Esto resolvió la procedencia observada, pero no creó una cadena completa en el
checkout activo (30 archivos) ni un plan descartable con cero SQL pendiente;
por eso `db push` permanece bloqueado.

La revisión de seguridad independiente del candidato de retención terminó PASS,
sin hallazgos críticos o altos. El catálogo read-only QA confirmó sus columnas
y funciones requeridas, además de que el trigger append-only original sigue
habilitado. La discrepancia aparente de `lead_drafts.lead_id` fue una consulta
de campo no requerido: el candidato usa `matched_lead_id`, presente en QA.
Runtime QA, escritura, merge, despliegue y Production siguen sin tocarse.

El proyecto Vercel no confirmó el valor vigente de Ignore Build Step en su
respuesta de solo lectura y `vercel.json` no define `ignoreCommand`. La
documentación oficial indica que el comando puede omitir builds por código de
salida, por lo que existe una opción condicionada a la rama; aun así dejaría un
evento de deployment omitido y requiere una modificación temporal del proyecto.
No debe usarse como permiso implícito para publicar. La rama local ahora está
14 commits por delante tras guardar esta evidencia, y sigue sin push.

La comprobación posterior del CLI devolvió `link_required` en el worktree,
porque no tiene `.vercel/project.json`; la inspección explícita del proyecto
falló con `fetch failed`. Tras la captura de autorización del dispositivo,
`vercel whoami` tampoco pudo resolver `api.vercel.com` (`network_error`). No se
vinculó el directorio ni se cambiaron ajustes. La rama tenía 15 commits locales
sin publicar al registrar este resultado; el valor real de Ignore Build Step
sigue desconocido.

El manifiesto `QA_MIGRATION_SOURCE_MANIFEST_20261210.json` conserva por cada
una de las 116 entradas QA el nombre, versión, fuente seleccionada, SHA-256 y
huella de tokens. Confirma 115 coincidencias exactas y una deriva de mensajes
y variable ya revisada en PR #41; no hay fuentes ausentes ni otra deriva SQL.
El checkout activo continúa sin la cadena histórica completa, así que el
manifiesto no habilita `db push`.

Revalidé el estado remoto antes de cerrar este bloque. PR #40 y #41 continúan
abiertas en draft, sin reviews ni hilos de revisión; GitHub Actions no devuelve
ejecuciones para los dos HEAD y Vercel sí reporta deployments Preview READY.
La descripción de #41 confirma que los ocho eventos append-only de los dos
fixtures sintéticos siguen pendientes de una limpieza que los preserve. La
rama de retención parte del HEAD exacto de #41 y tiene 16 commits locales por
publicar. Vercel no reveló Ignore Build Step (403 en API y error DNS del CLI),
pero una lectura posterior del dashboard confirmó que está en `Automatic`, sin
regla de rama; un push de SHA nuevo generaría una Preview.

La lectura del dashboard Vercel con el team slug correcto confirmó `Ignored
Build Step: Automatic`, sin script de exclusión de rama. En modo automático, un
SHA nuevo puede iniciar una Preview; no se modificó el ajuste ni se publicó la
rama. La página de configuración proporcionó la evidencia que faltaba cuando
la API de proyecto y la CLI no devolvían el valor.

Revalidé el manifiesto migratorio: las 116 fuentes elegidas siguen presentes y
sus SHA-256 coinciden; 85 rutas están en worktrees del proyecto y 31 en
worktrees de Codex. El checkout conserva 30 migraciones. La procedencia se
puede reconstruir en esta máquina, pero sigue faltando una cadena portátil y
ordenada en el checkout; por eso el lock de `db push` permanece activo.

Una consulta read-only en QA verificó las dos submissions sintéticas y sus
ocho eventos por ID: cuatro por submission, con referencias presentes a sus
leads, seeds y requests; el trigger append-only sigue `O` y sus tres FK siguen
en `ON DELETE RESTRICT`. Registré el baseline de IDs para evitar depender de la
descripción de una PR y no ejecuté limpieza ni alteré auditoría.

Recalculé el checkpoint inicial contra el upstream real: `b348013` estaba
exactamente siete commits por delante de `df4de22`. Su diff agregado solo
tocaba cuatro archivos de SQL de prueba/evidencia y retrospectiva, no runtime
de la app. Desde entonces se añadieron trece commits locales: un ajuste de
código/prueba y doce de evidencia documental. El HEAD `f407ae9` tenía veinte
commits por publicar. La comprobación del dashboard resolvió la incertidumbre
del ajuste Vercel: `Ignored Build Step` está en `Automatic`, sin regla que omita
esta rama; los commits posteriores pueden generar una Preview.
