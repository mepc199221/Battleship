/**
 * Tipos de la sala online. Contrato base: docs/online/CONTRATOS.md.
 * Los campos marcados «ajuste» no están aún en el contrato y se documentan en docs/online/INTEGRACION_UI_SALAS.md.
 */
import type { ship_id } from '../../engine/types';

export type room_status = 'waiting' | 'placing' | 'battle' | 'finished' | 'abandoned';
export type shot_result_kind = 'water' | 'hit' | 'sunk';
export type end_reason = 'victory' | 'abandon' | 'timeout_abandon' | 'inactive';
/** Fase 3: regla de la sala. Por defecto `clasica` (sin artículos; cuenta para el ranking). `artefactos`: 1 artículo por jugador, historial aparte. */
export type room_rules = 'clasica' | 'artefactos';
/** Artículo de partida declarado (público para ambos desde `ready`). */
export interface room_loadout {
  item_id: string;
  charges_left: number;
}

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
  /** Fase 3 · Desvío: `cell` es donde cayó el misil (agua); la casilla apuntada no se revela ni se marca. */
  deflected?: true;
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
  /** Fase 3. Ausente en servidores anteriores = `clasica`. */
  rules?: room_rules;
  /** Fase 3. Artículos declarados (el mío y el del rival). */
  loadouts?: { me: room_loadout | null; opponent: room_loadout | null };
}

export interface shoot_response {
  result: shot_result_kind;
  ship_id?: ship_id;
  sunk_cells?: string[];
  game_over?: boolean;
  /** Fase 3 · Desvío: ver `room_shot.deflected`. */
  deflected?: true;
  /** Con `deflected`: cargas que le quedan al defensor. */
  deflect_charges_left?: number;
  /** Con `deflected`: casilla donde cayó (agua). */
  cell?: string;
}

/** `GET /api/rooms/info?code=`: la regla de una sala antes de unirse. */
export interface room_info {
  code: string;
  rules: room_rules;
  status: room_status;
  joinable: boolean;
}

export const turn_seconds = 45;
