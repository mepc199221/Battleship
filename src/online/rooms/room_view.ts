import type { board, coord } from '../../engine/types';
import { coord_key, label_to_coord } from '../../engine/board';
import { fleet_specs } from '../../engine/fleet';
import { ships_to_board } from './fleet_codec';
import type { room_shot, room_state } from './types';

const mark = (shot: room_shot) => (shot.result === 'water' ? ('water' as const) : ('hit' as const));

/**
 * Radar del rival: SOLO lo que el servidor ha comunicado (resultados de mis disparos y buques hundidos).
 * Nunca contiene casillas de buques sanos. Tras terminar la partida se añade la flota revelada.
 */
export function build_enemy_board(state: room_state): board {
  const shots: board['shots'] = {};
  const ships: board['ships'] = [];
  for (const s of state.shots) {
    if (s.shooter_id !== state.me.id) continue;
    const c = label_to_coord(s.cell);
    if (!c) continue;
    shots[coord_key(c)] = mark(s);
    if (s.result === 'sunk' && s.ship_id && s.sunk_cells) {
      const spec = fleet_specs.find((f) => f.id === s.ship_id);
      const cells = s.sunk_cells.map(label_to_coord).filter((x): x is coord => x !== null);
      if (spec && !ships.some((x) => x.id === spec.id)) ships.push({ id: spec.id, name_es: spec.name_es, length: spec.length, cells });
    }
  }
  const finished = state.status === 'finished' || state.status === 'abandoned';
  if (finished && state.opponent_ships) {
    const revealed = ships_to_board(state.opponent_ships, shots);
    return revealed;
  }
  return { ships, shots };
}

/** Mi flota con los disparos que me ha hecho el rival. */
export function build_ally_board(state: room_state): board {
  const shots: board['shots'] = {};
  for (const s of state.shots) {
    if (s.shooter_id === state.me.id) continue;
    const c = label_to_coord(s.cell);
    if (c) shots[coord_key(c)] = mark(s);
  }
  return ships_to_board(state.my_ships, shots);
}

export function last_shot_of(state: room_state, mine: boolean): coord | null {
  for (let i = state.shots.length - 1; i >= 0; i--) {
    const s = state.shots[i];
    if ((s.shooter_id === state.me.id) === mine) return label_to_coord(s.cell);
  }
  return null;
}

export function is_my_turn(state: room_state): boolean {
  return state.status === 'battle' && state.turn_player_id === state.me.id;
}

export function shots_by(state: room_state, mine: boolean): number {
  return state.shots.filter((s) => (s.shooter_id === state.me.id) === mine).length;
}

export type outcome_kind = 'victory' | 'defeat' | 'draw';
export function outcome_for(state: room_state): outcome_kind {
  if (!state.winner_id) return 'draw';
  return state.winner_id === state.me.id ? 'victory' : 'defeat';
}
