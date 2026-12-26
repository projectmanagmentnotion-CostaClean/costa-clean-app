# Retrospectiva — aviso de privacidad en intake público

## Fase

Integración del campo `customerType` y de la constancia de lectura de privacidad
en el formulario de presupuesto.

## Evidencia y cambio

El contrato de API exige `consents.privacyNoticeAccepted`, pero el formulario no
lo enviaba. Se añadió una casilla de lectura independiente de la autorización
para tramitar el presupuesto y se conserva `customerType` dentro de
`normalizedInput`. Las pruebas focalizadas confirman ambos campos en el payload.

El paquete de 7/12/2026 tiene aprobación editorial del titular, con revisión
profesional pendiente. El borrador V1.2 sigue en revisión y no está aprobado.
La política que hoy muestra la web pública afirma que el formulario de
presupuesto no es un canal activo. Por esa discrepancia, el formulario QA solo
enlaza la política pública y no copia el resumen previo de finalidades, base y
conservación. El texto y la ruta deberán cotejarse y aprobarse antes de
publicar el formulario.

## Verificación

- `npm run test -- src/features/publicIntake/publicQuoteRequestApi.test.ts api/public-quote-request.test.js`: 27 pruebas aprobadas.
- `npm run lint`: PASS.
- `npm run build`: PASS.
- `git diff --check`: PASS.
- No se enviaron solicitudes ni se escribieron datos en Supabase.
- El navegador de QA quedó retirado junto con la variable temporal; no se
  verificó este cambio en Preview.

## Riesgos y aprendizaje

La aprobación editorial de un archivo no demuestra que coincida con el texto
legal enlazado desde la experiencia actual. Antes de registrar una lectura,
verificar el contenido servido por el enlace y su alcance para ese formulario.
No se propone una regla al framework maestro con esta única evidencia.
