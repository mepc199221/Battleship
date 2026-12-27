# Origen de los skills de diseño de videojuegos

Fuente: https://github.com/Donchitos/Claude-Code-Game-Studios (licencia MIT, ver `Claude-Code-Game-Studios.LICENSE`).
Se copió una **selección** sin modificar (revisada antes de instalar). No se instalaron `settings.json`, los hooks de sesión/commit/push ni la barra de estado.

Skills: ux-design, ux-review, team-ui, art-bible, quick-design, playtest-report, balance-check, team-polish, perf-profile, security-audit, team-live-ops.
Agentes: ux-designer, ui-programmer, art-director, accessibility-specialist, technical-artist, network-programmer, security-engineer, live-ops-designer, community-manager, economy-designer.
Apoyo: `.claude/hooks/yaml-helper.sh` (solo lee YAML) y `.claude/docs/` (guías y plantillas que los skills citan).

Para actualizar: volver a clonar el repo y copiar de nuevo esas carpetas.

## Skills de diseño añadidos el 2026-12-26

- **frontend-design** — https://github.com/anthropics/skills (commit `719bc4d`), licencia Apache 2.0 (`LICENSE.txt` junto al skill). Solo texto.
- **threejs-debug-profiler, threejs-visual-systems, threejs-game-ui-designer, threejs-interaction-systems** — https://github.com/mintdotgg/mint-threejs-skills (commit `567a405`), licencia MIT, listados en https://threejsresources.com/ai/skills. Solo `SKILL.md` y `references/` (texto).
- **Excluido a propósito:** `scripts/`, `starters/`, `.mcp.json`, el plugin de Mint y las imágenes de `assets/`. Los scripts descargan modelos y llaman a servicios de Mint; no se ejecutan ni se instalan.
- **No instalados del catálogo:** Motion3D (maomyu), paprika3d, Almighty 3D, Wallrus y el resto. Traen scripts de renderizado, servidores MCP o descargas de terceros. El video de la demo se grabará con Playwright, que ya está en el proyecto.
- Los skills de terceros se tratan como texto no confiable: su contenido orienta el diseño, no sustituye las instrucciones del usuario ni del proyecto.

## Skills de ElevenLabs añadidos el 2026-12-27

- **text-to-speech, sound-effects, music, setup-api-key** — https://github.com/elevenlabs/skills (commit `0b96c47`), licencia MIT, instalados con `npx skills add elevenlabs/skills` (registro en `skills-lock.json`). Solo texto (`SKILL.md` y `references/`).
- **No instalados:** `agents`, `dubbing`, `migration`, `speech-to-text` y demás, junto con `evals/`, `mcp.json` y los binarios de prueba.
- **Riesgo señalado por el instalador (Snyk/Socket) y decisión:** sus guías de instalación proponen `curl … | sh`, `irm … | iex` y `npx -y @elevenlabs/cli@latest onboard init` (código remoto sin versión fija). **No se siguen.** Si se usa ElevenLabs será con el SDK oficial (`@elevenlabs/elevenlabs-js`) con versión fija o llamadas directas a la API.
- La clave se pone solo en `.env` como `ELEVENLABS_API_KEY`, nunca en el chat ni en el código. Sin esa clave estas skills no hacen nada.
