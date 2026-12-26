import { expect, test } from '@playwright/test';
import { build_ranking } from '../../api/_lib/ranking/ranking';
import { cells_of, fleet_a, fleet_b } from '../unit/online_helpers';
import { aplicar_migraciones, comprobar_rls_activo, como, error_de } from './harness';
import { montar_chat_ranking, partida, sala_de, type entorno_cr } from './chat_ranking_dobles';
import { ana, beto, caro, t0 } from './salas_dobles';

const ranking = (e: entorno_cr, quien: string | null) => e.http(e.ranking.ranking, 'GET', quien);
const historial = (e: entorno_cr, quien: string | null, cursor?: string) => e.http(e.ranking.matches, 'GET', quien, undefined, cursor ? { cursor } : {});
const exportar = (e: entorno_cr, quien: string | null, id: string) => e.http(e.ranking.exportar, 'GET', quien, undefined, { id });

async function amigos(e: entorno_cr, a: string, b: string, status = 'accepted') {
  await e.db.query(`insert into public.friendships (requester_id, addressee_id, status) values ($1, $2, $3)`, [a, b, status]);
}

test.describe('ranking e historial: migración 0007 y endpoints', () => {
  test('la migración es idempotente, con RLS y la tabla de resultados conserva los impactos', async () => {
    const e = await montar_chat_ranking();
    expect(await error_de(() => aplicar_migraciones(e.db))).toBeNull();
    expect(await comprobar_rls_activo(e.db)).toBeNull();
    const cols = (await e.db.query<{ column_name: string }>(`select column_name from information_schema.columns where table_name = 'match_results'`)).rows.map((c) => c.column_name);
    expect(cols).toEqual(expect.arrayContaining(['winner_hits', 'loser_hits']));
    await e.db.close();
  });

  test('match_results: el cliente lee solo sus partidas y no puede escribir', async () => {
    const e = await montar_chat_ranking();
    const propia = await partida(e.db, { ganador: ana, perdedor: beto, ws: 20, ls: 10, wh: 17, lh: 3, fin: t0 });
    await partida(e.db, { ganador: beto, perdedor: caro, ws: 20, ls: 10, wh: 17, lh: 3, fin: t0 });
    expect((await como<{ room_id: string }>(e.db, { rol: 'authenticated', user_id: ana }, 'select room_id from public.match_results')).map((r) => r.room_id)).toEqual([propia]);
    expect(await como(e.db, { rol: 'authenticated', user_id: caro }, `select * from public.match_results where winner_id = '${ana}'`)).toEqual([]);
    expect(await error_de(() => como(e.db, { rol: 'anon' }, 'select * from public.match_results'))).toMatch(/permission denied/);
    const falsa = `insert into public.match_results (room_id, winner_id, loser_id, winner_shots, loser_shots) select id, '${ana}', '${beto}', 99, 99 from public.rooms limit 1`;
    for (const sql of [falsa, `update public.match_results set winner_id = '${ana}'`, `delete from public.match_results`]) {
      expect(await error_de(() => como(e.db, { rol: 'authenticated', user_id: ana }, sql)), sql).toMatch(/permission denied/);
    }
    expect((await e.db.query(`select 1 from public.match_results`)).rows).toHaveLength(2);
    // Una sola fila por sala.
    expect(await error_de(() => e.db.query(`insert into public.match_results (room_id, winner_id, loser_id, winner_shots, loser_shots) values ('${propia}', '${ana}', '${beto}', 1, 1)`))).toMatch(/duplicate key|unique/i);
    await e.db.close();
  });

  test('GET /api/ranking: solo yo y mis amigos aceptados, orden de la spec, sin correos y sin no-amigos', async () => {
    const e = await montar_chat_ranking();
    await amigos(e, ana, beto);
    await amigos(e, caro, ana, 'pending');
    // Ana 2-0 (precisión 15/25=60), Beto 0-2... y una partida contra una tercera persona que no es amiga.
    await partida(e.db, { ganador: ana, perdedor: beto, ws: 10, ls: 10, wh: 8, lh: 2, fin: t0 });
    await partida(e.db, { ganador: ana, perdedor: beto, ws: 15, ls: 8, wh: 7, lh: 1, fin: t0 + 1000 });
    await partida(e.db, { ganador: caro, perdedor: beto, ws: 12, ls: 12, wh: 9, lh: 9, fin: t0 + 2000 });

    const r = await ranking(e, ana);
    expect(r.estado).toBe(200);
    expect(r.cuerpo.rows.map((x: any) => x.nickname)).toEqual(['ana_1', 'beto_2']);
    expect(r.cuerpo.rows[0]).toMatchObject({ user_id: ana, wins: 2, losses: 0, accuracy: 60, is_self: true });
    expect(r.cuerpo.rows[1]).toMatchObject({ user_id: beto, wins: 0, losses: 3, is_self: false });
    expect(JSON.stringify(r.cuerpo)).not.toMatch(/@|jugadores\.interno|email/i);
    expect(r.cuerpo.rows.some((x: any) => x.user_id === caro)).toBe(false);

    // Caro (solicitud pendiente) solo se ve a sí misma.
    expect((await ranking(e, caro)).cuerpo.rows.map((x: any) => x.nickname)).toEqual(['caro_3']);
    expect((await ranking(e, null)).cuerpo.error.code).toBe('unauthenticated');
    await e.db.close();
  });

  test('un bloqueo saca al otro del ranking y las partidas con menos de 5 disparos no cuentan', async () => {
    const e = await montar_chat_ranking();
    await amigos(e, ana, beto, 'blocked');
    expect((await ranking(e, ana)).cuerpo.rows.map((x: any) => x.nickname)).toEqual(['ana_1']);
    expect((await ranking(e, beto)).cuerpo.rows.map((x: any) => x.nickname)).toEqual(['beto_2']);
    await e.db.query(`update public.friendships set status = 'accepted'`);
    await partida(e.db, { ganador: ana, perdedor: beto, ws: 3, ls: 1, wh: 3, lh: 0, fin: t0 });
    expect((await ranking(e, ana)).cuerpo.rows.map((x: any) => [x.nickname, x.wins, x.losses])).toEqual([['ana_1', 0, 0], ['beto_2', 0, 0]]);
    await e.db.close();
  });

  test('la vista friends_ranking coincide con el módulo puro y no deja ver a no-amigos ni sin sesión', async () => {
    const e = await montar_chat_ranking();
    await amigos(e, ana, beto);
    await amigos(e, caro, beto, 'pending');
    await partida(e.db, { ganador: beto, perdedor: ana, ws: 13, ls: 40, wh: 13, lh: 13, fin: t0 });
    await partida(e.db, { ganador: ana, perdedor: beto, ws: 9, ls: 7, wh: 4, lh: 2, fin: t0 + 1 });
    await partida(e.db, { ganador: caro, perdedor: beto, ws: 9, ls: 9, wh: 9, lh: 9, fin: t0 + 2 });

    const vista = await como<any>(e.db, { rol: 'authenticated', user_id: ana }, 'select nickname, wins, losses, accuracy, is_self from public.friends_ranking');
    const datos = (await e.db.query<{ r: any }>(`select public.ranking_datos($1::uuid) as r`, [ana])).rows[0].r;
    const puro = build_ranking(ana, datos.profiles, datos.friendships, datos.records);
    expect(vista.map((v: any) => [v.nickname, v.wins, v.losses, v.accuracy, v.is_self])).toEqual(puro.map((p) => [p.nickname, p.wins, p.losses, p.accuracy, p.is_self]));
    expect(vista.map((v: any) => v.nickname)).toEqual(['beto_2', 'ana_1']);
    expect(vista.find((v: any) => v.nickname === 'caro_3')).toBeUndefined();

    expect(await como(e.db, { rol: 'authenticated', user_id: caro }, `select * from public.friends_ranking where nickname = 'ana_1'`)).toEqual([]);
    expect(await error_de(() => como(e.db, { rol: 'anon' }, 'select * from public.friends_ranking'))).toMatch(/permission denied/);
    expect(await error_de(() => como(e.db, { rol: 'authenticated', user_id: ana }, `select public.ranking_datos('${beto}')`))).toMatch(/permission denied/);
    await e.db.close();
  });

  test('GET /api/matches: solo partidas propias, 20 por página, más reciente primero, cursor estable y cursor inválido', async () => {
    const e = await montar_chat_ranking();
    const ids: string[] = [];
    for (let i = 0; i < 25; i++) ids.push(await partida(e.db, { ganador: i % 2 ? ana : beto, perdedor: i % 2 ? beto : ana, ws: 10, ls: 8, wh: 5, lh: 4, fin: t0 + i * 1000 }));
    // Partida ajena y dos con el mismo instante de cierre para probar el desempate.
    await partida(e.db, { ganador: beto, perdedor: caro, ws: 10, ls: 8, wh: 5, lh: 4, fin: t0 + 99_000 });
    const gemela1 = await partida(e.db, { ganador: ana, perdedor: caro, ws: 10, ls: 8, wh: 5, lh: 4, fin: t0 + 50_000 });
    const gemela2 = await partida(e.db, { ganador: ana, perdedor: caro, ws: 10, ls: 8, wh: 5, lh: 4, fin: t0 + 50_000 });

    const p1 = await historial(e, ana);
    expect(p1.estado).toBe(200);
    expect(p1.cuerpo.matches).toHaveLength(20);
    expect(p1.cuerpo.next_cursor).toBeTruthy();
    expect(p1.cuerpo.matches.slice(0, 2).map((m: any) => m.id)).toEqual([gemela1, gemela2].sort().reverse());
    const p2 = await historial(e, ana, p1.cuerpo.next_cursor);
    expect(p2.cuerpo.matches).toHaveLength(7);
    expect(p2.cuerpo.next_cursor).toBeNull();
    const todos = [...p1.cuerpo.matches, ...p2.cuerpo.matches].map((m: any) => m.id);
    expect(new Set(todos).size).toBe(27);
    expect(todos.every((id: string) => [...ids, gemela1, gemela2].includes(id))).toBe(true);
    const tiempos = [...p1.cuerpo.matches, ...p2.cuerpo.matches].map((m: any) => Date.parse(m.finished_at));
    expect(tiempos).toEqual([...tiempos].sort((a, b) => b - a));
    expect(p1.cuerpo.matches.find((m: any) => m.id === ids[24])).toMatchObject({ opponent_nickname: 'beto_2', result: 'loss', shots: 8, hits: 4 });

    expect((await historial(e, ana, '%%%')).cuerpo.error.code).toBe('invalid_cursor');
    expect((await historial(e, null)).estado).toBe(401);
    expect((await historial(e, caro)).cuerpo.matches.map((m: any) => m.id)).not.toContain(ids[0]);
    await e.db.close();
  });

  test('GET /api/matches/export: partida real terminada con la flota rival; un ajeno o una sala sin terminar reciben not_in_match', async () => {
    const e = await montar_chat_ranking();
    const code = await sala_de(e, ana, beto);
    await e.llamar('ready', ana, { code, ships: fleet_a() });
    await e.llamar('ready', beto, { code, ships: fleet_b() });
    const id = (await e.db.query<{ id: string }>(`select id from public.rooms where code = $1`, [code])).rows[0].id;
    // Antes de terminar no hay resultado: ni siquiera un participante exporta.
    expect((await exportar(e, ana, id)).cuerpo.error.code).toBe('not_in_match');

    const objetivos = cells_of(fleet_b());
    let i_ana = 0;
    let i_beto = 0;
    for (let paso = 0; paso < 80; paso++) {
      const turno = (await e.llamar('state', ana, undefined, { code })).cuerpo.turn_player_id as string;
      const cell = turno === ana ? objetivos[i_ana++] : `${'FGHIJ'[Math.floor(i_beto / 10)]}${(i_beto++ % 10) + 1}`;
      const r = await e.llamar('shoot', turno, { code, cell });
      if (r.cuerpo.game_over) break;
    }
    const nueva = await exportar(e, ana, id);
    expect(nueva.estado, JSON.stringify(nueva.cuerpo)).toBe(200);
    expect(nueva.cuerpo.filename).toBe(`partida-online-${id}.md`);
    expect(nueva.cuerpo.markdown).toContain('Online · beto_2');
    expect(nueva.cuerpo.markdown).toContain('F1'); // flota del rival, ya terminada la partida
    expect(nueva.cuerpo.markdown).not.toMatch(/@jugadores\.interno/);
    const del_perdedor = await exportar(e, beto, id);
    expect(del_perdedor.estado).toBe(200);
    expect(del_perdedor.cuerpo.markdown).toContain('derrota');

    for (const quien of [caro]) {
      const r = await exportar(e, quien, id);
      expect([r.estado, r.cuerpo.error.code]).toEqual([403, 'not_in_match']);
    }
    expect((await exportar(e, ana, 'no-es-uuid')).cuerpo.error.code).toBe('not_in_match');
    expect((await exportar(e, null, id)).estado).toBe(401);

    // La partida real cuenta en el ranking una vez, aunque se pida el cierre otra vez.
    await e.llamar('abandon', ana, { code });
    expect((await e.db.query(`select 1 from public.match_results`)).rows).toHaveLength(1);
    await e.db.close();
  });
});
