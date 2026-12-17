---
tipo: juego
tags: [juego, versus, multijugador]
---

# Modo versus (2 a 4 jugadores)

Partida **local**: todos en el mismo equipo, por turnos.

## Flujo
1. **Configuración:** número de jugadores (2, 3 o 4) y un nombre por jugador (vacío → «Jugador N»; máx. 14 caracteres; los repetidos se distinguen solos).
2. **Despliegue en secreto:** cada jugador coloca su flota tras una pantalla de relevo **«Pase el dispositivo»** (los demás no deben mirar).
3. **Batalla:** en cada turno el jugador elige **un solo tablero rival** y dispara **una vez** en él. Tras disparar, aparece el relevo para el siguiente jugador con el resultado del disparo.
4. **Eliminación:** quien se queda sin buques queda **eliminado**: sale del orden de turnos y ya no es objetivo.
5. **Victoria:** gana el último con flota. Opciones: revancha con los mismos jugadores, nueva partida o salir.

## Reglas clave
- No puedes dispararte a ti mismo ni a un eliminado.
- Una casilla ya disparada en **ese** tablero no se repite y no gasta el turno.
- Cada tablero rival solo muestra los disparos que recibió.

## Dónde está
- Motor puro: `src/engine/versus.ts` (`create_versus`, `apply_versus_shot`, `alive_opponents`).
- Interfaz: `src/components/VersusGame.tsx`, `ModeMenu.tsx`.
- Pruebas: `tests/unit/versus.spec.ts` y `tests/e2e/09_versus.spec.ts` → [[Pruebas]].

Limitaciones y futuro (online, voz, ráfagas en versus): [[Hoja de ruta]]. Ver [[Modos de juego]].
