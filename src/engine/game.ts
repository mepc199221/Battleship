import type { ai_learning, board, coord, difficulty, fire_error, game_state, log_entry, log_kind, shot_entry, shot_result } from './types';
import { coord_to_label, fire_at, is_fleet_sunk } from './board';
import { choose_enemy_shot } from './enemy_ai';
import { create_rng } from './rng';

export interface create_game_options {
  country_name: string;
  difficulty: difficulty;
  player_board: board;
  enemy_board: board;
  rng_seed: number;
  at: number;
  learning?: ai_learning | null;
}

export function append_log(state: game_state, kind: log_kind, text: string, at: number): game_state {
  const entry: log_entry = { id: state.log.length + 1, at, kind, text };
  return { ...state, log: [...state.log, entry] };
}

function add_shot(state: game_state, by: shot_entry['by'], result: shot_result): shot_entry[] {
  const entry: shot_entry = { n: state.shots_history.length + 1, by, label: result.label, outcome: result.outcome };
  if (result.ship_name) entry.ship_name = result.ship_name;
  return [...state.shots_history, entry];
}

export function create_game(options: create_game_options): game_state {
  const initial: game_state = {
    phase: 'battle',
    turn: 'player',
    country_name: options.country_name,
    difficulty: options.difficulty,
    player_board: options.player_board,
    enemy_board: options.enemy_board,
    rng_seed: options.rng_seed,
    log: [],
    started_at: options.at,
    shots_history: [],
    learning: options.learning ?? null,
  };
  return append_log(initial, 'system', `Flota desplegada. Operación contra ${options.country_name} iniciada. Esperando órdenes, General.`, options.at);
}

export function describe_player_shot(result: shot_result): { log: string; speech: string } {
  switch (result.outcome) {
    case 'water':
      return { log: `Misil en ${result.label}: agua.`, speech: `Negativo, agua en ${result.label}` };
    case 'hit':
      return { log: `Misil en ${result.label}: ¡IMPACTO! (${result.ship_name})`, speech: `Impacto confirmado en ${result.label}` };
    case 'sunk':
      return {
        log: `Misil en ${result.label}: ¡${result.ship_name} enemigo HUNDIDO!`,
        speech: `Impacto confirmado en ${result.label}. Barco enemigo hundido: ${result.ship_name}`,
      };
  }
}

export function describe_enemy_shot(country_name: string, result: shot_result): { log: string; speech: string } {
  switch (result.outcome) {
    case 'water':
      return { log: `${country_name} dispara a ${result.label}: agua.`, speech: `El enemigo falló en ${result.label}` };
    case 'hit':
      return { log: `${country_name} dispara a ${result.label}: impacto en nuestro ${result.ship_name}.`, speech: `Alerta, nos han alcanzado en ${result.label}` };
    case 'sunk':
      return { log: `${country_name} dispara a ${result.label}: perdimos el ${result.ship_name}.`, speech: `Alerta, perdimos el ${result.ship_name}` };
  }
}

export type player_shot_outcome =
  | { ok: true; state: game_state; result: shot_result; message: { log: string; speech: string } }
  | { ok: false; state: game_state; error: fire_error | 'not_your_turn' };

export function apply_player_shot(state: game_state, target: coord, at: number): player_shot_outcome {
  if (state.phase !== 'battle' || state.turn !== 'player') return { ok: false, state, error: 'not_your_turn' };
  const response = fire_at(state.enemy_board, target);
  if (!response.ok) return { ok: false, state, error: response.error };

  const message = describe_player_shot(response.result);
  let next: game_state = { ...state, enemy_board: response.board, turn: 'enemy', shots_history: add_shot(state, 'player', response.result) };
  next = append_log(next, 'player', message.log, at);
  if (is_fleet_sunk(response.board)) {
    next = { ...next, phase: 'victory' };
    next = append_log(next, 'system', `¡Victoria! La flota de ${state.country_name} ha sido destruida.`, at);
  }
  return { ok: true, state: next, result: response.result, message };
}

export type enemy_shot_outcome =
  | { ok: true; state: game_state; result: shot_result; message: { log: string; speech: string } }
  | { ok: false; state: game_state };

export function apply_enemy_shot(state: game_state, at: number): enemy_shot_outcome {
  if (state.phase !== 'battle' || state.turn !== 'enemy') return { ok: false, state };
  const rng = create_rng(state.rng_seed);
  const target = choose_enemy_shot(state.player_board, state.difficulty, rng, state.learning);
  const response = fire_at(state.player_board, target);
  if (!response.ok) return { ok: false, state };

  const message = describe_enemy_shot(state.country_name, response.result);
  let next: game_state = {
    ...state,
    player_board: response.board,
    turn: 'player',
    rng_seed: rng.state(),
    shots_history: add_shot(state, 'enemy', response.result),
  };
  next = append_log(next, 'enemy', message.log, at);
  if (is_fleet_sunk(response.board)) {
    next = { ...next, phase: 'defeat' };
    next = append_log(next, 'system', 'Derrota. Nuestra flota ha sido hundida.', at);
  }
  return { ok: true, state: next, result: response.result, message };
}

export function describe_fire_error(error: fire_error | 'not_your_turn', target?: coord): string {
  const label = target ? coord_to_label(target) : 'esa posición';
  switch (error) {
    case 'already_shot':
      return `Ya disparamos en ${label}, General. Elija otro objetivo.`;
    case 'out_of_bounds':
      return 'Coordenada fuera del radar.';
    case 'not_your_turn':
      return 'Espere, General: el enemigo está maniobrando.';
  }
}
