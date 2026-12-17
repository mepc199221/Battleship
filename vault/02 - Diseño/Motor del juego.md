---
tipo: diseño
tags: [diseño, motor]
---

# Motor del juego (`src/engine/`)

| Archivo | Responsabilidad |
|---|---|
| `types.ts` | `coord`, `board`, `ship`, `game_state`, `power_ups_state`, `shot_entry`… |
| `rng.ts` | `create_rng` (mulberry32), `random_seed`, `shuffle` |
| `board.ts` | colocar/quitar buques, `fire_at`, vistas de casilla, `is_fleet_sunk` |
| `fleet.ts` | `fleet_specs`, flota aleatoria, flota fija de pruebas, `create_learned_fleet` |
| `enemy_ai.ts` | `choose_enemy_shot` → [[IA enemiga]] |
| `learning.ts` | peso del aprendizaje (`learning_strength = 8`) |
| `game.ts` | `create_game`, `apply_player_shot`, `apply_enemy_shot` |
| `power_ups.ts` | constantes y `activate_salvo` → [[Potenciadores - Ráfaga]] |
| `versus.ts` | partida de 2 a 4 jugadores → [[Modo versus]] |
| `memory.ts` | bitácora y estadísticas → [[Memoria y aprendizaje]] |

## Turnos
`apply_player_shot` valida turno y casilla, dispara, calcula recompensas (hundir, racha), decide si el jugador conserva el turno (ráfaga) y detecta victoria. `apply_enemy_shot` hace lo propio para la IA. Un disparo repetido o fuera de turno devuelve un error y **no** gasta el turno.

Pruebas: `tests/unit/engine.spec.ts`, `power_ups.spec.ts`, `versus.spec.ts` → [[Pruebas]].
