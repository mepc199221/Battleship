import { expect, test } from '@playwright/test';
import { coord_key, coord_to_label, count_ships_remaining, create_empty_board, fire_at, is_fleet_sunk, label_to_coord, place_ship } from '../../src/engine/board';
import { choose_enemy_shot, get_hunt_candidates } from '../../src/engine/enemy_ai';
import { create_fixed_fleet, create_fixed_player_fleet, create_random_fleet, fleet_specs, total_fleet_cells } from '../../src/engine/fleet';
import { apply_enemy_shot, apply_player_shot, create_game } from '../../src/engine/game';
import { create_rng } from '../../src/engine/rng';
import type { difficulty } from '../../src/engine/types';

test.describe('engine · tablero', () => {
  test('etiquetas ↔ coordenadas', () => {
    expect(label_to_coord('B4')).toEqual({ row: 3, col: 1 });
    expect(label_to_coord('j10')).toEqual({ row: 9, col: 9 });
    expect(label_to_coord('K1')).toBeNull();
    expect(label_to_coord('A11')).toBeNull();
    expect(coord_to_label({ row: 9, col: 2 })).toBe('C10');
  });

  test('no permite barcos fuera del tablero ni solapados', () => {
    const destroyer = fleet_specs.find((s) => s.id === 'destroyer')!;
    const carrier = fleet_specs.find((s) => s.id === 'carrier')!;
    const b = create_empty_board();
    expect(place_ship(b, carrier, { row: 0, col: 6 }, 'horizontal')).toBeNull();
    const placed = place_ship(b, carrier, { row: 0, col: 0 }, 'horizontal')!;
    expect(place_ship(placed, destroyer, { row: 0, col: 4 }, 'vertical')).toBeNull();
    expect(place_ship(placed, destroyer, { row: 1, col: 4 }, 'vertical')).not.toBeNull();
  });

  test('el despliegue aleatorio coloca 17 casillas sin solapes', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const fleet = create_random_fleet(create_rng(seed));
      const keys = fleet.ships.flatMap((s) => s.cells.map(coord_key));
      expect(keys).toHaveLength(total_fleet_cells);
      expect(new Set(keys).size).toBe(total_fleet_cells);
    }
  });

  test('disparos: agua, impacto, hundido, repetido y victoria', () => {
    let b = create_fixed_fleet();
    const water = fire_at(b, label_to_coord('J10')!);
    expect(water.ok && water.result.outcome).toBe('water');

    const first = fire_at(b, label_to_coord('A9')!);
    expect(first.ok && first.result.outcome).toBe('hit');
    if (first.ok) b = first.board;
    const repeated = fire_at(b, label_to_coord('A9')!);
    expect(repeated.ok).toBe(false);

    const second = fire_at(b, label_to_coord('B9')!);
    expect(second.ok && second.result.outcome).toBe('sunk');
    if (second.ok) b = second.board;
    expect(count_ships_remaining(b)).toBe(4);
    expect(is_fleet_sunk(b)).toBe(false);
  });
});

test.describe('engine · IA enemiga', () => {
  test('tras un impacto dispara a una celda adyacente', () => {
    const player = create_fixed_player_fleet();
    const hit = fire_at(player, label_to_coord('J1')!);
    expect(hit.ok && hit.result.outcome).toBe('hit');
    const board = hit.board;
    const candidates = get_hunt_candidates(board).map(coord_to_label).sort();
    expect(candidates).toEqual(['I1', 'J2']);
    const shot = choose_enemy_shot(board, 1, create_rng(7));
    expect(['I1', 'J2']).toContain(coord_to_label(shot));
  });

  test('con dos impactos alineados prolonga la línea', () => {
    let board = create_fixed_player_fleet();
    for (const label of ['J1', 'J2']) {
      const r = fire_at(board, label_to_coord(label)!);
      if (r.ok) board = r.board;
    }
    expect(get_hunt_candidates(board).map(coord_to_label)).toEqual(['J3']);
  });

  for (const level of [1, 2, 3] as difficulty[]) {
    test(`dificultad ${level}: termina la partida sin repetir disparos`, () => {
      for (let seed = 1; seed <= 10; seed++) {
        const rng = create_rng(seed * 101 + level);
        let state = create_game({
          country_name: 'Test',
          difficulty: level,
          player_board: create_random_fleet(rng),
          enemy_board: create_random_fleet(rng),
          rng_seed: rng.state(),
          at: 0,
        });
        let guard = 0;
        const player_targets = Array.from({ length: 100 }, (_, i) => ({ row: Math.floor(i / 10), col: i % 10 }));
        let next_target = 0;
        while (state.phase === 'battle' && guard++ < 300) {
          if (state.turn === 'player') {
            const out = apply_player_shot(state, player_targets[next_target++], 0);
            expect(out.ok).toBe(true);
            state = out.state;
          } else {
            const out = apply_enemy_shot(state, 0);
            expect(out.ok).toBe(true);
            state = out.state;
          }
        }
        expect(state.phase).not.toBe('battle');
        expect(Object.keys(state.player_board.shots).length).toBeLessThanOrEqual(100);
      }
    });
  }

  test('la dificultad 3 supera a la 1 en promedio de disparos para hundir la flota', () => {
    const average_shots = (level: difficulty): number => {
      let total = 0;
      const games = 40;
      for (let seed = 1; seed <= games; seed++) {
        const rng = create_rng(seed * 7919);
        let board = create_random_fleet(rng);
        let shots = 0;
        while (!is_fleet_sunk(board)) {
          const target = choose_enemy_shot(board, level, rng);
          const r = fire_at(board, target);
          if (!r.ok) throw new Error('disparo repetido');
          board = r.board;
          shots++;
        }
        total += shots;
      }
      return total / games;
    };
    expect(average_shots(3)).toBeLessThan(average_shots(1));
  });
});
