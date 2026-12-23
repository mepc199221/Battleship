import type { board, ship_id } from '../../engine/types';
import { coord_to_label, label_to_coord } from '../../engine/board';
import { fleet_specs } from '../../engine/fleet';
import type { fleet_payload_ship } from './types';

/** Flota local → carga de `POST /api/rooms/ready`. */
export function board_to_ships(b: board): fleet_payload_ship[] {
  return b.ships.map((s) => ({ id: s.id, cells: s.cells.map(coord_to_label) }));
}

/** Carga del servidor → tablero del motor (sin disparos). Descarta buques o casillas que no entiende. */
export function ships_to_board(ships: fleet_payload_ship[] | null | undefined, shots: board['shots'] = {}): board {
  const result: board = { ships: [], shots };
  for (const s of ships ?? []) {
    const spec = fleet_specs.find((f) => f.id === (s.id as ship_id));
    const cells = s.cells.map(label_to_coord);
    if (!spec || cells.some((c) => c === null)) continue;
    result.ships.push({ id: spec.id, name_es: spec.name_es, length: spec.length, cells: cells as NonNullable<(typeof cells)[number]>[] });
  }
  return result;
}
