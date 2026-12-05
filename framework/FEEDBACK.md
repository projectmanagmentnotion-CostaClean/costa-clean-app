# Mejora continua
En cada cierre de fase, incidencia, cambio relevante o entrega:
1. Registrar retrospectiva local (incluso si no hay aprendizaje nuevo).
2. Si hay aprendizaje transferible, crear ficha con contexto anonimizado, problema, causa, solución, evidencia, aplicabilidad y riesgos. Nunca exportar secretos, PII ni código cliente.
3. Revisar duplicados y distinguir hipótesis de evidencia. Proponer PR al estándar con ficha y cambios concretos de reglas/plantillas/tests.
4. Revisión humana o independiente; CI verifica estructura y bootstrap. Solo tras aprobación se fusiona y versiona. SemVer: patch clarificación, minor mejoras compatibles, major incompatibles.
5. Nuevos desarrollos usan la última versión aprobada; existentes comparan CHANGELOG y adoptan explícitamente mediante PR, sin sobrescribir sus reglas.
La retroalimentación es una obligación de proceso, no vigilancia automática entre repositorios. Si no hay acceso remoto, preservar ficha local y reportar pendiente.
