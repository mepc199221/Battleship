import type { ship_id, shot_outcome } from '../../../src/engine/types';

export type room_status = 'waiting' | 'placing' | 'battle' | 'finished' | 'abandoned';
export type end_reason = 'victory' | 'abandon' | 'timeout_abandon' | 'inactive';
/** Regla de la sala, fijada al crearla: «clasica» (por defecto, cuenta para el ranking) o «artefactos» (1 artículo por jugador, historial aparte). */
export type room_rules = 'clasica' | 'artefactos';
export const room_rules_validas: readonly room_rules[] = ['clasica', 'artefactos'];

/** Tiempos del contrato (milisegundos). */
export const turn_limit_ms = 45_000;
export const disconnect_abandon_ms = 120_000;
export const inactive_room_ms = 30 * 60_000;
/** Sin latido (cada 20 s) durante este tiempo se muestra «Rival desconectado». */
export const disconnected_after_ms = 45_000;

/** Fila de `rooms` con las marcas de tiempo como milisegundos epoch. */
export interface room {
  id: string;
  code: string;
  host_id: string;
  guest_id: string | null;
  invited_id: string | null;
  status: room_status;
  turn_player_id: string | null;
  turn_deadline: number | null;
  winner_id: string | null;
  created_at: number;
  finished_at: number | null;
  shot_count: number;
  host_seen_at: number | null;
  guest_seen_at: number | null;
  last_activity_at: number;
  host_rematch: boolean;
  guest_rematch: boolean;
  end_reason: end_reason | null;
  /** Código de la sala de revancha cuando ya se creó. */
  rematch_code: string | null;
  /** Regla de la sala; las filas anteriores a la migración 0014 son `clasica`. */
  rules: room_rules;
}

/** Artículo de partida declarado por un jugador: público para ambos desde `ready`. */
export interface loadout {
  item_id: string;
  /** Cargas que quedan (Desvío: 2 al declararlo). */
  charges_left: number;
}

/** Flota guardada en `room_boards.ships`: id de buque y casillas «A1»–«J10». */
export interface stored_ship {
  id: ship_id;
  cells: string[];
}
export type stored_fleet = stored_ship[];

/** Fila de `room_shots`. */
export interface shot_record {
  n: number;
  shooter_id: string;
  cell: string;
  result: shot_outcome;
  ship_id: ship_id | null;
  /** Desvío: el disparo cayó en agua en `cell` en lugar de la casilla apuntada. */
  deflected?: boolean;
  /** Solo en memoria del servidor (auditoría): casilla apuntada de un disparo desviado. No sale en eventos ni vistas. */
  aimed_cell?: string;
  /** Solo en memoria del servidor: datos de auditoría del desvío. */
  audit?: { charges_after: number; candidates: number };
}

/** Agregado completo de una sala: `rooms` + `room_boards` (solo jugadores listos) + `room_shots`. */
export interface match_state {
  room: room;
  /** Flota por jugador; solo existe la clave cuando el jugador está listo. */
  boards: Record<string, stored_fleet>;
  shots: shot_record[];
  /** Artículos declarados por jugador (solo salas «artefactos»). Ausente = ninguno. */
  loadouts?: Record<string, loadout>;
}

/** Eventos de `room:<code>`: solo información pública. */
export type room_event =
  | { type: 'player_joined'; player_id: string }
  | { type: 'player_ready'; player_id: string }
  /** Sala «artefactos»: el jugador lleva este artículo (visible para ambos antes del primer disparo). */
  | { type: 'loadout_declared'; player_id: string; item_id: string; charges_left: number }
  | { type: 'battle_started'; turn_player_id: string; turn_deadline: number }
  | {
      type: 'shot_resolved';
      n: number;
      shooter_id: string;
      cell: string;
      result: shot_outcome;
      ship_id: ship_id | null;
      /** Solo cuando el buque se hundió (visible para ambos). */
      sunk_cells?: string[];
      /** Desvío: `cell` es donde cayó el misil (agua); la casilla apuntada no se revela ni se marca. */
      deflected?: true;
      /** Con `deflected`: cargas que le quedan al defensor. */
      deflect_charges_left?: number;
    }
  | { type: 'turn_changed'; turn_player_id: string; turn_deadline: number; reason: 'shot' | 'timeout' }
  | { type: 'game_over'; winner_id: string | null; reason: end_reason }
  | { type: 'rematch_requested'; player_id: string }
  | { type: 'rematch_created'; code: string };
