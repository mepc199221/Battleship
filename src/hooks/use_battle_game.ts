import { useCallback, useEffect, useRef, useState } from 'react';
import type { board, coord, difficulty, game_state, log_kind } from '../engine/types';
import { create_fixed_fleet, create_learned_fleet, create_random_fleet } from '../engine/fleet';
import { confianza_ia, crear_aprendizaje_ia, prior_defensa, type memoria } from '../engine/memory';
import { append_log, apply_enemy_shot, apply_player_shot, create_game, describe_fire_error } from '../engine/game';
import { create_rng, random_seed } from '../engine/rng';
import { activate_salvo, describe_activate_error } from '../engine/power_ups';
import { get_enemy_delay_ms, is_test_mode, test_mode_seed } from '../services/test_mode';
import { speak_es } from '../services/radio_speech';
import {
  play_defeat,
  play_hit,
  play_powerup,
  play_alarm,
  play_enemy_fire,
  play_fire_shot,
  play_radar_ping,
  play_splash,
  play_sunk,
  play_victory,
} from '../services/sound_engine';
import type { shot_outcome } from '../engine/types';

export interface start_game_options {
  country_name: string;
  difficulty: difficulty;
  player_board: board;
  /** Memoria de partidas anteriores (null = la IA juega sin experiencia). */
  memoria?: memoria | null;
  /** Ráfagas con las que empieza el jugador (ganadas en partidas anteriores). */
  starting_salvos?: number;
  /** Práctica con artículos poseídos (no se consumen; la memoria de la IA no aprende de la partida). */
  practice_items?: readonly string[];
}

function play_outcome_sound(outcome: shot_outcome): void {
  if (outcome === 'water') play_splash();
  else if (outcome === 'hit') play_hit();
  else play_sunk();
}

/**
 * Orquesta una partida: estado (puro, del motor), turnos del enemigo con retardo,
 * y efectos secundarios (sonido y voz de radio).
 */
export interface restored_battle {
  game: game_state;
  last_shots: { player: coord | null; enemy: coord | null };
}

/** `restored`: partida recuperada tras recargar la página; solo cuenta en el primer montaje. */
export function use_battle_game(restored?: restored_battle | null) {
  const [game, set_game] = useState<game_state | null>(restored?.game ?? null);
  const game_ref = useRef<game_state | null>(restored?.game ?? null);
  const [last_shots, set_last_shots] = useState<{ player: coord | null; enemy: coord | null }>(restored?.last_shots ?? { player: null, enemy: null });

  const commit = useCallback((next: game_state | null) => {
    game_ref.current = next;
    set_game(next);
  }, []);

  const start_game = useCallback(
    (options: start_game_options) => {
      const test = is_test_mode();
      const rng = create_rng(test ? test_mode_seed : random_seed());
      const shot_heat = options.memoria ? prior_defensa(options.memoria) : null;
      const enemy_board = test
        ? create_fixed_fleet()
        : options.memoria && shot_heat ? create_learned_fleet(rng, shot_heat, confianza_ia(options.memoria)) : create_random_fleet(rng);
      commit(
        create_game({
          country_name: options.country_name,
          difficulty: options.difficulty,
          player_board: options.player_board,
          enemy_board,
          rng_seed: rng.state(),
          at: Date.now(),
          learning: crear_aprendizaje_ia(options.memoria ?? null),
          starting_salvos: options.starting_salvos ?? 0,
          ...(options.practice_items?.length ? { practice_items: options.practice_items } : {}),
        }),
      );
      play_radar_ping();
    },
    [commit],
  );

  const reset = useCallback(() => {
    commit(null);
    set_last_shots({ player: null, enemy: null });
  }, [commit]);

  const log_message = useCallback(
    (kind: log_kind, text: string) => {
      const current = game_ref.current;
      if (!current) return;
      commit(append_log(current, kind, text, Date.now()));
    },
    [commit],
  );

  /** Dispara un misil del jugador. Devuelve true si el disparo se ejecutó. */
  const fire = useCallback(
    (target: coord): boolean => {
      const current = game_ref.current;
      if (!current) return false;
      const outcome = apply_player_shot(current, target, Date.now());
      if (!outcome.ok) {
        const text = describe_fire_error(outcome.error, target);
        commit(append_log(current, 'system', text, Date.now()));
        speak_es(text);
        return false;
      }
      commit(outcome.state);
      set_last_shots((prev) => ({ ...prev, player: target }));
      play_fire_shot();
      play_outcome_sound(outcome.result.outcome);
      speak_es(outcome.state.phase === 'victory' ? `${outcome.message.speech}. ¡Victoria, General!` : outcome.message.speech);
      if (outcome.state.phase === 'victory') setTimeout(play_victory, 900);
      if (outcome.rewards.length > 0) {
        setTimeout(play_powerup, 700);
        setTimeout(() => speak_es('Ráfaga obtenida, General.'), 1800);
      }
      return true;
    },
    [commit],
  );

  /** Activa una ráfaga (3 disparos seguidos). Devuelve true si se activó. */
  const use_salvo = useCallback((): boolean => {
    const current = game_ref.current;
    if (!current) return false;
    const result = activate_salvo(current, Date.now());
    if (!result.ok) {
      const text = describe_activate_error(result.error);
      commit(append_log(current, 'system', text, Date.now()));
      speak_es(text);
      return false;
    }
    commit(result.state);
    play_powerup();
    speak_es('Ráfaga activada. Tres disparos seguidos, General.');
    return true;
  }, [commit]);

  // Turno automático del enemigo.
  const phase = game?.phase;
  const turn = game?.turn;
  useEffect(() => {
    if (phase !== 'battle' || turn !== 'enemy') return;
    const timer = setTimeout(() => {
      const current = game_ref.current;
      if (!current) return;
      const outcome = apply_enemy_shot(current, Date.now());
      if (!outcome.ok) return;
      commit(outcome.state);
      set_last_shots((prev) => ({ ...prev, enemy: outcome.result.coord }));
      play_enemy_fire();
      if (outcome.result.outcome !== 'water') play_alarm();
      play_outcome_sound(outcome.result.outcome);
      speak_es(outcome.state.phase === 'defeat' ? `${outcome.message.speech}. Hemos perdido la batalla.` : outcome.message.speech);
      if (outcome.state.phase === 'defeat') setTimeout(play_defeat, 900);
    }, get_enemy_delay_ms());
    return () => clearTimeout(timer);
  }, [phase, turn, commit]);

  return { game, last_shots, start_game, reset, fire, log_message, use_salvo };
}
