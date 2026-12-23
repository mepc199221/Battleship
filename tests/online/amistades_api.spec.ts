import { createHmac } from 'node:crypto';
import { expect, test } from '@playwright/test';
import type { PGlite } from '@electric-sql/pglite';
import handler, { fijar_fabrica_cliente } from '../../api/friends/[accion]';
import type { cliente_rpc } from '../../api/_lib/amigos';
import type { peticion_api, respuesta_api } from '../../api/_lib/handler';
import { aplicar_migraciones, como, crear_base } from './harness';

const secreto = 'secreto-de-prueba-generado-en-el-test';
const ana = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const beto = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const caro = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function token(sub: string): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const c = b64({ alg: 'HS256', typ: 'JWT' });
  const p = b64({ sub, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 600 });
  return `${c}.${p}.${createHmac('sha256', secreto).update(`${c}.${p}`).digest('base64url')}`;
}
const sub_de = (jwt: string) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString()).sub as string;

/** Doble del cliente Supabase: ejecuta la RPC en PGlite con la identidad del JWT, igual que PostgREST. */
function cliente_pglite(db: PGlite, jwt: string): cliente_rpc {
  return {
    async rpc(nombre, args = {}) {
      const claves = Object.keys(args);
      const llamada = `public.${nombre}(${claves.map((k, i) => `${k} => $${i + 1}`).join(', ')})`;
      try {
        const filas = await como<{ r: unknown }>(db, { rol: 'authenticated', user_id: sub_de(jwt) },
          nombre === 'list_friendships' ? `select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) as r from ${llamada} t` : `select ${llamada} as r`,
          claves.map((k) => args[k]), { commit: true });
        return { data: filas[0].r, error: null };
      } catch (e) {
        return { data: null, error: { message: (e as Error).message } };
      }
    },
  };
}

async function llamar(metodo: string, accion: string, quien: string | null, opciones: { body?: unknown; query?: Record<string, string> } = {}) {
  const salida = { estado: 0, cuerpo: undefined as any };
  const res: respuesta_api = {
    status(n) { salida.estado = n; return res; },
    json(c) { salida.cuerpo = c; },
    setHeader() {},
  };
  const req: peticion_api = { method: metodo, headers: quien ? { authorization: `Bearer ${token(quien)}` } : {}, body: opciones.body, query: { accion, ...opciones.query } };
  await handler(req, res);
  return salida;
}

async function crear(): Promise<PGlite> {
  const db = await crear_base({ migrar: false });
  await db.exec(`create table public.profiles (id uuid primary key references auth.users(id), nickname text unique, friend_code text unique, general_seed text);
    alter table public.profiles enable row level security;`);
  await aplicar_migraciones(db);
  for (const [id, a, c] of [[ana, 'Ana', 'ANA111'], [beto, 'Beto', 'BETO22'], [caro, 'Caro', 'CARO33']]) {
    await db.exec(`insert into auth.users(id) values ('${id}')`);
    await db.exec(`insert into public.profiles values ('${id}', '${a}', '${c}', 'seed-${a}')`);
  }
  fijar_fabrica_cliente((jwt) => cliente_pglite(db, jwt));
  return db;
}

test.describe('API /api/friends/* sobre PGlite', () => {
  test.beforeEach(() => {
    process.env.SUPABASE_JWT_SECRET = secreto;
    delete process.env.SENTRY_DSN;
  });

  test('flujo completo: solicitar, ver, aceptar, listar, eliminar', async () => {
    const db = await crear();
    const s = await llamar('POST', 'request', ana, { body: { target: 'beto22' } });
    expect(s).toMatchObject({ estado: 200, cuerpo: { result: 'sent' } });
    const de_beto = await llamar('GET', 'list', beto);
    expect(de_beto.cuerpo).toMatchObject({ my_code: 'BETO22', my_nickname: 'Beto', friends: [], incoming: [{ user: { nickname: 'Ana', user_id: ana, general_seed: 'seed-Ana' } }] });
    const id = de_beto.cuerpo.incoming[0].id;
    expect((await llamar('POST', 'respond', beto, { body: { id, accept: true } })).estado).toBe(200);
    expect((await llamar('GET', 'list', ana)).cuerpo.friends).toEqual([{ user_id: beto, nickname: 'Beto', general_seed: 'seed-Beto' }]);
    // La respuesta nunca contiene correo ni campos de perfil extra.
    expect(Object.keys((await llamar('GET', 'list', ana)).cuerpo.friends[0]).sort()).toEqual(['general_seed', 'nickname', 'user_id']);
    expect((await llamar('POST', 'remove', ana, { body: { user_id: beto } })).estado).toBe(200);
    expect((await llamar('GET', 'list', ana)).cuerpo.friends).toEqual([]);
    await db.close();
  });

  test('solicitud cruzada responde accepted; invitación devuelve solo apodo y código', async () => {
    const db = await crear();
    await llamar('POST', 'request', ana, { body: { target: 'BETO22' } });
    expect((await llamar('POST', 'request', beto, { body: { target: 'ANA111' } })).cuerpo.result).toBe('accepted');
    const inv = await llamar('GET', 'invite', caro, { query: { code: 'ANA111' } });
    expect(inv.cuerpo).toEqual({ code: 'ANA111', nickname: 'Ana', general_seed: 'seed-Ana', is_self: false });
    await db.close();
  });

  test('errores con código estable y estado HTTP; bloqueado = mismo error que inexistente', async () => {
    const db = await crear();
    const e = (r: { cuerpo: any }) => r.cuerpo.error;
    expect(e(await llamar('POST', 'request', ana, { body: { target: 'ANA111' } }))).toMatchObject({ code: 'self_request', message: 'No puedes agregarte a ti mismo' });
    const inexistente = await llamar('POST', 'request', ana, { body: { target: 'NOPE' } });
    expect(inexistente).toMatchObject({ estado: 404, cuerpo: { error: { code: 'not_found', message: 'No encontramos a ese jugador' } } });
    await llamar('POST', 'block', beto, { body: { user_id: ana } });
    expect(await llamar('POST', 'request', ana, { body: { target: 'BETO22' } })).toEqual(inexistente);
    const ajena = await llamar('POST', 'request', caro, { body: { target: 'ANA111' } });
    expect(ajena.estado).toBe(200);
    const id = (await llamar('GET', 'list', ana)).cuerpo.incoming[0].id;
    expect(await llamar('POST', 'respond', beto, { body: { id, accept: true } })).toMatchObject({ estado: 404, cuerpo: { error: { code: 'request_not_found' } } });
    await db.close();
  });

  test('validación de entrada, método, autenticación y rutas desconocidas', async () => {
    const db = await crear();
    expect((await llamar('GET', 'list', null)).estado).toBe(401);
    expect((await llamar('POST', 'list', ana)).estado).toBe(405);
    expect((await llamar('GET', 'request', ana)).estado).toBe(405);
    expect((await llamar('GET', 'nada', ana)).estado).toBe(404);
    expect((await llamar('GET', 'constructor', ana)).estado).toBe(404);
    expect((await llamar('POST', 'request', ana, { body: {} })).cuerpo.error.code).toBe('invalid_request');
    expect((await llamar('POST', 'respond', ana, { body: { id: 'no-uuid', accept: true } })).cuerpo.error.code).toBe('invalid_request');
    expect((await llamar('POST', 'respond', ana, { body: { id: ana, accept: 'si' } })).cuerpo.error.code).toBe('invalid_request');
    expect((await llamar('POST', 'block', ana, { body: { user_id: "x'; drop" } })).cuerpo.error.code).toBe('invalid_request');
    expect((await llamar('GET', 'invite', ana)).cuerpo.error.code).toBe('invalid_request');
    await db.close();
  });
});
