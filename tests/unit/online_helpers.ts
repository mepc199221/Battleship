import { coord_to_label } from '../../src/engine/board';
import { create_fixed_fleet, create_fixed_player_fleet } from '../../src/engine/fleet';
import { create_rng } from '../../src/engine/rng';
import type { board } from '../../src/engine/types';
import type { transition } from '../../api/_lib/rooms/room_state';
import { create_room, join_room, submit_fleet } from '../../api/_lib/rooms/room_state';
import type { match_state, stored_fleet } from '../../api/_lib/rooms/types';

export const host = 'host-1';
export const guest = 'guest-1';
export const t0 = 1_700_000_000_000;

export const to_stored = (b: board): stored_fleet => b.ships.map((s) => ({ id: s.id, cells: s.cells.map(coord_to_label) }));
/** A1-E1, A3-D3, A5-C5, A7-C7, A9-B9. */
export const fleet_a = (): stored_fleet => to_stored(create_fixed_fleet());
/** Columnas F-J en vertical. */
export const fleet_b = (): stored_fleet => to_stored(create_fixed_player_fleet());
export const cells_of = (f: stored_fleet): string[] => f.flatMap((s) => s.cells);

export function must(t: transition): { state: match_state; events: transition['events']; created?: match_state } {
  if (!t.ok) throw new Error(`Se esperaba éxito y fue ${t.error.code}`);
  return t;
}

export function placing_room(seed = 1): match_state {
  const rng = create_rng(seed);
  const m = create_room({ id: 'room-1', host_id: host, now: t0, rng });
  return must(join_room(m, guest, t0 + 1_000)).state;
}

/** Sala en `battle`; el turno inicial sale del sorteo con `seed`. Host usa fleet_a, invitado fleet_b. */
export function battle_room(seed = 1, now = t0 + 10_000): match_state {
  const rng = create_rng(seed);
  let m = placing_room(seed);
  m = must(submit_fleet(m, host, fleet_a(), now, rng)).state;
  m = must(submit_fleet(m, guest, fleet_b(), now, rng)).state;
  return m;
}

export const other = (id: string): string => (id === host ? guest : host);
