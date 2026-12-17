import type { game_state, power_ups_state } from './types';
import { append_log } from './game_log';

/**
 * Potenciadores del jugador (el enemigo no los usa).
 *
 * Ráfaga: al activarla, el turno permite `salvo_size` disparos seguidos antes de que responda el enemigo.
 * Se gana en partida (hundir un buque, racha de aciertos) y entre partidas (victorias).
 */
export const salvo_size = 3;
/** Máximo de ráfagas que se pueden guardar. */
export const max_salvo_stock = 3;
/** Aciertos seguidos que dan una ráfaga. */
export const streak_for_reward = 3;
/** Ráfagas que se llevan a la siguiente partida: victoria / victoria sin perder ningún buque. */
export const win_carryover = 1;
export const flawless_carryover = 2;

export function create_power_ups(starting_salvos = 0): power_ups_state {
  return { salvo: Math.min(max_salvo_stock, Math.max(0, Math.floor(starting_salvos))), shots_left: 1, salvo_active: false, streak: 0, earned: 0 };
}

export type activate_error = 'not_your_turn' | 'none_left' | 'already_active';

export type activate_result = { ok: true; state: game_state } | { ok: false; error: activate_error };

/** Consume una ráfaga: el jugador tendrá `salvo_size` disparos en este turno. */
export function activate_salvo(state: game_state, at: number): activate_result {
  if (state.phase !== 'battle' || state.turn !== 'player') return { ok: false, error: 'not_your_turn' };
  const p = state.power_ups;
  if (p.salvo_active) return { ok: false, error: 'already_active' };
  if (p.salvo <= 0) return { ok: false, error: 'none_left' };
  const next: game_state = { ...state, power_ups: { ...p, salvo: p.salvo - 1, shots_left: salvo_size, salvo_active: true } };
  return { ok: true, state: append_log(next, 'system', `¡Ráfaga activada! ${salvo_size} disparos seguidos, General.`, at) };
}

export function describe_activate_error(error: activate_error): string {
  switch (error) {
    case 'not_your_turn':
      return 'Espere su turno, General.';
    case 'none_left':
      return 'No quedan ráfagas en el arsenal, General.';
    case 'already_active':
      return 'La ráfaga ya está activa.';
  }
}

/** Ráfagas que gana el jugador al terminar una partida (para la siguiente). */
export function carryover_reward(result: 'victory' | 'defeat', fleet_intact: boolean): number {
  if (result !== 'victory') return 0;
  return fleet_intact ? flawless_carryover : win_carryover;
}
