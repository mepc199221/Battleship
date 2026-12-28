/** Tipos de ranking e historial. Endpoints en docs/online/CONTRATOS.md: GET /api/ranking, /api/matches, /api/matches/export. */

export interface ranking_row {
  user_id: string;
  nickname: string;
  general_seed: string;
  wins: number;
  losses: number;
  /** Porcentaje 0-100 (impactos entre disparos). */
  accuracy: number;
  is_self?: boolean;
}

export interface ranking_response {
  rows: ranking_row[];
}

/** Ranking global del modo historia (GET /api/historia/ranking): todos los jugadores registrados. */
export interface ranking_global_entry {
  rank: number;
  nickname: string;
  puntos_totales: number;
  estrellas_totales: number;
  conquistados: number;
  is_me: boolean;
}

export interface ranking_global_me {
  rank: number;
  puntos_totales: number;
  estrellas_totales: number;
  conquistados: number;
}

export interface ranking_global_response {
  /** Top 20 (o los que haya). */
  entries: ranking_global_entry[];
  /** Mi puesto aunque quede fuera del top; null si aún no he conquistado nada. */
  me: ranking_global_me | null;
  total_jugadores: number;
}

export interface match_item {
  /** Id de la partida = id de la sala (el que recibe la exportación). */
  id: string;
  opponent_id: string;
  opponent_nickname: string;
  result: 'win' | 'loss';
  shots: number;
  hits: number;
  /** Porcentaje 0-100 con un decimal. */
  accuracy: number;
  finished_at: string;
}

export interface matches_response {
  matches: match_item[];
  next_cursor: string | null;
}

export interface match_export {
  filename: string;
  markdown: string;
}
