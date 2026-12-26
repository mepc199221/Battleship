import {
  board_size,
  column_letters,
  type board,
  type cell_view,
  type coord,
  type fire_response,
  type orientation,
  type ship,
  type ship_spec,
} from './types.js';

export function coord_key(c: coord): string {
  return `${c.row},${c.col}`;
}

export function coord_to_label(c: coord): string {
  return `${column_letters[c.col]}${c.row + 1}`;
}

/** "B4" -> {row: 3, col: 1}. Devuelve null si la etiqueta no es válida. */
export function label_to_coord(label: string): coord | null {
  const match = /^([A-Ja-j])(10|[1-9])$/.exec(label.trim());
  if (!match) return null;
  return { col: column_letters.indexOf(match[1].toUpperCase() as (typeof column_letters)[number]), row: Number(match[2]) - 1 };
}

export function is_in_bounds(c: coord): boolean {
  return c.row >= 0 && c.row < board_size && c.col >= 0 && c.col < board_size;
}

export function same_coord(a: coord, b: coord): boolean {
  return a.row === b.row && a.col === b.col;
}

export function create_empty_board(): board {
  return { ships: [], shots: {} };
}

export function ship_cells_for(spec: ship_spec, origin: coord, direction: orientation): coord[] {
  return Array.from({ length: spec.length }, (_, i) => ({
    row: origin.row + (direction === 'vertical' ? i : 0),
    col: origin.col + (direction === 'horizontal' ? i : 0),
  }));
}

export function can_place_ship(b: board, spec: ship_spec, origin: coord, direction: orientation): boolean {
  if (b.ships.some((s) => s.id === spec.id)) return false;
  const cells = ship_cells_for(spec, origin, direction);
  if (!cells.every(is_in_bounds)) return false;
  const occupied = new Set(b.ships.flatMap((s) => s.cells.map(coord_key)));
  return cells.every((c) => !occupied.has(coord_key(c)));
}

export function place_ship(b: board, spec: ship_spec, origin: coord, direction: orientation): board | null {
  if (!can_place_ship(b, spec, origin, direction)) return null;
  const new_ship: ship = { id: spec.id, name_es: spec.name_es, length: spec.length, cells: ship_cells_for(spec, origin, direction) };
  return { ...b, ships: [...b.ships, new_ship] };
}

export function remove_ship(b: board, id: ship['id']): board {
  return { ...b, ships: b.ships.filter((s) => s.id !== id) };
}

export function find_ship_at(b: board, c: coord): ship | undefined {
  return b.ships.find((s) => s.cells.some((sc) => same_coord(sc, c)));
}

export function is_ship_sunk(b: board, s: ship): boolean {
  return s.cells.every((c) => b.shots[coord_key(c)] === 'hit');
}

export function count_ships_remaining(b: board): number {
  return b.ships.filter((s) => !is_ship_sunk(b, s)).length;
}

export function is_fleet_sunk(b: board): boolean {
  return b.ships.length > 0 && count_ships_remaining(b) === 0;
}

/**
 * Vista de una celda. `reveal_ships` muestra los barcos intactos (tablero aliado);
 * en el radar enemigo se oculta lo que aún no fue descubierto.
 */
export function get_cell_view(b: board, c: coord, reveal_ships: boolean): cell_view {
  const mark = b.shots[coord_key(c)];
  const target = find_ship_at(b, c);
  if (mark === 'water') return 'water';
  if (mark === 'hit') return target && is_ship_sunk(b, target) ? 'sunk' : 'hit';
  return reveal_ships && target ? 'ship' : 'unknown';
}

export function fire_at(b: board, c: coord): fire_response {
  if (!is_in_bounds(c)) return { ok: false, board: b, error: 'out_of_bounds' };
  const key = coord_key(c);
  if (b.shots[key]) return { ok: false, board: b, error: 'already_shot' };

  const target = find_ship_at(b, c);
  const label = coord_to_label(c);
  if (!target) {
    return { ok: true, board: { ...b, shots: { ...b.shots, [key]: 'water' } }, result: { coord: c, label, outcome: 'water' } };
  }

  const next_board: board = { ...b, shots: { ...b.shots, [key]: 'hit' } };
  if (is_ship_sunk(next_board, target)) {
    return {
      ok: true,
      board: next_board,
      result: { coord: c, label, outcome: 'sunk', ship_name: target.name_es, sunk_cells: target.cells },
    };
  }
  return { ok: true, board: next_board, result: { coord: c, label, outcome: 'hit', ship_name: target.name_es } };
}
