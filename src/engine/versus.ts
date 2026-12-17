import type { board, coord, fire_error, log_entry, log_kind, shot_result } from './types';
import { coord_to_label, fire_at, is_fleet_sunk } from './board';

/**
 * Modo versus local (2 a 4 jugadores en el mismo equipo, por turnos).
 * En cada turno el jugador elige UN tablero rival y dispara una vez en él.
 * Quien se queda sin buques queda eliminado; gana el último con flota.
 */
export const min_versus_players = 2;
export const max_versus_players = 4;
export const max_name_length = 14;

export interface versus_player {
  /** 1..4 (estable durante toda la partida). */
  id: number;
  name: string;
  board: board;
  eliminated: boolean;
}

export interface versus_last_shot {
  attacker_id: number;
  target_id: number;
  coord: coord;
  outcome: shot_result['outcome'];
  ship_name?: string;
}

export interface versus_state {
  phase: 'battle' | 'finished';
  players: versus_player[];
  /** Índice (en `players`) del jugador al que le toca. */
  current: number;
  winner_id: number | null;
  log: log_entry[];
  shots: number;
  last_shot: versus_last_shot | null;
}

/** Nombres limpios: recortados, sin vacíos y sin repetidos ("Jugador N" por defecto). */
export function sanitize_names(raw: string[]): string[] {
  const used = new Set<string>();
  return raw.map((value, index) => {
    let name = value.trim().replace(/\s+/g, ' ').slice(0, max_name_length) || `Jugador ${index + 1}`;
    if (used.has(name.toLowerCase())) name = `${name.slice(0, max_name_length - 2)} ${index + 1}`;
    used.add(name.toLowerCase());
    return name;
  });
}

function log(state: versus_state, kind: log_kind, text: string, at: number): versus_state {
  return { ...state, log: [...state.log, { id: state.log.length + 1, at, kind, text }] };
}

export function create_versus(names: string[], boards: board[], at: number): versus_state {
  if (names.length < min_versus_players || names.length > max_versus_players) throw new Error(`El versus admite de ${min_versus_players} a ${max_versus_players} jugadores`);
  if (boards.length !== names.length) throw new Error('Cada jugador necesita su tablero');
  const clean = sanitize_names(names);
  const state: versus_state = {
    phase: 'battle',
    players: clean.map((name, index) => ({ id: index + 1, name, board: boards[index], eliminated: false })),
    current: 0,
    winner_id: null,
    log: [],
    shots: 0,
    last_shot: null,
  };
  return log(state, 'system', `¡Comienza el versus de ${clean.length} jugadores! Abre fuego ${clean[0]}.`, at);
}

export function current_player(state: versus_state): versus_player {
  return state.players[state.current];
}

export function find_player(state: versus_state, id: number): versus_player | undefined {
  return state.players.find((p) => p.id === id);
}

/** Rivales a los que puede disparar un jugador (los que siguen con flota). */
export function alive_opponents(state: versus_state, attacker_id: number): versus_player[] {
  return state.players.filter((p) => p.id !== attacker_id && !p.eliminated);
}

export type versus_error = fire_error | 'not_your_turn' | 'invalid_target' | 'finished';

export type versus_shot_outcome =
  | { ok: true; state: versus_state; result: shot_result; message: string }
  | { ok: false; state: versus_state; error: versus_error };

function next_alive_index(players: versus_player[], from: number): number {
  for (let step = 1; step <= players.length; step++) {
    const index = (from + step) % players.length;
    if (!players[index].eliminated) return index;
  }
  return from;
}

export function apply_versus_shot(state: versus_state, attacker_id: number, target_id: number, target: coord, at: number): versus_shot_outcome {
  if (state.phase !== 'battle') return { ok: false, state, error: 'finished' };
  const attacker = current_player(state);
  if (attacker.id !== attacker_id) return { ok: false, state, error: 'not_your_turn' };
  const victim = find_player(state, target_id);
  if (!victim || victim.id === attacker.id || victim.eliminated) return { ok: false, state, error: 'invalid_target' };

  const response = fire_at(victim.board, target);
  if (!response.ok) return { ok: false, state, error: response.error };

  const label = coord_to_label(target);
  const { outcome, ship_name } = response.result;
  const message =
    outcome === 'water'
      ? `${attacker.name} dispara a ${victim.name} en ${label}: agua.`
      : outcome === 'hit'
        ? `${attacker.name} dispara a ${victim.name} en ${label}: ¡IMPACTO!`
        : `${attacker.name} dispara a ${victim.name} en ${label}: ¡${ship_name} de ${victim.name} HUNDIDO!`;

  const eliminated = is_fleet_sunk(response.board);
  const players = state.players.map((p) => (p.id === victim.id ? { ...p, board: response.board, eliminated } : p));
  let next: versus_state = {
    ...state,
    players,
    shots: state.shots + 1,
    last_shot: { attacker_id, target_id, coord: target, outcome, ...(ship_name ? { ship_name } : {}) },
  };
  next = log(next, 'player', message, at);

  const alive = players.filter((p) => !p.eliminated);
  if (eliminated) next = log(next, 'system', `¡${victim.name} ha sido eliminado!`, at);
  if (alive.length <= 1) {
    next = { ...next, phase: 'finished', winner_id: alive[0]?.id ?? attacker.id };
    next = log(next, 'system', `¡Victoria de ${find_player(next, next.winner_id as number)?.name}! Es el último con flota.`, at);
  } else {
    next = { ...next, current: next_alive_index(players, state.current) };
  }
  return { ok: true, state: next, result: response.result, message };
}

export function describe_versus_error(error: versus_error): string {
  switch (error) {
    case 'already_shot':
      return 'Ya se disparó en esa casilla de ese tablero. Elija otra.';
    case 'out_of_bounds':
      return 'Coordenada fuera del radar.';
    case 'not_your_turn':
      return 'No es su turno.';
    case 'invalid_target':
      return 'Ese jugador no es un objetivo válido.';
    case 'finished':
      return 'La partida ya terminó.';
  }
}
