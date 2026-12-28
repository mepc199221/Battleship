import { expect, test } from '@playwright/test';
import type { PGlite } from '@electric-sql/pglite';
import { aplicar_migraciones, comprobar_rls_activo, como, crear_base, error_de } from './harness';

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

async function usuario(db: PGlite, n: number, nick: string) {
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)`, [uid(n), `${nick}@jugadores.interno`, JSON.stringify({ usuario: nick })]);
}
async function pais(db: PGlite, n: number, country: string, score: number, stars: number, cuando: string) {
  await db.query(`insert into public.story_progress (user_id, country, conquered_at, best_score, best_time_ms, stars) values ($1,$2,$3,$4,1000,$5)`, [uid(n), country, cuando, score, stars]);
}
const ranking = async (db: PGlite, quien: number, limite = 20) =>
  (await como<{ r: any }>(db, { rol: 'service_role' }, `select public.historia_ranking($1::uuid, $2) as r`, [uid(quien), limite]))[0].r;

test.describe('migración 0011: ranking global del modo historia', () => {
  test('aplica en limpio, es idempotente y no deja tablas sin RLS', async () => {
    const db = await crear_base();
    expect(await error_de(() => aplicar_migraciones(db))).toBeNull();
    expect(await comprobar_rls_activo(db)).toBeNull();
    await db.close();
  });

  test('orden por puntos, desempates (conquistados, quien llegó antes, nickname) y suma de países', async () => {
    const db = await crear_base();
    await usuario(db, 1, 'ana_1'); await usuario(db, 2, 'beto_2'); await usuario(db, 3, 'caro_3'); await usuario(db, 4, 'dani_4'); await usuario(db, 5, 'eva_5'); await usuario(db, 6, 'sin_nada');
    await pais(db, 1, 'Japan', 500, 2, '2026-01-01T00:00:00Z'); await pais(db, 1, 'Peru', 400, 3, '2026-01-02T00:00:00Z'); // 900, 2 países
    await pais(db, 2, 'Japan', 900, 3, '2026-01-05T00:00:00Z'); // 900, 1 país -> por detrás de ana (conquistados)
    await pais(db, 3, 'Japan', 1200, 1, '2026-01-09T00:00:00Z'); // primero
    await pais(db, 4, 'Japan', 300, 1, '2026-01-03T00:00:00Z'); // 300 llegó antes que eva
    await pais(db, 5, 'Japan', 300, 1, '2026-01-04T00:00:00Z');
    const r = await ranking(db, 1);
    expect(r.entries.map((e: any) => [e.rank, e.nickname, e.puntos_totales, e.estrellas_totales, e.conquistados, e.is_me])).toEqual([
      [1, 'caro_3', 1200, 1, 1, false],
      [2, 'ana_1', 900, 5, 2, true],
      [3, 'beto_2', 900, 3, 1, false],
      [4, 'dani_4', 300, 1, 1, false],
      [5, 'eva_5', 300, 1, 1, false],
    ]);
    expect(r.me).toEqual({ rank: 2, puntos_totales: 900, estrellas_totales: 5, conquistados: 2 });
    expect(r.total_jugadores).toBe(5);
    await db.close();
  });

  test('empate total: gana quien conquistó antes y, si coincide, el nickname', async () => {
    const db = await crear_base();
    await usuario(db, 1, 'zeta_1'); await usuario(db, 2, 'alfa_2'); await usuario(db, 3, 'beta_3');
    await pais(db, 1, 'Japan', 100, 1, '2026-01-01T00:00:00Z');
    await pais(db, 2, 'Japan', 100, 1, '2026-01-02T00:00:00Z');
    await pais(db, 3, 'Japan', 100, 1, '2026-01-02T00:00:00Z');
    expect((await ranking(db, 1)).entries.map((e: any) => e.nickname)).toEqual(['zeta_1', 'alfa_2', 'beta_3']);
    await db.close();
  });

  test('top 20, mi posición fuera del top y usuario sin conquistas', async () => {
    const db = await crear_base();
    for (let i = 1; i <= 25; i++) { await usuario(db, i, `jug_${i}`); await pais(db, i, 'Japan', 1000 - i, 1, '2026-01-01T00:00:00Z'); }
    await usuario(db, 99, 'sin_nada');
    const r = await ranking(db, 25);
    expect(r.entries).toHaveLength(20);
    expect(r.entries[0].rank).toBe(1);
    expect(r.entries[19].rank).toBe(20);
    expect(r.entries.some((e: any) => e.is_me)).toBe(false);
    expect(r.me).toEqual({ rank: 25, puntos_totales: 975, estrellas_totales: 1, conquistados: 1 });
    expect(r.total_jugadores).toBe(25);
    const nadie = await ranking(db, 99);
    expect(nadie.me).toBeNull();
    expect(nadie.entries.some((e: any) => e.nickname === 'sin_nada')).toBe(false);
    expect(nadie.total_jugadores).toBe(25);
    expect((await ranking(db, 1, 3)).entries).toHaveLength(3);
    await db.close();
  });

  test('derrotas y rutas sin conquistar no suman; solo la conquista entra', async () => {
    const db = await crear_base();
    await usuario(db, 1, 'ana_1'); await usuario(db, 2, 'beto_2');
    const cerrar = async (n: number, estado: string, score: number) => {
      const run = (await db.query<{ id: string }>(`insert into public.story_runs (user_id, country, level, seed) values ($1,'Japan',1,7) returning id`, [uid(n)])).rows[0].id;
      await db.query(`select public.historia_registrar_fin($1::uuid,$2::uuid,$3,$4,3,10,5,1000,2)`, [run, uid(n), estado, score]);
    };
    await cerrar(1, 'derrota', 800); await cerrar(1, 'invalida', 0);
    await cerrar(2, 'completada', 700);
    const r = await ranking(db, 1);
    expect(r.entries.map((e: any) => e.nickname)).toEqual(['beto_2']);
    expect(r.me).toBeNull();
    await db.close();
  });

  test('no filtra user_id ni correo; solo service_role puede ejecutarla', async () => {
    const db = await crear_base();
    await usuario(db, 1, 'ana_1'); await pais(db, 1, 'Japan', 100, 1, '2026-01-01T00:00:00Z');
    const r = await ranking(db, 1);
    expect(JSON.stringify(r)).not.toMatch(/user_id|@jugadores|00000000-0000/);
    expect(Object.keys(r.entries[0]).sort()).toEqual(['conquistados', 'estrellas_totales', 'is_me', 'nickname', 'puntos_totales', 'rank']);
    expect(Object.keys(r.me).sort()).toEqual(['conquistados', 'estrellas_totales', 'puntos_totales', 'rank']);
    for (const rol of ['anon', 'authenticated'] as const) {
      const e = await error_de(() => como(db, { rol, user_id: uid(1) }, `select public.historia_ranking($1::uuid, 20)`, [uid(1)]));
      expect(e).toMatch(/permission denied/i);
    }
    await db.close();
  });
});
