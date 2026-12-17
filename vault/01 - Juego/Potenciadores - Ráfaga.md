---
tipo: juego
tags: [juego, potenciadores]
---

# Potenciadores: la Ráfaga

La **Ráfaga** da **3 disparos seguidos** en un turno antes de que responda el enemigo. Solo la usa el jugador (el enemigo no tiene potenciadores). El arsenal guarda **hasta 3**.

**Cómo activarla:** botón del panel *Arsenal* o la voz: *«ráfaga»* (ver [[Control por voz]]). Mientras está activa se ve «Quedan N disparos en este turno».

## Cómo se gana (motivación para ganar objetos)
| Acción | Recompensa |
|---|---|
| Hundir un buque | +1 ráfaga |
| 3 aciertos seguidos (se reinicia al fallar) | +1 ráfaga |
| Ganar una partida | +1 ráfaga para la siguiente |
| Ganar sin perder ningún buque | +2 ráfagas para la siguiente |

- Las ráfagas que sobran al terminar **se conservan** para la siguiente partida (máx. 3) y se guardan en el navegador.
- Con el arsenal lleno, la recompensa se pierde (y el registro lo avisa).
- La última casilla enemiga da victoria, no recompensa.

## Equilibrio
Las cifras están en `src/engine/power_ups.ts` (`salvo_size`, `max_salvo_stock`, `streak_for_reward`, `win_carryover`, `flawless_carryover`). Lógica pura en `src/engine/game.ts` (`apply_player_shot`) → [[Motor del juego]].

Ideas de más potenciadores (sonar, misil de racimo…) en [[Hoja de ruta]].
