import { default_min_total_shots, type match_result_record } from './types.js';

/**
 * Inserción única por sala (`UNIQUE(room_id)`): cerrar dos veces la misma sala no duplica el resultado.
 * Una revancha es otra sala, por lo tanto otro resultado.
 */
export function record_match_result(
  existing: readonly match_result_record[],
  incoming: match_result_record,
): { records: match_result_record[]; inserted: boolean } {
  if (existing.some((r) => r.room_id === incoming.room_id)) return { records: [...existing], inserted: false };
  return { records: [...existing, incoming], inserted: true };
}

/** Anti-amaño mínimo: la partida cuenta si suma al menos `min_total_shots` disparos (por defecto 5). */
export function counts_for_ranking(r: match_result_record, min_total_shots = default_min_total_shots): boolean {
  return r.winner_shots + r.loser_shots >= min_total_shots;
}
