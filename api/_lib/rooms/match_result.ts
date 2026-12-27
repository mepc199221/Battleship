import type { match_result_record } from '../ranking/types';
import { opponent_of } from './room_state.js';
import type { match_state } from './types';

const is_hit = (r: string): boolean => r === 'hit' || r === 'sunk';

/**
 * Resultado a guardar en `match_results` al cerrar una partida (victoria o abandono).
 * Devuelve null si la sala no terminó o no tuvo ganador (p. ej. sala inactiva).
 */
export function build_match_result(m: match_state): match_result_record | null {
  const r = m.room;
  if ((r.status !== 'finished' && r.status !== 'abandoned') || !r.winner_id || r.finished_at === null) return null;
  const loser_id = opponent_of(r, r.winner_id);
  if (!loser_id) return null;
  const mine = (id: string) => m.shots.filter((s) => s.shooter_id === id);
  return {
    room_id: r.id,
    winner_id: r.winner_id,
    loser_id,
    winner_shots: mine(r.winner_id).length,
    loser_shots: mine(loser_id).length,
    winner_hits: mine(r.winner_id).filter((s) => is_hit(s.result)).length,
    loser_hits: mine(loser_id).filter((s) => is_hit(s.result)).length,
    finished_at: r.finished_at,
  };
}
