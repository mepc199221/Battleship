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
