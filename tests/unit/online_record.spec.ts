import { expect, test } from '@playwright/test';
import { compute_record, RANK_NAMES } from '../../src/online/ranking/record';

test.describe('compute_record', () => {
  test('0 partidas y sin fila', () => {
    for (const r of [compute_record(null), compute_record(undefined), compute_record({ wins: 0, losses: 0, accuracy: 0 })]) {
      expect(r).toMatchObject({ stars: 0, total: 0, win_pct: 0, rank: 0, rank_name: 'Grumete', stars_in_rank: 0, to_next: 5 });
    }
  });
  test('solo derrotas', () => {
    const r = compute_record({ wins: 0, losses: 4, accuracy: 12.5 });
    expect(r).toMatchObject({ stars: 0, losses: 4, total: 4, win_pct: 0, accuracy: 12.5, rank: 0 });
  });
  test('fronteras de rango y porcentajes', () => {
    expect(compute_record({ wins: 4, losses: 0, accuracy: 0 })).toMatchObject({ rank: 0, stars_in_rank: 4, to_next: 1, win_pct: 100 });
    expect(compute_record({ wins: 5, losses: 0, accuracy: 0 })).toMatchObject({ rank: 1, rank_name: 'Marinero', stars_in_rank: 0, to_next: 5 });
    expect(compute_record({ wins: 7, losses: 3, accuracy: 0 })).toMatchObject({ rank: 1, total: 10, win_pct: 70, to_next: 3 });
    expect(compute_record({ wins: 1, losses: 2, accuracy: 0 }).win_pct).toBe(33.3);
  });
  test('rango máximo y datos inválidos', () => {
    const top = compute_record({ wins: 999, losses: 1, accuracy: 150 });
    expect(top).toMatchObject({ rank: RANK_NAMES.length - 1, rank_name: 'Almirante', to_next: null, accuracy: 100 });
    expect(compute_record({ wins: -3, losses: NaN, accuracy: NaN })).toMatchObject({ stars: 0, losses: 0, accuracy: 0 });
  });
});
