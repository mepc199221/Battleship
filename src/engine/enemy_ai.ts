import { board_size, type ai_learning, type board, type coord, type difficulty } from './types';
import { learning_strength, weighted_index } from './learning';
import { coord_key, is_in_bounds, is_ship_sunk, same_coord } from './board';
import type { rng } from './rng';

const directions: coord[] = [
  { row: -1, col: 0 },
  { row: 1, col: 0 },
  { row: 0, col: -1 },
  { row: 0, col: 1 },
];

function all_cells(): coord[] {
  const cells: coord[] = [];
  for (let row = 0; row < board_size; row++) for (let col = 0; col < board_size; col++) cells.push({ row, col });
  return cells;
}

function is_unshot(b: board, c: coord): boolean {
  return is_in_bounds(c) && !b.shots[coord_key(c)];
}

function pick_random(cells: coord[], rng: rng): coord {
  return cells[rng.next_int(cells.length)];
}

/** Como `pick_random`, pero favorece las celdas donde el jugador solía esconder sus barcos. */
function pick_learned(cells: coord[], rng: rng, learning: ai_learning | null): coord {
  if (!learning || learning.confidence <= 0) return pick_random(cells, rng);
  const weights = cells.map((c) => 1 + learning.confidence * learning_strength * (learning.attack_prior[c.row * board_size + c.col] ?? 0));
  return cells[weighted_index(weights, rng)];
}

/** Impactos que pertenecen a barcos aún a flote (la IA los "persigue"). */
export function get_active_hits(b: board): coord[] {
  const sunk_keys = new Set(b.ships.filter((s) => is_ship_sunk(b, s)).flatMap((s) => s.cells.map(coord_key)));
  return all_cells().filter((c) => {
    const key = coord_key(c);
    return b.shots[key] === 'hit' && !sunk_keys.has(key);
  });
}

/** Celdas candidatas del modo caza: prolonga la línea si hay 2+ impactos alineados, si no, vecinas. */
export function get_hunt_candidates(b: board): coord[] {
  const hits = get_active_hits(b);
  if (hits.length === 0) return [];

  const extension: coord[] = [];
  for (const hit of hits) {
    for (const d of directions) {
      const neighbor = { row: hit.row + d.row, col: hit.col + d.col };
      const aligned = hits.some((other) => same_coord(other, neighbor));
      if (!aligned) continue;
      // Hay un par alineado: probar el extremo opuesto del par recorriendo la línea.
      let end = { row: hit.row, col: hit.col };
      while (hits.some((h) => same_coord(h, { row: end.row - d.row, col: end.col - d.col }))) {
        end = { row: end.row - d.row, col: end.col - d.col };
      }
      let far = { row: hit.row, col: hit.col };
      while (hits.some((h) => same_coord(h, { row: far.row + d.row, col: far.col + d.col }))) {
        far = { row: far.row + d.row, col: far.col + d.col };
      }
      extension.push({ row: end.row - d.row, col: end.col - d.col }, { row: far.row + d.row, col: far.col + d.col });
    }
  }
  const unique = (cells: coord[]) => cells.filter((c, i) => is_unshot(b, c) && cells.findIndex((o) => same_coord(o, c)) === i);
  const line_cells = unique(extension);
  if (line_cells.length > 0) return line_cells;

  return unique(hits.flatMap((h) => directions.map((d) => ({ row: h.row + d.row, col: h.col + d.col }))));
}

/** Densidad de probabilidad según los barcos restantes del jugador (dificultad 3). */
function pick_by_density(b: board, rng: rng, learning: ai_learning | null): coord {
  const remaining = b.ships.filter((s) => !is_ship_sunk(b, s)).map((s) => s.length);
  const score = new Map<string, number>();
  for (const length of remaining) {
    for (const cell of all_cells()) {
      for (const d of [directions[1], directions[3]]) {
        const cells = Array.from({ length }, (_, i) => ({ row: cell.row + d.row * i, col: cell.col + d.col * i }));
        if (!cells.every((c) => is_in_bounds(c) && b.shots[coord_key(c)] !== 'water')) continue;
        if (cells.some((c) => b.shots[coord_key(c)] === 'hit')) continue;
        for (const c of cells) if (is_unshot(b, c)) score.set(coord_key(c), (score.get(coord_key(c)) ?? 0) + 1);
      }
    }
  }
  const candidates = all_cells().filter((c) => is_unshot(b, c));
  const best = Math.max(...candidates.map((c) => score.get(coord_key(c)) ?? 0));
  // Sin memoria solo cuentan los empates; con memoria se admiten celdas casi igual de probables.
  const threshold = learning && learning.confidence > 0 ? best * 0.85 : best;
  return pick_learned(
    candidates.filter((c) => (score.get(coord_key(c)) ?? 0) >= threshold),
    rng,
    learning,
  );
}

/**
 * Elige el siguiente disparo del enemigo sobre el tablero del jugador.
 *  - Caza: si hay impactos sin hundir, ataca celdas adyacentes / prolonga la línea.
 *  - Búsqueda: dificultad 1 aleatoria, 2 patrón de tablero de ajedrez, 3 densidad de probabilidad.
 */
export function choose_enemy_shot(player_board: board, level: difficulty, rng: rng, learning: ai_learning | null = null): coord {
  const hunt = get_hunt_candidates(player_board);
  if (hunt.length > 0) return pick_random(hunt, rng);

  const open = all_cells().filter((c) => is_unshot(player_board, c));
  if (open.length === 0) throw new Error('No quedan celdas por disparar');

  if (level === 3) return pick_by_density(player_board, rng, learning);
  if (level === 2) {
    const parity = open.filter((c) => (c.row + c.col) % 2 === 0);
    if (parity.length > 0) return pick_learned(parity, rng, learning);
  }
  return pick_learned(open, rng, learning);
}
