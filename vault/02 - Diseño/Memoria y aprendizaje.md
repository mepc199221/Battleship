---
tipo: diseño
tags: [diseño, memoria, ia]
---

# Memoria y aprendizaje

La IA guarda un historial de partidas y aprende de él. El archivo `memoria.json` (en la raíz del repo, versionado) tiene claves en español porque lo lee una persona.

## Qué se guarda
- `partidas[]` (máx. 500): id, inicio/fin, país, nivel, resultado, flotas de ambos bandos y todos los disparos (quién, casilla, resultado, buque).
- `aprendizaje`: contadores (partidas, victorias, disparos, aciertos), `mapa_barcos_jugador` y `mapa_disparos_jugador` (matrices 10×10) y `por_pais`.

## Cómo se usa
- **Confianza** = `min(1, partidas / 10)`: con 10 partidas la IA se fía por completo de lo aprendido.
- **Ataque:** pondera casillas donde sueles esconder barcos. **Defensa:** esconde su flota lejos de donde sueles disparar → [[IA enemiga]].

## Dónde se escribe
- Servidor de desarrollo (`npm run dev`): plugin de Vite con `GET/POST /api/memoria` (valida el registro, límite de 256 KB, respalda un archivo corrupto antes de pisarlo).
- Sin API (build estático): `localStorage` del navegador.
- Al guardar una partida, el plugin también actualiza la [[Bitácora de partidas]] de esta bóveda.
- La interfaz lo llama *«memoria para futuros ataques»*.

## Herramientas
`npm run memoria:resumen | validar | consolidar | reiniciar`, el skill `memoria-batalla` de Claude Code y `npm run vault:bitacora`.

Regla: **nunca se inventan partidas** para llenar la memoria. Ver [[Estadísticas de la IA]].
