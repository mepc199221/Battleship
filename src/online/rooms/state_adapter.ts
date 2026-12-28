/**
 * Adaptador de `GET /api/rooms/state` real (`player_view` + `server_now` + `fleets`, ver `api/_lib/rooms/room_state.ts`)
 * a la `room_state` que consume la interfaz. El servidor simulado ya devuelve `room_state` y pasa sin cambios.
 * Diferencias que cubre: ids en vez de apodos, instantes en milisegundos (no ISO), disparos separados en
 * `shots_fired`/`shots_received` sin `shooter_id`, `sunk_enemy`, `rematch {you, opponent, code}` y flotas en `fleets`.
 */
import type { fleet_payload_ship, room_loadout, room_rules, room_shot, room_state, room_status } from './types';

interface shot_view {
  n: number;
  cell: string;
  result: 'water' | 'hit' | 'sunk';
  ship_id?: string | null;
  deflected?: true;
}

/** Forma real de la respuesta (subconjunto que usa la interfaz). */
export interface real_state {
  code: string;
  status: room_status;
  you_id: string;
  opponent_id: string | null;
  turn_player_id: string | null;
  turn_deadline: number | null;
  winner_id: string | null;
  end_reason: room_state['end_reason'];
  you_ready: boolean;
  opponent_ready: boolean;
  own_fleet: fleet_payload_ship[] | null;
  shots_received: shot_view[];
  shots_fired: shot_view[];
  sunk_enemy: Array<{ ship_id: string; cells: string[] }>;
  opponent_disconnected: boolean;
  opponent_abandon_in_s: number | null;
  rematch: { you: boolean; opponent: boolean; code: string | null };
  server_now: number;
  fleets?: { own: fleet_payload_ship[] | null; opponent: fleet_payload_ship[] | null };
  rules?: room_rules;
  loadouts?: { you: room_loadout | null; opponent: room_loadout | null };
}

export interface adapter_context {
  /** Apodo propio (de la sesión). */
  me_nickname?: string;
  /** Apodo de otro jugador si se conoce (lista de amigos); si no, «Rival». */
  nickname_of?: (user_id: string) => string | undefined;
}

export function is_real_state(raw: unknown): raw is real_state {
  return typeof raw === 'object' && raw !== null && 'you_id' in raw && 'shots_fired' in raw;
}

const iso = (ms: number | null): string | null => (ms === null ? null : new Date(ms).toISOString());

export function adapt_state(raw: unknown, context: adapter_context = {}): room_state {
  if (!is_real_state(raw)) return raw as room_state;
  const own = raw.own_fleet ?? raw.fleets?.own ?? null;
  const opponent_id = raw.opponent_id;
  const sunk_of = (list: Array<{ id?: string; ship_id?: string; cells: string[] }> | null | undefined, id?: string | null) =>
    id ? list?.find((s) => (s.id ?? s.ship_id) === id)?.cells : undefined;

  const mine: room_shot[] = raw.shots_fired.map((s) => ({
    n: s.n,
    shooter_id: raw.you_id,
    cell: s.cell,
    result: s.result,
    ...(s.ship_id ? { ship_id: s.ship_id as room_shot['ship_id'] } : {}),
    ...(s.deflected ? { deflected: true as const } : {}),
    ...(s.result === 'sunk' ? { sunk_cells: sunk_of(raw.sunk_enemy, s.ship_id) ?? sunk_of(raw.fleets?.opponent, s.ship_id) } : {}),
  }));
  const theirs: room_shot[] = raw.shots_received.map((s) => ({
    n: s.n,
    shooter_id: opponent_id ?? 'rival',
    cell: s.cell,
    result: s.result,
    ...(s.ship_id ? { ship_id: s.ship_id as room_shot['ship_id'] } : {}),
    ...(s.deflected ? { deflected: true as const } : {}),
    ...(s.result === 'sunk' ? { sunk_cells: sunk_of(own, s.ship_id) } : {}),
  }));

  return {
    code: raw.code,
    status: raw.status,
    role: 'host', // el servidor no lo expone y la interfaz no lo usa
    me: { id: raw.you_id, nickname: context.me_nickname ?? 'Usted' },
    opponent: opponent_id ? { id: opponent_id, nickname: context.nickname_of?.(opponent_id) ?? 'Rival' } : null,
    opponent_connected: !raw.opponent_disconnected,
    opponent_abandon_at: raw.opponent_abandon_in_s === null ? null : new Date(raw.server_now + raw.opponent_abandon_in_s * 1000).toISOString(),
    my_ready: raw.you_ready,
    opponent_ready: raw.opponent_ready,
    my_ships: own,
    turn_player_id: raw.turn_player_id,
    turn_deadline: iso(raw.turn_deadline),
    server_time: new Date(raw.server_now).toISOString(),
    shots: [...mine, ...theirs].sort((a, b) => a.n - b.n),
    winner_id: raw.winner_id,
    end_reason: raw.end_reason,
    rematch: { me: raw.rematch.you, opponent: raw.rematch.opponent },
    rematch_code: raw.rematch.code,
    opponent_ships: raw.fleets?.opponent ?? null,
    rules: raw.rules ?? 'clasica',
    loadouts: { me: raw.loadouts?.you ?? null, opponent: raw.loadouts?.opponent ?? null },
  };
}
