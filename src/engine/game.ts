import type { ai_learning, board, coord, difficulty, fire_error, game_state, shot_entry, shot_result } from './types';
import { coord_to_label, fire_at, is_fleet_sunk, label_to_coord } from './board';
import { choose_enemy_shot } from './enemy_ai';
import { create_rng } from './rng';
import { append_log } from './game_log';
import { cargas_desvio, id_desvio, resolver_desvio } from './artefactos/desvio';
import { create_power_ups, max_salvo_stock, streak_for_reward } from './power_ups';

export interface create_game_options {
  country_name: string;
  difficulty: difficulty;
  player_board: board;
  enemy_board: board;
  rng_seed: number;
  at: number;
  learning?: ai_learning | null;
  /** Ráfagas con las que empieza el jugador (ganadas en partidas anteriores). */
  starting_salvos?: number;
  /** Práctica contra la computadora: ids de artículos a usar sin consumirlos (hoy solo `desvio`). Activa la marca de práctica. */
  practice_items?: readonly string[];
}

export { append_log };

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
    power_ups: create_power_ups(options.starting_salvos),
    ...(options.practice_items?.length ? { practice: { desvio_charges: options.practice_items.includes(id_desvio) ? cargas_desvio : 0 } } : {}),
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
  | { ok: true; state: game_state; result: shot_result; message: { log: string; speech: string }; rewards: string[] }
  | { ok: false; state: game_state; error: fire_error | 'not_your_turn' };

export function apply_player_shot(state: game_state, target: coord, at: number): player_shot_outcome {
  if (state.phase !== 'battle' || state.turn !== 'player') return { ok: false, state, error: 'not_your_turn' };
  const response = fire_at(state.enemy_board, target);
  if (!response.ok) return { ok: false, state, error: response.error };

  const message = describe_player_shot(response.result);
  const victory = is_fleet_sunk(response.board);

  // Recompensas: hundir un buque y encadenar aciertos dan ráfagas (hasta el máximo del arsenal).
  const hit = response.result.outcome !== 'water';
  const streak = hit ? state.power_ups.streak + 1 : 0;
  const rewards: string[] = [];
  if (response.result.outcome === 'sunk') rewards.push(`hundir el ${response.result.ship_name}`);
  const streak_reward = streak >= streak_for_reward;
  if (streak_reward) rewards.push(`${streak_for_reward} aciertos seguidos`);
  const room = max_salvo_stock - state.power_ups.salvo;
  const granted = victory ? 0 : Math.min(room, rewards.length);

  const shots_left = state.power_ups.shots_left - 1;
  const keep_turn = !victory && shots_left > 0;
  let next: game_state = {
    ...state,
    enemy_board: response.board,
    turn: keep_turn ? 'player' : 'enemy',
    shots_history: add_shot(state, 'player', response.result),
    power_ups: {
      salvo: state.power_ups.salvo + granted,
      shots_left: keep_turn ? shots_left : 1,
      salvo_active: keep_turn ? state.power_ups.salvo_active : false,
      streak: streak_reward ? 0 : streak,
      earned: state.power_ups.earned + granted,
    },
  };
  next = append_log(next, 'player', message.log, at);
  if (granted > 0) next = append_log(next, 'system', `¡Recompensa! +${granted} ráfaga${granted > 1 ? 's' : ''} por ${rewards.slice(0, granted).join(' y ')}.`, at);
  else if (rewards.length > 0 && !victory) next = append_log(next, 'system', 'Arsenal de ráfagas lleno.', at);
  if (keep_turn) next = append_log(next, 'system', `Ráfaga: ${shots_left} disparo${shots_left > 1 ? 's' : ''} más.`, at);
  if (victory) {
    next = { ...next, phase: 'victory' };
    next = append_log(next, 'system', `¡Victoria! La flota de ${state.country_name} ha sido destruida.`, at);
  }
  return { ok: true, state: next, result: response.result, message, rewards: rewards.slice(0, granted) };
}

export type enemy_shot_outcome =
  | { ok: true; state: game_state; result: shot_result; message: { log: string; speech: string }; deflected?: boolean; aimed?: coord }
  | { ok: false; state: game_state };

export function apply_enemy_shot(state: game_state, at: number): enemy_shot_outcome {
  if (state.phase !== 'battle' || state.turn !== 'enemy') return { ok: false, state };
  const rng = create_rng(state.rng_seed);
  const aimed = choose_enemy_shot(state.player_board, state.difficulty, rng, state.learning);
  let target = aimed;
  let deflected = false;
  let charges = state.practice?.desvio_charges ?? 0;
  if (charges > 0) {
    // Desvío (práctica): se evalúa por disparo; las casillas ya disparadas por la IA (incluidas las de esta ráfaga) quedan excluidas.
    const d = resolver_desvio({
      apuntada: coord_to_label(aimed),
      casillas_buque: state.player_board.ships.flatMap((s) => s.cells.map(coord_to_label)),
      casillas_disparadas: Object.keys(state.player_board.shots).map((k) => {
        const [row, col] = k.split(',').map(Number);
        return coord_to_label({ row, col });
      }),
      cargas: charges,
      rng,
    });
    if (d.desviado) {
      target = label_to_coord(d.cae_en)!;
      deflected = true;
      charges = d.cargas;
    }
  }
  const response = fire_at(state.player_board, target);
  if (!response.ok) return { ok: false, state };

  const message = describe_enemy_shot(state.country_name, response.result);
  let next: game_state = {
    ...state,
    player_board: response.board,
    turn: 'player',
    power_ups: { ...state.power_ups, shots_left: 1, salvo_active: false },
    rng_seed: rng.state(),
    shots_history: add_shot(state, 'enemy', response.result),
    ...(state.practice ? { practice: { desvio_charges: charges } } : {}),
  };
  if (deflected) {
    next = { ...next, shots_history: next.shots_history.map((e, i, a) => (i === a.length - 1 ? { ...e, deflected: true } : e)) };
    message.log = `¡Desvío! El misil de ${state.country_name} apuntaba a ${coord_to_label(aimed)} y cayó en ${response.result.label}: agua (quedan ${charges}).`;
    message.speech = `Desvío activado. El misil cayó en el agua. Quedan ${charges}`;
  }
  next = append_log(next, 'enemy', message.log, at);
  if (is_fleet_sunk(response.board)) {
    next = { ...next, phase: 'defeat' };
    next = append_log(next, 'system', 'Derrota. Nuestra flota ha sido hundida.', at);
  }
  return { ok: true, state: next, result: response.result, message, ...(deflected ? { deflected, aimed } : {}) };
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
