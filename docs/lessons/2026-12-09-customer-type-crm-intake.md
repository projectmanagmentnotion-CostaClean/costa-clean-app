# Retrospectiva — customer type en intake CRM

## Fase

Integración QA de la clasificación `Particular` / `Empresa` desde formulario web
hasta borrador operativo y conversión a cliente.

## Problema y evidencia

El contrato QA validaba la clasificación y podía persistirla en JSONB, pero el
recorrido CRM no garantizaba que se creara un `lead_draft` utilizable ni que la
clasificación sobreviviera a la conversión del lead a cliente. La normalización
de la ruta CRM antigua también descartaba la forma `customer_type`.

## Solución

El cambio tipa la clasificación como opcional, acepta y valida aliases sin
alterar el cuerpo firmado, muestra el valor solo cuando existe y agrega
persistencia nullable en leads/clients con validación y triggers limitados al
intake QA v2. Los registros históricos quedan sin clasificación.

## Verificación

- Suite completa CRM: 975 aprobadas, 4 omitidas.
- `npm run lint`: PASS.
- `npm run build`: PASS.
- Migración aplicada y triggers verificados en Supabase QA.
- El recorrido con envío sintético a través del Web Preview queda pendiente; no
  se considera validado hasta comprobar persistencia y conversión en runtime.

## Riesgos y aprendizaje

Persistir un campo en `normalized_input` no demuestra que llegue a la vista
operativa ni a las entidades posteriores. La validación de integración debe
seguir el dato hasta cada consumidor real, conservando compatibilidad cuando
está ausente. No propongo todavía una regla al framework maestro: esta evidencia
procede de un solo recorrido y necesita más casos antes de generalizarse.
