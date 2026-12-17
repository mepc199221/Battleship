---
tipo: diseño
tags: [diseño, decisiones]
---

# Decisiones de diseño

| Decisión | Por qué |
|---|---|
| Motor puro e inmutable con RNG en el estado | Reproducible y fácil de probar en Node. |
| Un solo parser para voz y texto | Sin duplicar lógica; el texto sirve de respaldo sin micrófono. |
| Confirmación solo para la **voz** | El reconocimiento se equivoca; clic y texto son explícitos. |
| Las órdenes de voz pendientes **caducan** (20 s) | Un «sí» tardío no debe ejecutar algo olvidado. |
| Modelos 3D procedurales | Sin archivos pesados ni licencias; se versionan como código. |
| Capa 3D sobre el tablero 2D (no reemplazarlo) | Los clics, la accesibilidad y las pruebas siguen funcionando; es degradable sin WebGL. |
| Música sintetizada y sin artistas reales | Derechos de autor. Preparado para MP3 propios. |
| Memoria con claves en español y versionada | La lee y revisa una persona; la IA mejora con el historial. |
| Nunca se fabrican partidas para la memoria | Contaminaría lo que la IA aprende. |
| Versus **local** | Online exige servidor; el local entrega el valor sin infraestructura. |
| Ráfagas solo para el jugador | Mantiene el reto; el enemigo mejora aprendiendo, no con ítems. |
| Dos puertos: 5173 (juego) y 5273 (pruebas) | Evita probar contra otra app que ocupe el puerto → [[Errores y lecciones]]. |

Ver [[Arquitectura]].
