import { expect, test } from '@playwright/test';
import { createHmac } from 'node:crypto';
import type { peticion_api, respuesta_api } from '../../api/_lib/handler';
import { crear_handlers_historia, tamano_ranking, type almacen_historia, type ranking_crudo } from '../../api/_lib/historia/servicio';

const secreto = 'secreto-de-prueba-generado-en-el-test';
const yo = '0b1f6c1e-6c9e-4f43-9a55-3f1b2f5d7a10';

function token(sub: string): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const c = b64({ alg: 'HS256', typ: 'JWT' });
  const p = b64({ sub, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 600 });
  return `${c}.${p}.${createHmac('sha256', secreto).update(`${c}.${p}`).digest('base64url')}`;
}

async function llamar(h: (req: peticion_api, res: respuesta_api) => Promise<void>, metodo: string, sub: string | null) {
  const salida = { estado: 0, cuerpo: undefined as any };
  const res: respuesta_api = { status(n) { salida.estado = n; return res; }, json(c) { salida.cuerpo = c; }, setHeader() {} };
  await h({ method: metodo, headers: sub ? { authorization: `Bearer ${token(sub)}` } : {}, body: undefined, query: {} }, res);
  return salida;
}

function montar(crudo: unknown) {
  const pedidos: { user: string; limite: number }[] = [];
  const almacen = { async ranking(user: string, limite: number) { pedidos.push({ user, limite }); return crudo as ranking_crudo; } } as unknown as almacen_historia;
  const h = crear_handlers_historia({ almacen, simular: () => { throw new Error('no'); }, nivel_de_pais: () => undefined, semilla: () => 1, ahora: () => 0 });
  return { h, pedidos };
}

test.describe('historia · ranking global (handler)', () => {
  test.beforeEach(() => { process.env.SUPABASE_JWT_SECRET = secreto; delete process.env.SENTRY_DSN; });

  test('exige sesión y solo admite GET', async () => {
    const { h, pedidos } = montar({ entries: [], me: null, total_jugadores: 0 });
    expect((await llamar(h.ranking, 'GET', null)).estado).toBe(401);
    expect((await llamar(h.ranking, 'POST', yo)).estado).toBe(405);
    expect(pedidos).toHaveLength(0);
  });

  test('pide el top 20 con la identidad del token y devuelve solo los campos públicos', async () => {
    const entrada = { rank: 1, nickname: 'ana_1', puntos_totales: 900, estrellas_totales: 3, conquistados: 1, is_me: true, user_id: 'SECRETO', email: 'a@b.c' };
    const { h, pedidos } = montar({ entries: [entrada], me: { rank: 1, puntos_totales: 900, estrellas_totales: 3, conquistados: 1, user_id: 'SECRETO' }, total_jugadores: 1 });
    const r = await llamar(h.ranking, 'GET', yo);
    expect(r.estado).toBe(200);
    expect(pedidos).toEqual([{ user: yo, limite: tamano_ranking }]);
    expect(tamano_ranking).toBe(20);
    expect(r.cuerpo).toEqual({
      entries: [{ rank: 1, nickname: 'ana_1', puntos_totales: 900, estrellas_totales: 3, conquistados: 1, is_me: true }],
      me: { rank: 1, puntos_totales: 900, estrellas_totales: 3, conquistados: 1 },
      total_jugadores: 1,
    });
    expect(JSON.stringify(r.cuerpo)).not.toMatch(/SECRETO|user_id|email/);
  });

  test('sin conquistas: me es null y la lista puede venir vacía; nunca pasa de 20', async () => {
    const muchas = Array.from({ length: 30 }, (_, i) => ({ rank: i + 1, nickname: `j${i}`, puntos_totales: 100 - i, estrellas_totales: 0, conquistados: 1, is_me: false }));
    const { h } = montar({ entries: muchas, me: null, total_jugadores: 30 });
    const r = await llamar(h.ranking, 'GET', yo);
    expect(r.cuerpo.me).toBeNull();
    expect(r.cuerpo.entries).toHaveLength(20);
    expect(r.cuerpo.total_jugadores).toBe(30);
  });
});
