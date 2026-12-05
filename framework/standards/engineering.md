# Ingeniería
Seleccionar stack por ADR, no por costumbre: Astro/Next para contenido, React/TS para aplicaciones, Supabase si requiere backend/Auth, Stripe si requiere pagos, Vercel si adecuado. Documentar coste, alternativas y lock-in.
Repos separados; ramas/worktrees aislados; QA/Preview/Production identificados y datos separados. No mezclar proyectos independientes en public ni asumir que esquemas aíslan Auth.
TypeScript estricto cuando aplique; contratos tipados, validación server-side, módulos pequeños, dependencias bloqueadas, scripts reproducibles, CI. Evitar duplicación de lógica comercial y cambios fuera de alcance.
Migraciones: inventario y compatibilidad, backup/restauración, dry-run, objetivo exacto, historial antes/después, revisión de permisos, no aplicar producción sin autorización. Fechas UTC para instantes y zona de negocio explícita para plazos; comprobar DST, calendarios y persistencia tras recarga.
Integraciones: estados explícitos, errores recuperables, timeouts, reintentos acotados, idempotencia, webhooks verificados, reconciliación. Feature flags por entorno, orígenes permitidos y restauración tras QA.
