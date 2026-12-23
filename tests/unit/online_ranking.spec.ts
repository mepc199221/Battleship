import { expect, test } from '@playwright/test';
import { build_match_result } from '../../api/_lib/rooms/match_result';
import { abandon, shoot } from '../../api/_lib/rooms/room_state';
import { export_match } from '../../api/_lib/ranking/export';
import { encode_cursor, paginate_history } from '../../api/_lib/ranking/history';
import {
  build_ranking,
  compute_accuracy,
  compute_stats,
  format_accuracy,
  friend_ids,
  type friendship_row,
  type ranking_profile,
} from '../../api/_lib/ranking/ranking';
import { counts_for_ranking, record_match_result } from '../../api/_lib/ranking/results';
import type { match_result_record } from '../../api/_lib/ranking/types';
import { nota_partida } from '../../scripts/vault_bitacora';
import { battle_room, fleet_a, fleet_b, guest, host, must, other, t0 } from './online_helpers';

let seq = 0;
const rec = (winner: string, loser: string, ws = 20, wh = 10, ls = 20, lh = 5, at?: number): match_result_record => ({
  room_id: `r${++seq}`,
  winner_id: winner,
  loser_id: loser,
  winner_shots: ws,
  winner_hits: wh,
  loser_shots: ls,
  loser_hits: lh,
  finished_at: at ?? t0 + seq * 1000,
});
const profile = (id: string, nickname = id): ranking_profile => ({ id, nickname, general_seed: `seed-${id}` });
const acc = (a: string, b: string, status: friendship_row['status'] = 'accepted'): friendship_row => ({ requester_id: a, addressee_id: b, status });

/* ───────────── Precisión ───────────── */

test.describe('precisión', () => {
  test('13 impactos en 40 disparos = 32,5 %', () => {
    expect(compute_accuracy(13, 40)).toBe(32.5);
    expect(format_accuracy(compute_accuracy(13, 40))).toBe('32,5 %');
  });
  test('sin disparos: 0,0 % sin dividir entre cero', () => {
    expect(compute_accuracy(0, 0)).toBe(0);
    expect(format_accuracy(0)).toBe('0,0 %');
    expect(compute_accuracy(5, 0)).toBe(0);
    expect(Number.isNaN(compute_accuracy(0, 0))).toBe(false);
  });
  test('redondeo a un decimal', () => {
    expect(compute_accuracy(1, 3)).toBe(33.3);
    expect(compute_accuracy(2, 3)).toBe(66.7);
    expect(compute_accuracy(1, 1)).toBe(100);
  });
});

/* ───────────── Agregación ───────────── */

test.describe('agregación desde match_results', () => {
  test('victorias, derrotas y precisión del jugador en ambos papeles', () => {
    const records = [rec('a', 'b', 30, 15, 30, 9), rec('b', 'a', 25, 10, 25, 5), rec('a', 'c', 20, 10, 20, 8)];
    const s = compute_stats(records, 'a');
    expect(s).toEqual({ wins: 2, losses: 1, shots: 30 + 25 + 20, hits: 15 + 5 + 10, accuracy: compute_accuracy(30, 75) });
    const b = compute_stats(records, 'b');
    expect(b.wins).toBe(1);
    expect(b.losses).toBe(1);
  });
  test('jugador sin partidas', () => {
    expect(compute_stats([rec('a', 'b')], 'z')).toEqual({ wins: 0, losses: 0, shots: 0, hits: 0, accuracy: 0 });
  });
  test('anti-amaño: una partida de 3 disparos no cambia el ranking; 5 sí; el umbral es configurable', () => {
    const short = rec('a', 'b', 3, 3, 0, 0);
    expect(counts_for_ranking(short)).toBe(false);
    expect(compute_stats([short], 'a').wins).toBe(0);
    const edge = rec('a', 'b', 3, 3, 2, 0);
    expect(counts_for_ranking(edge)).toBe(true);
    expect(compute_stats([edge], 'a').wins).toBe(1);
    expect(compute_stats([short], 'a', 3).wins).toBe(1);
    const before = build_ranking('a', [profile('a'), profile('b')], [acc('a', 'b')], []);
    const after = build_ranking('a', [profile('a'), profile('b')], [acc('a', 'b')], [short]);
    expect(after).toEqual(before);
  });
});

/* ───────────── Ranking entre amigos ───────────── */

test.describe('ranking entre amigos', () => {
  const profiles = ['me', 'f1', 'f2', 'pend', 'blk', 'ext'].map((id) => profile(id));

  test('con dos amigos aceptados: tres filas (él y sus dos amigos)', () => {
    const rows = build_ranking('me', profiles, [acc('me', 'f1'), acc('f2', 'me'), acc('me', 'pend', 'pending'), acc('me', 'blk', 'blocked')], []);
    expect(rows.map((r) => r.nickname).sort()).toEqual(['f1', 'f2', 'me']);
  });
  test('amistad aceptada en ambos sentidos', () => {
    expect([...friend_ids('me', [acc('me', 'f1'), acc('f2', 'me')])].sort()).toEqual(['f1', 'f2']);
  });
  test('solicitud pendiente no cuenta; bloqueado desaparece; ajenos a mí no aparecen', () => {
    const rows = build_ranking('me', profiles, [acc('me', 'pend', 'pending'), acc('me', 'blk', 'blocked'), acc('f1', 'ext')], []);
    expect(rows.map((r) => r.nickname)).toEqual(['me']);
  });
  test('sin amigos: solo su propia fila', () => {
    const rows = build_ranking('me', profiles, [], []);
    expect(rows).toHaveLength(1);
    expect(rows[0].is_self).toBe(true);
  });
  test('solo la fila propia está marcada como propia', () => {
    const rows = build_ranking('me', profiles, [acc('me', 'f1')], []);
    expect(rows.filter((r) => r.is_self).map((r) => r.nickname)).toEqual(['me']);
  });

  test('orden: victorias ↓, luego precisión ↓, luego apodo alfabético', () => {
    const ps = [profile('1', 'zeta'), profile('2', 'Alfa'), profile('3', 'beta'), profile('4', 'gamma'), profile('5', 'delta')];
    const friends = ['2', '3', '4', '5'].map((id) => acc('1', id));
    const records = [
      // 2 victorias cada uno para zeta, Alfa y beta
      rec('1', '5', 20, 10, 20, 1), rec('1', '5', 20, 10, 20, 1),
      rec('2', '5', 20, 5, 20, 1), rec('2', '5', 20, 5, 20, 1),
      rec('3', '5', 20, 5, 20, 1), rec('3', '5', 20, 5, 20, 1),
      // gamma: 3 victorias
      rec('4', '5', 20, 1, 20, 1), rec('4', '5', 20, 1, 20, 1), rec('4', '5', 20, 1, 20, 1),
    ];
    const rows = build_ranking('1', ps, friends, records);
    // gamma (3 v), zeta (2 v, 50 %), luego Alfa y beta (2 v, 25 %) por apodo, delta (0 v)
    expect(rows.map((r) => r.nickname)).toEqual(['gamma', 'zeta', 'Alfa', 'beta', 'delta']);
  });

  test('empate en victorias con distinta precisión: va primero la mayor', () => {
    const ps = [profile('a', 'a'), profile('b', 'b')];
    const rows = build_ranking('a', ps, [acc('a', 'b')], [rec('a', 'c', 20, 4, 20, 0), rec('b', 'c', 20, 12, 20, 0)]);
    expect(rows.map((r) => r.nickname)).toEqual(['b', 'a']);
  });

  test('empate total: apodo alfabético sin distinguir mayúsculas', () => {
    const ps = [profile('1', 'Carla'), profile('2', 'ana'), profile('3', 'Beto')];
    const rows = build_ranking('1', ps, [acc('1', '2'), acc('1', '3')], []);
    expect(rows.map((r) => r.nickname)).toEqual(['ana', 'Beto', 'Carla']);
  });

  test('la respuesta solo contiene apodo, general y cifras (sin ids ni correos)', () => {
    const rows = build_ranking('me', [{ ...profile('me'), email: 'x@y.z', provider_id: 'google|1' } as ranking_profile], [], []);
    expect(Object.keys(rows[0]).sort()).toEqual(['accuracy', 'general_seed', 'is_self', 'losses', 'nickname', 'wins']);
    const text = JSON.stringify(rows);
    expect(text).not.toContain('x@y.z');
    expect(text).not.toContain('google');
    expect(text).not.toContain('"id"');
  });

  test('las derrotas y victorias de los amigos incluyen partidas contra cualquiera', () => {
    const rows = build_ranking('me', [profile('me'), profile('f1')], [acc('me', 'f1')], [rec('f1', 'extraño'), rec('extraño', 'f1')]);
    const f1 = rows.find((r) => r.nickname === 'f1')!;
    expect([f1.wins, f1.losses]).toEqual([1, 1]);
  });
});

/* ───────────── Resultado único ───────────── */

test.describe('registro único por partida', () => {
  test('cerrar dos veces la misma sala deja un solo resultado', () => {
    const a = rec('a', 'b');
    const first = record_match_result([], a);
    expect(first.inserted).toBe(true);
    const second = record_match_result(first.records, { ...a, winner_shots: 99 });
    expect(second.inserted).toBe(false);
    expect(second.records).toHaveLength(1);
    expect(second.records[0].winner_shots).toBe(20);
  });
  test('una revancha (otra sala) genera un segundo resultado independiente', () => {
    const a = rec('a', 'b');
    const b = { ...rec('b', 'a'), room_id: 'otra-sala' };
    const r = record_match_result(record_match_result([], a).records, b);
    expect(r.inserted).toBe(true);
    expect(r.records).toHaveLength(2);
  });
  test('cierre real: victoria y abandono generan el registro con los disparos', () => {
    let m = battle_room(1);
    const a = m.room.turn_player_id!;
    m = must(shoot(m, a, a === host ? 'J1' : 'E1', t0 + 12_000)).state; // impacto
    m = must(abandon(m, other(a), t0 + 13_000)).state;
    const res = build_match_result(m)!;
    expect(res).toMatchObject({ winner_id: a, loser_id: other(a), winner_shots: 1, winner_hits: 1, loser_shots: 0, loser_hits: 0 });
    expect(record_match_result([], res).records).toHaveLength(1);
  });
});

/* ───────────── Historial ───────────── */

test.describe('historial personal', () => {
  test('solo partidas propias, de la más reciente a la más antigua', () => {
    const records = [rec('me', 'x'), rec('y', 'z'), rec('x', 'me'), rec('q', 'me')];
    const r = paginate_history(records, 'me', null, { x: 'Equis', q: 'Cu' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.items.map((i) => i.room_id)).toEqual([records[3].room_id, records[2].room_id, records[0].room_id]);
    expect(r.value.items.map((i) => i.result)).toEqual(['loss', 'loss', 'win']);
    expect(r.value.items[1].opponent_nickname).toBe('Equis');
    expect(r.value.next_cursor).toBeNull();
    expect(JSON.stringify(r.value)).not.toContain('"z"');
  });
  test('sin partidas: lista vacía y nada ajeno', () => {
    const r = paginate_history([rec('a', 'b')], 'me', null);
    expect(r.ok && r.value).toEqual({ items: [], next_cursor: null });
  });
  test('devuelve las cifras propias según el papel', () => {
    const win = rec('me', 'x', 30, 12, 20, 3);
    const loss = rec('x', 'me', 30, 12, 20, 3);
    const r = paginate_history([win, loss], 'me', null);
    const items = r.ok ? r.value.items : [];
    expect(items.find((i) => i.room_id === win.room_id)).toMatchObject({ own_shots: 30, own_hits: 12, result: 'win' });
    expect(items.find((i) => i.room_id === loss.room_id)).toMatchObject({ own_shots: 20, own_hits: 3, result: 'loss' });
  });
  test('pagina de 20 en 20 sin repetir ni perder partidas', () => {
    const records = Array.from({ length: 45 }, (_, i) => rec('me', 'x', 20, 5, 20, 5, t0 + i * 1000));
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const r = paginate_history(records, 'me', cursor);
      if (!r.ok) throw new Error('paginación falló');
      expect(r.value.items.length).toBeLessThanOrEqual(20);
      seen.push(...r.value.items.map((i) => i.room_id));
      cursor = r.value.next_cursor;
      pages++;
    } while (cursor);
    expect(pages).toBe(3);
    expect(seen).toHaveLength(45);
    expect(new Set(seen).size).toBe(45);
    expect(seen[0]).toBe(records[44].room_id);
  });
  test('exactamente 20 partidas: una página sin cursor siguiente', () => {
    const records = Array.from({ length: 20 }, (_, i) => rec('me', 'x', 20, 5, 20, 5, t0 + i * 1000));
    const r = paginate_history(records, 'me', null);
    expect(r.ok && r.value.next_cursor).toBeNull();
  });
  test('partidas con la misma hora se desempatan de forma estable en la paginación', () => {
    const records = Array.from({ length: 5 }, () => ({ ...rec('me', 'x'), finished_at: t0 }));
    const p1 = paginate_history(records, 'me', null, {}, 2);
    if (!p1.ok) throw new Error('falló');
    const p2 = paginate_history(records, 'me', p1.value.next_cursor, {}, 2);
    const p3 = paginate_history(records, 'me', p2.ok ? p2.value.next_cursor : null, {}, 2);
    const ids = [p1, p2, p3].flatMap((p) => (p.ok ? p.value.items.map((i) => i.room_id) : []));
    expect(new Set(ids).size).toBe(5);
  });
  test('cursor inválido: invalid_cursor', () => {
    for (const bad of ['%%%', 'abc', Buffer.from('sin-barra').toString('base64url'), Buffer.from('NaN|x').toString('base64url')]) {
      const r = paginate_history([rec('me', 'x')], 'me', bad);
      expect(!r.ok && r.error.code, bad).toBe('invalid_cursor');
    }
    expect(encode_cursor({ finished_at: 5, room_id: 'r' })).toMatch(/^[A-Za-z0-9_-]+$/);
  });
});

/* ───────────── Exportación a la bitácora ───────────── */

test.describe('exportación a la bitácora', () => {
  const finished = () => {
    let m = battle_room(1);
    const a = m.room.turn_player_id!;
    m = must(shoot(m, a, a === host ? 'J1' : 'E1', t0 + 12_000)).state;
    m = must(abandon(m, other(a), t0 + 13_000)).state;
    return { m, a, record: build_match_result(m)! };
  };

  test('partida terminada: incluye la flota del rival y marca el resultado', () => {
    const { m, a, record } = finished();
    const r = export_match(m, record, a, { [other(a)]: 'Rival' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.resultado).toBe('victoria');
    expect(r.value.pais).toBe('Online · Rival');
    expect(r.value.turnos).toBe(1);
    expect(r.value.flota_enemiga).toHaveLength(5);
    expect(r.value.flota_jugador).toHaveLength(5);
    expect(r.value.disparos).toEqual([expect.objectContaining({ n: 1, quien: 'jugador', resultado: 'impacto', barco: 'Portaaviones' })]);
    // el perdedor ve la derrota y el mismo disparo como «enemigo»
    const l = export_match(m, record, other(a));
    expect(l.ok && l.value.resultado).toBe('derrota');
    expect(l.ok && l.value.disparos[0].quien).toBe('enemigo');
  });

  test('es compatible con nota_partida de la bóveda', () => {
    const { m, a, record } = finished();
    const r = export_match(m, record, a);
    if (!r.ok) throw new Error('falló');
    const nota = nota_partida(r.value);
    expect(nota).toContain('resultado: victoria');
    expect(nota).toContain('disparos_jugador: 1');
  });

  test('la flota del rival nunca se incluye antes de terminar', () => {
    const live = battle_room(1);
    const fake: match_result_record = { room_id: live.room.id, winner_id: host, loser_id: guest, winner_shots: 0, loser_shots: 0, winner_hits: 0, loser_hits: 0, finished_at: t0 + 20_000 };
    const r = export_match(live, fake, host);
    expect(r.ok && r.value.flota_enemiga).toEqual([]);
    expect(JSON.stringify(r)).not.toContain('"J1"');
    expect(r.ok && r.value.flota_jugador.flatMap((b) => b.celdas)).toEqual(fleet_a().flatMap((s) => s.cells));
    expect(fleet_b().length).toBe(5);
  });

  test('un ajeno o un registro de otra sala: not_in_match', () => {
    const { m, record } = finished();
    const a = export_match(m, record, 'intruso');
    expect(!a.ok && a.error.code).toBe('not_in_match');
    const b = export_match(m, { ...record, room_id: 'otra' }, host);
    expect(!b.ok && b.error.code).toBe('not_in_match');
  });
});
