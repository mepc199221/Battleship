import { expect, test } from '@playwright/test';
import { set_transport } from '../../src/online/http';
import { accuracy_of, create_mock_ranking_api, export_match, format_percent, get_matches, get_ranking, sort_ranking } from '../../src/online/ranking';
import type { ranking_row } from '../../src/online/ranking';

const row = (nickname: string, wins: number, accuracy: number): ranking_row => ({
  user_id: nickname,
  nickname,
  general_seed: nickname,
  wins,
  losses: 0,
  accuracy,
});

test.describe('formato y orden del ranking', () => {
  test('precisión con un decimal y coma; 0,0 % sin disparos', () => {
    expect(format_percent(accuracy_of(13, 40))).toBe('32,5 %');
    expect(format_percent(accuracy_of(0, 0))).toBe('0,0 %');
    expect(format_percent(NaN)).toBe('0,0 %');
    expect(format_percent(100)).toBe('100,0 %');
  });

  test('orden: victorias, luego precisión, luego apodo', () => {
    const sorted = sort_ranking([row('zeta', 2, 50), row('beta', 3, 10), row('alfa', 2, 50), row('gama', 2, 60)]);
    expect(sorted.map((r) => r.nickname)).toEqual(['beta', 'gama', 'alfa', 'zeta']);
  });
});

test.describe('API de ranking e historial simulada', () => {
  test('ranking ordenado y paginación de 20 en 20 sin repetidos', async () => {
    const mock = create_mock_ranking_api();
    set_transport(mock);
    const { rows } = await get_ranking();
    expect(rows[0].nickname).toBe('lucia');
    const p1 = await get_matches();
    expect(p1.matches).toHaveLength(20);
    expect(p1.next_cursor).not.toBeNull();
    const p2 = await get_matches(p1.next_cursor);
    expect(p2.matches).toHaveLength(5);
    expect(p2.next_cursor).toBeNull();
    expect(new Set([...p1.matches, ...p2.matches].map((m) => m.id)).size).toBe(25);
  });

  test('exportar devuelve markdown y una partida ajena da not_in_match', async () => {
    set_transport(create_mock_ranking_api());
    const ok = await export_match('m25');
    expect(ok.markdown).toContain('# Partida online');
    await expect(export_match('ajena')).rejects.toMatchObject({ code: 'not_in_match' });
  });
});
