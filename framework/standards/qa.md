# QA y release
Registrar SHA, URL/entorno, fecha, procedimiento, resultado esperado/real y evidencia redactada.
Estados PASS / FAIL / BLOCKED / NOT_VERIFIED / N/A (justificar). Una prueba estática no valida runtime.
Matriz: lint, tipos, build, unit, integración, E2E, API, DB, Auth/RLS/Storage por rol, entradas inválidas, duplicados, persistencia tras recarga, errores y recuperación, visual, responsive, teclado, cross-browser, rendimiento, regresión, cleanup y smoke producción. Seleccionar según riesgo.
P0 seguridad/pérdida de datos; P1 flujo principal; P2 secundario; P3 refinamiento. Cierre estricto: cero incidencias accionables salvo excepción aprobada; sin hallazgos sin clasificar. No afirmar PASS por ausencia de error.
Objetivos web: LCP <=2.5s, INP <=200ms, CLS <=0.1 al percentil 75 cuando haya datos de campo; laboratorio separado. No inventar resultados.
Release: CI verde, evidencia correspondiente al candidato, privacidad aprobada cuando proceda, flags/env verificados, rollback y backups, dispositivos físicos al final, autorización humana para producción. Smoke y seguimiento; documentar versión, configuración, responsables y operación.
