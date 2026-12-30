# V1 closeout and Windows CI

Fase: candidate stabilization and release preparation
Estado: borrador local; no compartir sin anonimizar.

## Contexto

Se consolidó una candidata local para el cierre V1. La publicación y las mutaciones remotas permanecieron fuera del alcance. El repositorio contiene una prueba launcher de Windows que valida rutas temporales.

## Problema y causa

La suite completa requiere aislar TEMP/TMP/TMPDIR y desactivar telemetría/avisos de Supabase CLI para no intentar escribir fuera del worktree. El primer run controlado mostró fallos ambientales del launcher y del CLI; con el mismo conjunto de variables declarado en CI, la suite pasó. La revisión de bundles confirmó que los A4 de factura y presupuesto incluían identidad fiscal/dirección estáticas, y que la factura incluía además datos bancarios.

## Solución

Se introdujo una ruta de servidor con configuración no pública, token Supabase validado y autorización por lectura RLS de membresía interna activa. Se retiraron los datos del emisor del bundle y se conectaron las vistas, impresiones, PDFs y paquetes de cierre a la ruta. El endpoint falla cerrado, usa solo anon key con el token del usuario y no cambia esquema ni políticas. También se retiraron metadatos EXIF del arte público preservando píxeles/dimensiones.

## Evidencia anonimizada

Lint y build pasan. Vitest: 183 archivos, 1.000 tests aprobados y 4 omitidos. Pruebas API: 6/6. El escaneo del bundle no halló archivos con patrones NIF/IBAN. El entorno de Preview aún no está configurado ni desplegado, así que las pruebas del endpoint son locales/sintéticas y la certificación visual/de red sigue pendiente.

## Aplicabilidad y riesgos

En Windows CI, aislar variables temporales cuando una prueba valida rutas o ejecuta procesos hijo; impedir que herramientas intenten escribir configuración bajo un perfil de usuario fuera del workspace. Para activos públicos, revisar metadatos además del contenido compilado. Los datos del emisor solo deben configurarse en un Preview de rama controlada después de verificar permisos y contenido; la revisión del bundle no es una auditoría legal completa.

## Propuesta al estándar

Considerar una recomendación de QA: separar fallos funcionales de fallos de harness, fijar un TEMP local seguro y declarar variables de telemetría/actualización de herramientas en CI. No se propone cambio automático al framework maestro.

## Revisión y decisión

Pendiente de revisión independiente. No se creó PR al repositorio de framework ni se publicó ningún cambio.

Commit local de remediación: `38ba17ccd4142bb288ed813886e5ee529903bec4`.

## Seguimiento de CI tras el push

Al reabrir el checkpoint, el remoto coincidía con `eca096b68098fd15bce4f45c81c2a17efb1d4065`. GitHub Verify mostró Windows SUCCESS y Ubuntu FAILURE en `cp2bWindowsLauncherV3.test.mjs` y `cp2bSandboxCompatibilityV6.test.mjs`; el fallo de Ubuntu se debía a ejecutar pruebas del lanzador Windows (`.cmd` y rutas Windows) en un host Linux. Los demás tests de Linux, lint y el job Windows pasaron.

La corrección se limita al workflow: el job Windows conserva la suite completa; el job Linux ejecuta la suite y excluye solo esos dos archivos, que siguen ejecutándose en cada matriz Windows. Validación local de la orden Linux: 181 archivos aprobados, 975 tests aprobados y 3 omitidos. `npm run lint` y `npm run build` pasan. El commit `f58d6cf916ff8da11ff4265ebf7f4f89b9b23182` se subió a la rama y el Verify `52736909110` terminó SUCCESS en ambos jobs; Windows corrió la suite completa, y Linux pasó la suite multiplataforma, API y build.

Los pushes generaron automáticamente Previews `dpl_Bq2qkvukTUcNhtsUXtF7XohYemX3` y `dpl_CJBWnfqNNXXhFxNcr3FZeKpr32d7` en el proyecto Vercel `costa-clean-app`, no en el proyecto QA del worktree. Ambos quedaron READY con `target: null` y alias de rama. Un intento de cancelar el segundo llegó cuando ya estaba READY y Vercel lo rechazó. Ninguno se usó como evidencia QA ni se promocionó; la consulta del proyecto QA no encontró deployment del SHA candidato. No hubo cambios a Production ni Supabase.
