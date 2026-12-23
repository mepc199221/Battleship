/** Tipos de ranking e historial. Endpoints en docs/online/CONTRATOS.md: GET /api/ranking, /api/matches, /api/matches/export. */

export interface ranking_row {
  user_id: string;
  nickname: string;
  general_seed: string;
  wins: number;
  losses: number;
  /** Porcentaje 0-100 (impactos entre disparos). */
  accuracy: number;
  /** Fila propia; si falta, se deduce con `my_user_id`. */
  is_self?: boolean;
}

export interface ranking_response {
  rows: ranking_row[];
}

export interface match_item {
  id: string;
  opponent_nickname: string;
  result: 'win' | 'loss';
  shots: number;
  hits: number;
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
