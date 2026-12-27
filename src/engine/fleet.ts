import { board_size, type board, type orientation, type ship_spec } from './types.js';
import { can_place_ship, create_empty_board, place_ship, ship_cells_for } from './board.js';
import { learning_strength, weighted_index } from './learning.js';
import type { rng } from './rng';

export const fleet_specs: readonly ship_spec[] = [
  { id: 'carrier', name_es: 'Portaaviones', length: 5 },
  { id: 'battleship', name_es: 'Acorazado', length: 4 },
  { id: 'cruiser', name_es: 'Crucero', length: 3 },
  { id: 'submarine', name_es: 'Submarino', length: 3 },
  { id: 'destroyer', name_es: 'Destructor', length: 2 },
];

export const total_fleet_cells = fleet_specs.reduce((sum, s) => sum + s.length, 0);

/** Despliegue aleatorio de toda la flota. */
export function create_random_fleet(rng: rng): board {
  for (let attempt = 0; attempt < 500; attempt++) {
    let b = create_empty_board();
    let complete = true;
    for (const spec of fleet_specs) {
      let placed = false;
      for (let tries = 0; tries < 200 && !placed; tries++) {
        const direction: orientation = rng.next() < 0.5 ? 'horizontal' : 'vertical';
        const origin = { row: rng.next_int(board_size), col: rng.next_int(board_size) };
        const next = place_ship(b, spec, origin, direction);
        if (next) {
          b = next;
          placed = true;
        }
      }
      if (!placed) {
        complete = false;
        break;
      }
    }
    if (complete) return b;
  }
  throw new Error('No fue posible desplegar la flota');
}

/**
 * Despliegue que "aprende" de la bitácora: prefiere celdas donde el jugador casi nunca dispara.
 * `shot_heat` es el mapa de disparos del jugador (0-1 por celda, índice fila*10+col).
 */
export function create_learned_fleet(rng: rng, shot_heat: number[], confidence: number): board {
  let b = create_empty_board();
  for (const spec of fleet_specs) {
    const options: Array<{ origin: { row: number; col: number }; direction: orientation; weight: number }> = [];
    for (const direction of ['horizontal', 'vertical'] as orientation[]) {
      for (let row = 0; row < board_size; row++) {
        for (let col = 0; col < board_size; col++) {
          const origin = { row, col };
          if (!can_place_ship(b, spec, origin, direction)) continue;
          const cells = ship_cells_for(spec, origin, direction);
          const heat = cells.reduce((sum, c) => sum + (shot_heat[c.row * board_size + c.col] ?? 0), 0) / cells.length;
          options.push({ origin, direction, weight: 1 / (1 + confidence * learning_strength * heat) });
        }
      }
    }
    if (options.length === 0) return create_random_fleet(rng);
    const chosen = options[weighted_index(options.map((o) => o.weight), rng)];
    b = place_ship(b, spec, chosen.origin, chosen.direction)!;
  }
  return b;
}

/**
 * Despliegue fijo para el modo determinista (?test_mode=true).
 *   Portaaviones  A1-E1   Acorazado  A3-D3   Crucero  A5-C5
 *   Submarino     A7-C7   Destructor A9-B9
 * Todo el resto del tablero es agua (p. ej. J10, E5, F1).
 */
export function create_fixed_fleet(): board {
  const layout: Array<[ship_spec['id'], number]> = [
    ['carrier', 0],
    ['battleship', 2],
    ['cruiser', 4],
    ['submarine', 6],
    ['destroyer', 8],
  ];
  let b = create_empty_board();
  for (const [id, row] of layout) {
    const spec = fleet_specs.find((s) => s.id === id)!;
    const next = place_ship(b, spec, { row, col: 0 }, 'horizontal');
    if (!next) throw new Error('Layout fijo inválido');
    b = next;
  }
  return b;
}

/**
 * Despliegue fijo del jugador en modo determinista: columnas G-J en vertical, para
 * no coincidir con la lógica de pruebas del enemigo.
 */
export function create_fixed_player_fleet(): board {
  const layout: Array<[ship_spec['id'], number, number]> = [
    ['carrier', 0, 9],
    ['battleship', 0, 7],
    ['cruiser', 0, 5],
    ['submarine', 5, 5],
    ['destroyer', 5, 7],
  ];
  let b = create_empty_board();
  for (const [id, row, col] of layout) {
    const spec = fleet_specs.find((s) => s.id === id)!;
    const next = place_ship(b, spec, { row, col }, 'vertical');
    if (!next) throw new Error('Layout fijo del jugador inválido');
    b = next;
  }
  return b;
}
