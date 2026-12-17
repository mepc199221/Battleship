---
tipo: calidad
tags: [calidad, pruebas]
---

# Pruebas

**Playwright** para todo: E2E con navegador y pruebas unitarias del motor (`testDir: './tests'`). Solo Chromium, locale `es-ES`, movimiento reducido, **6 trabajadores** en paralelo (el WebGL por software es pesado) y servidor en el puerto **5273**.

Estado al crear la bóveda: **166 pruebas pasando** (dos corridas seguidas) y el build compila; el generador de la bitácora añade las suyas.

## E2E (`tests/e2e/`)
| Archivo | Cubre |
|---|---|
| `01_world_map` | mapa, tooltip, selección, despliegue manual |
| `02_click_attack` | disparo por clic, hundir, respuesta del enemigo |
| `03_voice_commands` | voz simulada (mock de Web Speech), repetidos, errores de permiso |
| `04_victory` | flujo de victoria y revancha |
| `05_memoria` | bitácora y memoria (API simulada, `localStorage`) |
| `06_musica_efectos` | reproductor, 3 canciones, sonido de disparo, efectos |
| `07_voz_colocacion_confirmacion` | colocar por voz, confirmar/cancelar, orientación |
| `08_potenciadores_fuego` | ráfagas, fondo de agua, barcos en llamas |
| `09_versus` | menú, 2–4 jugadores, relevo, eliminación, ganador |

## Unitarias (`tests/unit/`)
Parser de voz (disparo y colocación), motor, memoria, pistas de música, ráfagas, versus y el generador de la [[Bitácora de partidas]].

## Cómo se prueba lo difícil
- **Voz:** `addInitScript` inyecta un mock de `SpeechRecognition`; `say(page, 'Fuego en A1')`.
- **Audio:** se cuentan los osciladores creados (no hace falta altavoz).
- **3D:** `data-ships` / `data-fires` en la capa; alineación y aspecto comprobados con capturas.
- **API de memoria:** `page.route` (nunca se toca el `memoria.json` real).

Ver [[Modo determinista de pruebas]] y [[Errores y lecciones]].
