---
tipo: proyecto
tags: [proyecto, git]
---

# Flujo de Git y PRs

- Rama principal: `main`. El trabajo se hace en una rama `feature/...`, se sube, se abre un **PR** y se fusiona con un *merge commit*. No se fusiona en local sobre `main` (se saltaría el PR).
- **PR #1** `feature/init`: el juego base (mapa, voz, IA con memoria, skill).
- **PR #2** `feature/musica-efectos`: banda sonora y efectos (v1.1.0).
- Los mensajes de commit terminan con la línea `Co-Authored-By: Claude …` y las descripciones de PR con `🤖 Generated with Claude Code`.
- `memoria.json` es el historial real de partidas: se revisa antes de subirlo (puede contener partidas de pruebas manuales).
- Los cambios de las versiones 1.2.0 y 1.3.0 y esta bóveda estaban sin commit al escribir esta nota.

Ver [[Versiones]].
