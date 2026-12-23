# CRM P0 — autorizaciones y secuencia pendiente

**Estado:** expediente local de preparación. No autoriza ni ejecuta operaciones remotas.

## Candidata inspeccionada

- Rama local: `codex/crm-p0-product-candidate`.
- HEAD local base: `d3deb29ab3b5f28fc85d6c231a2c6f6e6920b531`; current candidate edits are uncommitted because this environment denied writes to the worktree Git index.
- Código funcional: `6250a3dd3fd188b68ec66432935ed28ace570ef3`, basado exactamente en PR #41 `275d911f7614cdef45a1327512e2ca633cc4aed6`.
- Los commits anteriores al cambio actual son de evidencia/documentación local. El árbol estaba limpio al iniciar este bloque; ahora contiene el guard Preview local y este expediente. La rama no se ha publicado.
- Decisión de revisión: **NOT READY**. No atribuir al producto una prueba de auditoría o QA que solo cubra otra ruta.

## Autorizaciones necesarias antes de avanzar

1. **QA aislado para validar la ruta real.** El endpoint temporal `api/public-quote-request-qa.js` invoca el mismo RPC transaccional solo en Vercel Preview, solo en `codex/crm-p0-product-candidate`, con `COSTA_PUBLIC_WEB_INTAKE_QA_ENABLED=true`, la URL QA exacta y la clave dedicada `COSTA_PUBLIC_WEB_INTAKE_QA_SERVICE_ROLE_KEY`. El endpoint de producto `api/public-quote-request.js` ya no contiene dispatch QA. El cliente usa por defecto la ruta de producto; un `VITE_PUBLIC_QUOTE_REQUEST_API_PATH` opcional solo acepta paths same-origin bajo `/api/` y se fijará a la ruta QA en Preview. Flag/clave ausente, flag en otra rama o destino Production fallan cerrados. No se desplegó ni se llamó a QA. Antes del flujo real se necesita autorización independiente para aplicar en QA, sin `db push`, las migraciones candidatas `20261222100000_preserve_existing_lead_customer_type_on_intake_match.sql` y `20261222110000_public_quote_request_transactional_audit.sql`, que `DB_PUSH_LOCK.md` registra como no aplicadas remotamente. Después se deben configurar estas tres variables solo en Preview branch-specific y comprobar sus targets sin descifrar el secreto. Si cambia el nombre de la rama, el pin del endpoint QA debe actualizarse y revisarse.
2. **Control de builds de Vercel.** En el proyecto `costa-clean-app`, el Ignored Build Step está actualmente en `Automatic`; por tanto el bloqueo de builds Production **no está activo**. Para cerrar esta protección hace falta autorización para cambiarlo a **Only build pre-production**, comprobar Preview/Production y conservar la asignación automática de dominios desactivada. Rollback: restaurar `Automatic`. No cambiar alias ni promover deployments.
3. **Publicación de la candidata para verificación remota.** Después de que el sandbox permita el commit local, autorizar el SHA final verificado a `codex/crm-p0-product-candidate` y crear/actualizar una PR draft apilada sobre `codex/crm-intake-p0-permissions` (`275d911f...`). Ejecutar CI contra ese SHA exacto y revisar Preview. No incluir merge, migraciones remotas, cambios Production ni activación de alias en esta autorización.
4. **Revisión independiente humana.** La revisión técnica del agente revisor distinto del implementador es evidencia, no aprobación del titular. Antes de integrar se necesita la aprobación independiente de seguridad y recuperación, incluyendo el resultado QA de la ruta real.

Las autorizaciones 1–3 son independientes: aprobar una no aprueba las otras. **No se solicita todavía autorización para merge, `db push`, migraciones remotas ni cambios en Production.**

## Evidencia y límites que se conservan

- Se conserva el checkpoint anterior de 993 pruebas aprobadas y 4 omitidas. La suite del nuevo candidato ya ejecutada registró 980 aprobadas, 4 omitidas, 181 archivos; lint, build y prueba focalizada de ruta pasaron. No se repite aquí.
- La ruta Production candidata usa `submit_public_quote_request_transactional`; su auditoría atómica tiene evidencia de clon PostgreSQL desechable y pruebas locales. Los Previews desplegados antes del cambio local siguen usando legacy; la candidata local ya tiene un selector QA Preview cerrado, pero no se ha desplegado. Por eso la auditoría navegador→RPC de la candidata aún no está certificada.
- La coincidencia telefónica ya evita modificar/reclasificar el lead existente; la asociación queda pendiente de revisión interna.
- La discrepancia #40 `20261209100000` vs. historial QA `20261209155417` es discrepancia de identidad/numeración. La evidencia disponible apoya equivalencia semántica de la ejecución QA, no identidad byte a byte. #41 también se ejecutó como SQL equivalente, no como archivo idéntico. No reparar ni reescribir el historial por inferencia.
- El dump pre-P0 tiene una restauración local verificada y conserva su expediente. Eso no prueba el historial remoto actual, cero SQL pendiente inesperado, ni rollback de las migraciones candidatas persistentes.
- `DB_PUSH_LOCK` permanece activo hasta reconciliar el historial y la baseline QA-only, revisar respaldos privados, pasar la prueba desechable de bootstrap/upgrade/recuperación y obtener un plan de cero SQL inesperado revisado independientemente.
- El cambio local abarca la ruta Preview QA separada, el cliente configurable por path local, el handler, sus pruebas y este expediente. Tras esa separación pasaron 30 pruebas focalizadas en 3 archivos; incluyen ruta QA dedicada, branch/flag/ref/key, no-fallback de la clave heredada, ruta por defecto del producto y rechazo de paths externos/relativos. `npm run lint`, `npm run build` y `git diff --check` pasaron. La revisión independiente del candidato completo terminó **NOT READY**. No encontró defecto demostrado en permisos/RLS/atomicidad del clon ni en el guard QA, pero mantiene abiertos runtime QA, auditoría en la ruta real, concurrencia, plan de migraciones, CI exacto y revisión humana de recuperación. No se repitió la suite completa preservada.

## Secuencia después de recibir autorizaciones

1. Guardar los cambios locales en un commit cuando el índice Git del worktree sea escribible; no usar otra ruta para eludir la denegación.
2. Obtener autorización específica para las dos migraciones QA exactas y ejecutar preflight/postchecks sin `db push`; detenerse ante historial ambiguo.
3. Confirmar destino QA y alcance Preview sin revelar secretos; desplegar solo una rama/Preview aislada si el destino está probado.
4. Aplicar el guard Vercel autorizado y verificar los resultados de build sin tocar el alias.
5. Publicar exactamente el HEAD autorizado; ejecutar CI por SHA, revisar el diff/PR y comprobar Preview.
6. Validar consentimiento, clasificación, idempotencia, autorización, auditoría y rechazo de abuso en la misma ruta. Limpiar fixtures sintéticos de forma segura.
7. Quitar del árbol candidato final el endpoint QA y su selector de configuración tras terminar la certificación; verificar que la ruta de producto vuelve al endpoint por defecto y que no quedan secretos ni flags QA en el artefacto de integración.
8. Obtener aprobación humana independiente de seguridad/recuperación; resolver cualquier hallazgo antes de integrar.
9. Mantener el lock hasta satisfacer sus condiciones. Luego solicitar autorizaciones separadas y exactas para merge, migraciones y cualquier acción Production. No inferir una autorización de otra.

## Estado remoto

No se hizo push, merge, despliegue, cambio de Vercel, modificación de alias, escritura Supabase ni acción en Production al preparar este expediente.

## Verificación Vercel de solo lectura (22/12/2026)

- Proyecto consultado: `prj_SjR3KtjAoBMhP5foigsyCEmxHojh` (`costa-clean-web`).
- El filtro exacto de la rama `codex/crm-p0-product-candidate` devolvió **cero variables branch-specific** y **cero deployments**.
- La consulta sin descifrar devolvió 45 entradas de metadatos. Hay variables Preview branch-specific en otras ramas y una `SUPABASE_SERVICE_ROLE_KEY` Preview heredada sin pin de rama, documentada como legacy. No se leyeron ni copiaron valores.
- El listado de deployments retornó 53 deployments `READY` (historial del proyecto); ninguno corresponde a `codex/crm-p0-product-candidate`. Hay otras ramas con Previews READY, por lo que cualquier clave temporal futura debe crearse con pin exacto a la rama candidata y target Preview. La variable QA dedicada no aparece hoy y por tanto no puede ser utilizada por esas ramas.
- Ninguna de `COSTA_PUBLIC_WEB_INTAKE_QA_ENABLED`, `COSTA_PUBLIC_WEB_INTAKE_QA_SERVICE_ROLE_KEY` ni `VITE_PUBLIC_QUOTE_REQUEST_API_PATH` aparece fijada a la rama candidata. El endpoint local exige la clave dedicada exclusivamente para QA y no cae a `SUPABASE_SERVICE_ROLE_KEY`. En consecuencia sigue sin ser posible una prueba remota hasta configurar las tres en Preview branch-specific.
- No se despliega este commit ni se prueba la ruta remota todavía. La autorización previa de despliegue correspondía a otro commit. Se requiere una autorización específica para el artefacto final y sus variables Preview; ninguna variable Production debe cambiar.
- Comprobación visible de Chrome en `Settings → Build and Deployment`: `Ignored Build Step` está en `Automatic`. No se cambió. La vista `Settings → Domains` no expuso una preferencia de asignación automática; ese estado queda sin verificar.

## Autorización consolidada pendiente

## PR y checks de referencia (22/12/2026)

- PR #40 sigue abierta en draft: `codex/crm-customer-type-intake` @ `c76c960457a74e974036a5fb62bbfb07f9c192b2`, base `main` @ `26dcf7fccf4dab88efe6e5a01e297c73874fb3da`.
- PR #41 sigue abierta en draft: `codex/crm-intake-p0-permissions` @ `275d911f7614cdef45a1327512e2ca633cc4aed6`, base PR #40 @ `c76c960457a74e974036a5fb62bbfb07f9c192b2`.
- El estado de commit expuesto por GitHub MCP para ambos SHAs muestra Vercel `success`. La búsqueda actual de ejecuciones de Actions por SHA/evento (`push`, `pull_request` y `workflow_dispatch`) no devolvió runs; por tanto este checkpoint **no certifica CI GitHub actual sobre esos SHAs**. No reejecuté CI ni alteré las PR.
- Las PR no incluyen los cambios locales no comprometidos. El HEAD local sigue `d3deb29ab3b5f28fc85d6c231a2c6f6e6920b531`; no hay SHA final publicable de la separación QA.

## Preflight remoto QA de solo lectura (22/12/2026)

- `supabase_list_migrations` consultó el proyecto exacto `kpvvydthlxupjjqqdpxy` por el enlace conectado a CostaClean. El historial incluye #40 como versión `20261209155417` y #41 como `20261209180029`; no incluye `20261222100000` ni `20261222110000`.
- Una sola consulta `SELECT` confirmó el estado esperado previo: `submit_public_quote_request_transactional(uuid,jsonb)` no existe; sí existen el helper `create_crm_draft_from_classified_public_intake()`, `public_quote_intake_audit`, `intake_submissions`, `leads` y `lead_drafts`.
- Otra consulta `SELECT` replicó las condiciones previas de ambos SQL sin ejecutarlos: tablas, helper de personal, columna de sello, `customer_type`, `external_source_key` e índice único parcial dieron `true`. Esto es PASS del preflight de dependencias, no autorización ni prueba de ejecución/postcheck.
- Solo se leyeron catálogo e historial. No se aplicaron migraciones, no hubo llamadas de negocio ni escrituras. La ausencia del RPC confirma por qué la ruta QA aislada no puede recibir prueba runtime hasta una aplicación autorizada.
- Revalidación actual de continuación: 118 migraciones registradas; los prefijos `20261222` siguen ausentes, #40/#41 siguen como `20261209155417` y `20261209180029`, y la rama candidata sigue sin variables ni deployments. No se detectaron cambios remotos desde el último checkpoint.

Para continuar de forma verificable, el titular debe aprobar por separado o en un paquete que nombre expresamente todos estos efectos:

1. **Aplicación de dos migraciones solo en QA** `kpvvydthlxupjjqqdpxy`, por ejecución controlada individual sin `db push`, tras preflight y sin reparar el historial: `20261222100000_preserve_existing_lead_customer_type_on_intake_match.sql` (SHA-256 `BECAE32DEF509495FF53B4C16B8448438A8ADEEE40A774EF6BA82BF8D4B567A1`) y `20261222110000_public_quote_request_transactional_audit.sql` (SHA-256 `1E03F6FA01C5DDF83DBCC6988753A9DD93C694340A10F8992243947EB20690BB`). Detenerse ante cualquier diferencia de precondiciones, historial o postcheck.
2. **Guardar solo en Preview y con pin de rama exacto** `VITE_PUBLIC_QUOTE_REQUEST_API_PATH=/api/public-quote-request-qa`, `COSTA_PUBLIC_WEB_INTAKE_QA_ENABLED=true` y `COSTA_PUBLIC_WEB_INTAKE_QA_SERVICE_ROLE_KEY` con la credencial QA; comprobar targets/pin sin revelar ni descifrar el valor. No cambiar `SUPABASE_SERVICE_ROLE_KEY` heredada ni variables Production.
3. **Permitir publicación de un Preview aislado** del commit final tras superar revisión independiente y preflight de Vercel. La autorización anterior para desplegar `03c5bb35...` no cubre este diff. Sin alias, promoción ni dominio custom.
4. **Proteger Production de builds automáticos de Vercel.** En el proyecto `costa-clean-app` (`prj_SjR3KtjAoBMhP5foigsyCEmxHojh`), cambiar `Ignored Build Step` de `Automatic` a `Only build pre-production`; comprobar un Preview build y que Production quede omitida. No reasignar dominios ni cambiar alias. La pantalla Domains no mostró la preferencia de auto-asignación, así que también debe confirmarse que sigue desactivada antes de integración.
5. **Habilitar escritura Git del worktree** si se requiere que Codex cree un commit local: el índice está fuera del área con permiso de escritura. No se ha intentado eludir esa denegación. Push, merge, migraciones de Production y cualquier ajuste de Production siguen requiriendo autorizaciones posteriores independientes.

## Diagnóstico local de escritura Git (22/12/2026)

- El índice existe y no hay `index.lock` residual. Su ACL concede al grupo del entorno Codex `ReadAndExecute`, mientras que la cuenta interactiva del equipo tiene permisos completos. No es un bloqueo Git huérfano; el proceso Codex carece de escritura por el perfil administrado.
- No se modificó ACL, no se pidió elevación ni se intentó escribir `.git` desde otro proceso/ruta. Para crear el commit, la autorización humana debe traducirse en una capacidad de escritura del entorno, no en un workaround que eluda el límite actual.

La revisión técnica independiente completa fue `NOT READY`, no el visto bueno humano de seguridad/recuperación. Hallazgos: el RPC del clon muestra grants service_role-only, auditoría append-only, RLS activa/force y rechazo de actor no autorizado; la coincidencia teléfono/correo preserva el lead y deja el draft para revisión; el harness cubrió accepted/replay, conflicto y rollback con residuo cero. Límites: no hay ruta viva desplegada, prueba positiva de personal activo, concurrencia real, CI exacto del estado local, ni plan CLI de cero SQL inesperado. El objetivo sigue `INCOMPLETO` hasta cerrar esas pruebas y conseguir la revisión humana de recuperación.

## Continuación del cierre ejecutivo — 2026-12-23

### Cambios remotos verificados

- **Supabase QA exacto:** `kpvvydthlxupjjqqdpxy`. `DB_PUSH_LOCK.md` continúa activo; no se ejecutó `db push`, `migration repair` ni ninguna acción contra Production.
- **Migración 1:** `20261222100000_preserve_existing_lead_customer_type_on_intake_match.sql`, SHA-256 `BECAE32DEF509495FF53B4C16B8448438A8ADEEE40A774EF6BA82BF8D4B567A1`, aplicada individualmente con `supabase migration up --linked` desde un runner temporal que contenía el historial remoto descargado y solo esa versión pendiente. El preflight previo pasó. El registro remoto conserva la versión canónica `20261222100000`; el postcheck confirmó la función, la marca de lead nuevo, la rama de lead coincidente y la preservación de la clasificación existente.
- **Migración 2:** `20261222110000_public_quote_request_transactional_audit.sql`, SHA-256 `1E03F6FA01C5DDF83DBCC6988753A9DD93C694340A10F8992243947EB20690BB`. Su preflight pasó y el runner temporal confirmó que era la única versión pendiente. La aplicación se detuvo al crear el índice `public_quote_intake_audit_submission_idx`, porque ese nombre ya pertenece a un índice válido de `public.public_quote_intake_audit`. La transacción revirtió completa: la versión `20261222110000` no quedó registrada, y no existen la tabla ni el RPC de esta migración. El objeto histórico existente no se modificó.
- Corrección local preparada: el índice de la nueva tabla ahora se llama `public_quote_intake_audit_events_submission_idx` y un postcheck exige que exista, sea válido y pertenezca a `public.public_quote_intake_audit_events`. El índice histórico en `public.public_quote_intake_audit` permanece intacto. Hash SHA-256 corregido: `B6365B0E5386629821AD9BEF2CAF9F36B0DF62C61480F9146DE4526192685344`. Este hash es distinto del previamente autorizado; no se ha aplicado. Se requiere autorización específica antes de la segunda ejecución.

### Git y Vercel

- La rama sigue siendo `codex/crm-p0-product-candidate`, HEAD base local `d3deb29ab3b5f28fc85d6c231a2c6f6e6920b531`. Nueve archivos del candidato están preparados en el índice local; el commit todavía no existe. No se hizo push ni merge.
- Las pruebas enfocadas pasan `30/30` en 3 archivos; `npm run lint`, `npm run build` y `git diff --cached --check` pasan.
- En el proyecto Vercel `costa-clean-app` (`prj_SjR3KtjAoBMhP5foigsyCEmxHojh`) quedó configurado y observado en Chrome el Ignored Build Step personalizado: `VERCEL_ENV=production` omite el build; los demás entornos continúan. El guard se mantiene como protección de Production.
- El proyecto aislado Vercel QA es `costa-clean-app-qa-v1` (`prj_KcET0Ik0k3YzVxpkeXnVuisza1QY`). Tiene URL/public key de Supabase QA en Preview. No existe una variable de servicio privilegiada configurada para la rama candidata; el filtro branch-specific devolvió cero variables. No se desplegó este commit.

### Pendientes técnicos y externos

- Cerrar el choque de nombre del índice en la segunda migración, calcular el hash nuevo y obtener aprobación exacta antes de aplicarla en QA.
- Completar la configuración de Preview aislada en el proyecto Vercel QA, incluyendo el secreto QA de servidor mediante entrada manual del titular; no se leerá ni expondrá su valor.
- Crear el commit local del candidato revisado. La prueba funcional navegador→RPC sigue pendiente mientras falte el RPC de la migración 2.
- Ejecutar la matriz integral QA, limpiar los fixtures sintéticos y retirar cualquier flag/secreto/deployment temporal al final.
- El objetivo permanece `INCOMPLETO`. Production no se modificó; no hay merge ni publicación Production.

## Continuación de cierre — 2026-12-23 (verificación adicional)

- El commit local `ab55f5faa58c2945be990f24850825e5ed4aaf77` existe en `codex/crm-p0-product-candidate`; el worktree está limpio. Se usó una excepción del sandbox para escribir el índice Git del worktree y guardar el commit. No se hizo push ni merge.
- El hash corregido de la migración 2 sigue siendo `B6365B0E5386629821AD9BEF2CAF9F36B0DF62C61480F9146DE4526192685344`. Una consulta de solo lectura volvió a confirmar en QA: migración 1 presente, migración 2 ausente, tabla de auditoría candidata ausente, índice histórico intacto y nombre corregido libre. El lock de `db push` permanece activo.
- Se configuró y verificó también en el proyecto Vercel QA `costa-clean-app-qa-v1` el guard `if [ "$VERCEL_ENV" = "production" ]; then exit 0; else exit 1; fi`. Así el proyecto QA omite builds Production y permite los demás entornos. No se cambiaron dominios ni se creó deployment.
- El proyecto Vercel QA no tiene conexión Git. Vercel rechazó crear la variable branch-specific porque el proyecto no está conectado a un repositorio. El inventario devuelve 13 deployments previos; no se guardó una clave de servicio Preview global ni se desplegó el candidato. La pestaña de Settings → Git quedó preparada para que el titular conecte `projectmanagmentnotion-CostaClean/costa-clean-app` si decide autorizar esa integración.
- Las pruebas finales del commit local continúan en 30/30 pruebas focalizadas, lint y build. El expediente no declara certificación funcional navegador→RPC: sigue pendiente la migración 2 y un deployment Preview aislado.

## Despliegue directo Vercel QA preparado — 2026-12-23

- La rama candidata no requiere conexión Git para usar el CLI de Vercel. El worktree quedó vinculado localmente, solo con `.vercel/project.json`, al proyecto QA exacto `prj_KcET0Ik0k3YzVxpkeXnVuisza1QY`. `vercel whoami --scope projectmanagmentnotion-costacleans-projects` confirmó una sesión CLI válida mediante ejecución autorizada de red.
- `vercel deploy --help` confirma que se puede seleccionar `--environment preview`, pasar `--build-env` para el path Vite y `--env` para variables runtime. Todavía no se inició deployment ni se pasó ningún secreto por argumentos.
- El proyecto QA tiene 13 deployments anteriores y cero estados `BUILDING`, `QUEUED` o `INITIALIZING` en el preflight. Una variable Preview añadida ahora no afecta esos deployments ya construidos; una variable privilegiada debe permanecer temporal y retirarse después del deployment QA autorizado.
- Vercel CLI creó `.env.local` con OIDC de Vercel. No se leyó su contenido, se verificó que `.env.local` y `.vercel/` están ignorados por Git, y las plantillas `.env.example` y `.env.qa.example` siguen bajo seguimiento. No se guardó ni expuso la clave Supabase QA.
- La conexión GitHub del proyecto QA sigue sin configurarse. No es necesaria para un despliegue directo mediante CLI. No se hizo push ni merge.

## Migración 2 aplicada y Preview pendiente de clave — 2026-12-23

- El titular autorizó expresamente la variante corregida de `20261222110000_public_quote_request_transactional_audit.sql`, SHA-256 `B6365B0E5386629821AD9BEF2CAF9F36B0DF62C61480F9146DE4526192685344`. La única diferencia funcional respecto al hash inicial autorizado es un nombre de índice nuevo para evitar la colisión histórica; el postcheck valida su pertenencia a la nueva tabla.
- Preflight de solo lectura en Supabase QA `kpvvydthlxupjjqqdpxy`: migración 1 presente, migración 2 ausente, tabla/RPC candidatas ausentes, índice histórico válido e intacto, nombre nuevo libre y dependencias disponibles. El runner temporal quedó enlazado al ref QA exacto, con marcadores vacíos solo para las 119 versiones que QA ya registra y un único SQL ejecutable. El listado CLI confirmó cero versiones remotas sin marcador local y exactamente una versión local pendiente: `20261222110000`.
- `supabase migration up --linked --yes` aplicó individualmente `20261222110000_public_quote_request_transactional_audit.sql`. No se ejecutó `db push`, `migration repair` ni ninguna sentencia de historial manual. El runner temporal y sus marcadores se eliminaron después de la aplicación.
- Postcheck remoto: versiones 1 y 2 presentes (versión 2 una vez); tabla y RPC presentes; `anon` y `authenticated` sin EXECUTE del RPC; `service_role` con EXECUTE; RLS habilitado y forzado; `authenticated` con SELECT y sin INSERT; `anon` sin SELECT; `service_role` con INSERT y sin UPDATE; trigger append-only, política de lectura interna e índice nuevo válido y vinculado a la tabla correcta; índice histórico preservado.
- Se consultaron las variables de `costa-clean-app-qa-v1` sin descifrar valores. El API solo devuelve las tres variables públicas de Supabase con target Preview; `COSTA_PUBLIC_WEB_INTAKE_QA_SERVICE_ROLE_KEY` no aparece. Chrome sigue mostrando el formulario de alta con el campo secreto vacío y solo Preview seleccionado. No se usó ni reveló ningún secreto.
- Sin la variable privada no se creó deployment Preview ni se ejecutó la matriz navegador→RPC. La configuración de Supabase QA y el guard Vercel permanecen como antes; no se tocó Production. `DB_PUSH_LOCK` continúa activo. El objetivo sigue `INCOMPLETO` hasta completar la entrada manual de la clave, desplegar y certificar el Preview.
