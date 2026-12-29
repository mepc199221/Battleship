export const board_size = 10;
export const column_letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'] as const;

export interface coord {
  row: number; // 0-9  (fila 1-10)
  col: number; // 0-9  (columna A-J)
}

export type ship_id = 'carrier' | 'battleship' | 'cruiser' | 'submarine' | 'destroyer';
export type orientation = 'horizontal' | 'vertical';

export interface ship_spec {
  id: ship_id;
  name_es: string;
  length: number;
}

export interface ship {
  id: ship_id;
  name_es: string;
  length: number;
  cells: coord[];
}

export type shot_mark = 'water' | 'hit';

export interface board {
  ships: ship[];
  /** Disparos recibidos por este tablero, indexados por `coord_key`. */
  shots: Record<string, shot_mark>;
}

/** Lo que un jugador ve de una celda. */
export type cell_view = 'unknown' | 'water' | 'hit' | 'sunk' | 'ship';

export type shot_outcome = 'water' | 'hit' | 'sunk';

export interface shot_result {
  coord: coord;
  label: string;
  outcome: shot_outcome;
  ship_name?: string;
  sunk_cells?: coord[];
}

export type fire_error = 'out_of_bounds' | 'already_shot';

export type fire_response =
  | { ok: true; board: board; result: shot_result }
  | { ok: false; board: board; error: fire_error };

export type difficulty = 1 | 2 | 3;

export type game_phase = 'battle' | 'victory' | 'defeat';
export type turn_owner = 'player' | 'enemy';

export type log_kind = 'system' | 'voice' | 'player' | 'enemy';

export interface log_entry {
  id: number;
  at: number; // epoch ms
  kind: log_kind;
  text: string;
}

export interface shot_entry {
  n: number;
  by: turn_owner;
  label: string;
  outcome: shot_outcome;
  ship_name?: string;
  /** Desvío: el misil del enemigo cayó en agua en `label` en lugar de la casilla apuntada. */
  deflected?: boolean;
}

/** Conocimiento aprendido de partidas anteriores que usa la IA enemiga. */
export interface ai_learning {
  /** Por celda (fila*10+col), 0-1: dónde suele colocar sus barcos el jugador. */
  attack_prior: number[];
  /** 0-1: cuánto se fía la IA de lo aprendido (crece con el número de partidas). */
  confidence: number;
}

/** Potenciadores del jugador durante la partida. */
export interface power_ups_state {
  /** Ráfagas disponibles en el arsenal. */
  salvo: number;
  /** Disparos que le quedan al jugador en este turno (1 normal; más con una ráfaga activa). */
  shots_left: number;
  salvo_active: boolean;
  /** Aciertos seguidos actuales (se reinicia al fallar). */
  streak: number;
  /** Ráfagas ganadas en esta partida. */
  earned: number;
}

export interface game_state {
  phase: game_phase;
  turn: turn_owner;
  country_name: string;
  difficulty: difficulty;
  /** Flota del jugador (recibe los disparos del enemigo). */
  player_board: board;
  /** Flota enemiga (recibe los disparos del jugador). */
  enemy_board: board;
  rng_seed: number;
  log: log_entry[];
  started_at: number;
  shots_history: shot_entry[];
  learning: ai_learning | null;
  power_ups: power_ups_state;
  /**
   * Práctica con artículos (Fase 3, solo contra la computadora): los artículos se usan SIN consumirlos del inventario, sin premios y la
   * memoria de la IA no aprende de la partida. Ausente = partida normal.
   */
  practice?: { desvio_charges: number } | null;
}
