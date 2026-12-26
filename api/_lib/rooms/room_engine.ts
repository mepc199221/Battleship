/**
 * Núcleo de juego del servidor: valida flotas y resuelve disparos reutilizando `src/engine/`.
 * Puro y determinista; no conoce Supabase ni la red.
 */
import { can_place_ship, coord_to_label, create_empty_board, fire_at, is_fleet_sunk, label_to_coord, place_ship, ship_cells_for } from '../../../src/engine/board.js';
import { fleet_specs } from '../../../src/engine/fleet.js';
import type { board, coord, orientation, ship_id, shot_outcome } from '../../../src/engine/types';
import { fail, ok, type result } from '../errors.js';
import type { shot_record, stored_fleet } from './types';

const canonical_cell = /^[A-J](10|[1-9])$/;

/** Normaliza «b4» / « B4 » a «B4»; null si no es una casilla A1–J10. */
export function normalize_cell(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const c = label_to_coord(raw);
  return c ? coord_to_label(c) : null;
}

function parse_canonical(cell: unknown): coord | null {
  if (typeof cell !== 'string' || !canonical_cell.test(cell)) return null;
  return label_to_coord(cell);
}

/**
 * Valida una flota recibida: exactamente los 5 buques de `fleet_specs` (5, 4, 3, 3, 2),
 * cada uno en línea recta y contiguo, dentro de 10×10 y sin solaparse. Devuelve la flota
 * canónica (orden de `fleet_specs`, casillas ordenadas) o `invalid_fleet`.
 */
export function validate_fleet(input: unknown): result<stored_fleet> {
  if (!Array.isArray(input) || input.length !== fleet_specs.length) return fail('invalid_fleet');
  const by_id = new Map<string, unknown>();
  for (const item of input) {
    if (typeof item !== 'object' || item === null) return fail('invalid_fleet');
    const id = (item as { id?: unknown }).id;
    if (typeof id !== 'string' || by_id.has(id)) return fail('invalid_fleet');
    by_id.set(id, item);
  }

  let b: board = create_empty_board();
  const stored: stored_fleet = [];
  for (const spec of fleet_specs) {
    const item = by_id.get(spec.id) as { cells?: unknown } | undefined;
    if (!item || !Array.isArray(item.cells) || item.cells.length !== spec.length) return fail('invalid_fleet');
    const coords: coord[] = [];
    for (const cell of item.cells) {
      const c = parse_canonical(cell);
      if (!c) return fail('invalid_fleet');
      coords.push(c);
    }
    const same_row = coords.every((c) => c.row === coords[0].row);
    const same_col = coords.every((c) => c.col === coords[0].col);
    if (!same_row && !same_col) return fail('invalid_fleet');
    const direction: orientation = same_row ? 'horizontal' : 'vertical';
    const sorted = [...coords].sort((a, c) => a.row - c.row || a.col - c.col);
    const expected = ship_cells_for(spec, sorted[0], direction);
    if (!expected.every((e, i) => e.row === sorted[i].row && e.col === sorted[i].col)) return fail('invalid_fleet'); // hueco o repetida
    if (!can_place_ship(b, spec, sorted[0], direction)) return fail('invalid_fleet'); // fuera del tablero o solape
    b = place_ship(b, spec, sorted[0], direction)!;
    stored.push({ id: spec.id, cells: expected.map(coord_to_label) });
  }
  return ok(stored);
}

/** Tablero del motor a partir de la flota guardada (sin disparos). */
export function board_from_fleet(fleet: stored_fleet): board {
  let b = create_empty_board();
  for (const s of fleet) {
    const spec = fleet_specs.find((f) => f.id === s.id);
    if (!spec) throw new Error(`Buque desconocido: ${s.id}`);
    const coords = s.cells.map((c) => label_to_coord(c)!);
    const direction: orientation = coords.every((c) => c.row === coords[0].row) ? 'horizontal' : 'vertical';
    const origin = [...coords].sort((a, c) => a.row - c.row || a.col - c.col)[0];
    const next = place_ship(b, spec, origin, direction);
    if (!next) throw new Error('Flota guardada inválida');
    b = next;
  }
  return b;
}

/** Reconstruye el tablero objetivo aplicando en orden los disparos ya guardados contra él. */
export function rebuild_target_board(fleet: stored_fleet, prior_shots: readonly Pick<shot_record, 'n' | 'cell'>[]): board {
  let b = board_from_fleet(fleet);
  for (const shot of [...prior_shots].sort((a, c) => a.n - c.n)) {
    const c = label_to_coord(shot.cell);
    const r = c ? fire_at(b, c) : null;
    if (!r || !r.ok) throw new Error('Disparos guardados inconsistentes');
    b = r.board;
  }
  return b;
}

export interface resolved_shot {
  cell: string;
  result: shot_outcome;
  ship_id: ship_id | null;
  sunk_cells?: string[];
  game_over: boolean;
}

/**
 * Resuelve un disparo contra la flota del objetivo con `fire_at`.
 * `prior_shots` son los disparos que el tirador ya hizo a ese objetivo.
 */
export function resolve_shot(
  target_fleet: stored_fleet,
  prior_shots: readonly Pick<shot_record, 'n' | 'cell'>[],
  raw_cell: unknown,
): result<resolved_shot> {
  const cell = normalize_cell(raw_cell);
  if (!cell) return fail('invalid_cell');
  const b = rebuild_target_board(target_fleet, prior_shots);
  const r = fire_at(b, label_to_coord(cell)!);
  if (!r.ok) return fail(r.error === 'already_shot' ? 'cell_already_shot' : 'invalid_cell');
  const ship_name = r.result.ship_name;
  const ship_id = ship_name ? (fleet_specs.find((s) => s.name_es === ship_name)?.id ?? null) : null;
  return ok({
    cell,
    result: r.result.outcome,
    ship_id,
    ...(r.result.sunk_cells ? { sunk_cells: r.result.sunk_cells.map(coord_to_label) } : {}),
    game_over: is_fleet_sunk(r.board),
  });
}
