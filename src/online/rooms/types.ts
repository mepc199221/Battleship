/**
 * Tipos de la sala online. Contrato base: docs/online/CONTRATOS.md.
 * Los campos marcados «ajuste» no están aún en el contrato y se documentan en docs/online/INTEGRACION_UI_SALAS.md.
 */
import type { ship_id } from '../../engine/types';

export type room_status = 'waiting' | 'placing' | 'battle' | 'finished' | 'abandoned';
export type shot_result_kind = 'water' | 'hit' | 'sunk';
export type end_reason = 'victory' | 'abandon' | 'timeout_abandon' | 'inactive';

/** Buque tal y como viaja al servidor: id del buque y sus casillas ('A1'..'J10'). */
export interface fleet_payload_ship {
  id: ship_id;
  cells: string[];
}

export interface room_player {
  id: string;
  nickname: string;
}

export interface room_shot {
  n: number;
  shooter_id: string;
  cell: string;
  result: shot_result_kind;
  ship_id?: ship_id;
  /** Ajuste: casillas del buque hundido, visibles para ambos al hundirse. */
  sunk_cells?: string[];
}

/** Vista de la sala para un jugador (`GET /api/rooms/state`). */
export interface room_state {
  code: string;
  status: room_status;
  role: 'host' | 'guest';
  me: room_player;
  opponent: room_player | null;
  /** Ajuste: el servidor decide si el rival está conectado (latidos + Presence). */
  opponent_connected: boolean;
  /** Ajuste: instante (ISO) en que se abandona la sala si el rival sigue desconectado. */
  opponent_abandon_at: string | null;
  my_ready: boolean;
  opponent_ready: boolean;
  my_ships: fleet_payload_ship[] | null;
  turn_player_id: string | null;
  turn_deadline: string | null;
  server_time: string;
  shots: room_shot[];
  winner_id: string | null;
  end_reason: end_reason | null;
  rematch: { me: boolean; opponent: boolean };
  rematch_code: string | null;
  /** Solo tras terminar la partida. */
  opponent_ships: fleet_payload_ship[] | null;
}

export interface shoot_response {
  result: shot_result_kind;
  ship_id?: ship_id;
  sunk_cells?: string[];
  game_over?: boolean;
}

export const turn_seconds = 45;
