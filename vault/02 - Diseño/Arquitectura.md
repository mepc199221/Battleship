---
tipo: diseño
tags: [diseño, arquitectura]
---

# Arquitectura

**Stack:** React 18 · TypeScript (estricto) · Vite 5 · Tailwind 3 · `react-simple-maps` · `three` (3D) · Playwright.

```
src/
  engine/       lógica pura, sin React ni DOM (se prueba en Node)
  services/     voz, países, sonido, música, modelos 3D, almacenes
  hooks/        use_voice_control, use_battle_game, use_music
  components/   interfaz (mapa, tableros, paneles, versus…)
  data/         catálogo de países y pistas de música
scripts/        plugin de Vite para la memoria + CLIs (memoria.mjs, vault.mjs)
tests/          e2e/ (Playwright) y unit/
vault/          esta bóveda de Obsidian
memoria.json    bitácora y aprendizaje de la IA (versionado)
```

## Principios
- **Motor puro e inmutable:** los *reducers* del motor devuelven estado nuevo; el RNG (mulberry32) guarda su semilla en el estado, así todo es reproducible → [[Motor del juego]].
- **Efectos fuera del motor:** `use_battle_game` orquesta turnos con retardo, sonido y voz de radio.
- **Un solo punto de entrada de órdenes** (`handle_command` en `App.tsx`) para voz y texto → [[Control por voz]].
- **Convención:** archivos y funciones del motor y servicios en `snake_case`. `data-testid` en los elementos clave → [[Pruebas]].
- **Carga diferida de three.js:** el 3D se descarga aparte, solo cuando hay un tablero → [[Flota 3D]].
- **Pruebas deterministas** con `?test_mode=true` → [[Modo determinista de pruebas]].

Ver [[Decisiones de diseño]].
