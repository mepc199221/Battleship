/** Fila de `match_results` (contrato) con los impactos de cada jugador añadidos por `online-ranking-simple`. */
export interface match_result_record {
  room_id: string;
  winner_id: string;
  loser_id: string;
  winner_shots: number;
  loser_shots: number;
  winner_hits: number;
  loser_hits: number;
  /** ms epoch. */
  finished_at: number;
}

/** Umbral anti-amaño (configurable): partidas con menos disparos totales no cuentan para el ranking. */
export const default_min_total_shots = 5;
