import { createHmac } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { crear_handler, ConEstado, type peticion_api, type respuesta_api } from '../../api/_lib/handler';
import { crear_cliente_admin } from '../../api/_lib/supabase_admin';
import salud from '../../api/salud';

const secreto = 'secreto-de-prueba-generado-en-el-test';
const usuario = '0b1f6c1e-6c9e-4f43-9a55-3f1b2f5d7a10';

function token(extra: Record<string, unknown> = {}): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const c = b64({ alg: 'HS256', typ: 'JWT' });
  const p = b64({ sub: usuario, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 600, ...extra });
  return `${c}.${p}.${createHmac('sha256', secreto).update(`${c}.${p}`).digest('base64url')}`;
}

function simular(req: Partial<peticion_api>) {
  const salida: { estado: number; cuerpo: unknown; cabeceras: Record<string, string> } = { estado: 0, cuerpo: undefined, cabeceras: {} };
  const res: respuesta_api = {
    status(n) {
      salida.estado = n;
      return res;
    },
    json(c) {
      salida.cuerpo = c;
    },
    setHeader(n, v) {
      salida.cabeceras[n] = v;
    },
  };
  return { salida, req: { method: 'GET', headers: {}, ...req } as peticion_api, res };
}

test.describe('crear_handler', () => {
  test.beforeEach(() => {
    process.env.SUPABASE_JWT_SECRET = secreto;
    delete process.env.SENTRY_DSN;
  });

  const handler = crear_handler({ metodos: ['GET'], ejecutar: async (ctx) => ({ quien: ctx.user_id }) });

  test('método no permitido → 405 method_not_allowed con cabecera Allow', async () => {
    const s = simular({ method: 'POST', headers: { authorization: `Bearer ${token()}` } });
    await handler(s.req, s.res);
    expect(s.salida.estado).toBe(405);
    expect(s.salida.cuerpo).toMatchObject({ error: { code: 'method_not_allowed' } });
    expect(s.salida.cabeceras.Allow).toBe('GET');
  });

  test('sin token → 401 unauthenticated', async () => {
    const s = simular({});
    await handler(s.req, s.res);
    expect(s.salida.estado).toBe(401);
    expect(s.salida.cuerpo).toMatchObject({ error: { code: 'unauthenticated' } });
  });

  test('token inválido → 401 invalid_token', async () => {
    const s = simular({ headers: { authorization: 'Bearer abc.def.ghi' } });
    await handler(s.req, s.res);
    expect(s.salida.estado).toBe(401);
    expect(s.salida.cuerpo).toMatchObject({ error: { code: 'invalid_token' } });
  });

  test('token válido: la identidad sale del JWT y nunca del cuerpo', async () => {
    const s = simular({
      method: 'GET',
      headers: { authorization: `Bearer ${token()}` },
      body: { user_id: 'otro-usuario' },
    });
    await handler(s.req, s.res);
    expect(s.salida.estado).toBe(200);
    expect(s.salida.cuerpo).toEqual({ quien: usuario });
  });

  test('error inesperado → 500 internal_error sin detalles internos', async () => {
    const roto = crear_handler({
      metodos: ['GET'],
      ejecutar: async () => {
        throw new Error('contraseña de la base: hunter2 en /srv/app/secreto.ts');
      },
    });
    const s = simular({ headers: { authorization: `Bearer ${token()}` } });
    await roto(s.req, s.res);
    expect(s.salida.estado).toBe(500);
    expect(JSON.stringify(s.salida.cuerpo)).not.toContain('hunter2');
    expect(s.salida.cuerpo).toMatchObject({ error: { code: 'internal_error' } });
  });

  test('ConEstado permite devolver otro estado HTTP', async () => {
    const h = crear_handler({ metodos: ['POST'], ejecutar: async () => new ConEstado(201, { code: 'ABC' }) });
    const s = simular({ method: 'POST', headers: { authorization: `Bearer ${token()}` } });
    await h(s.req, s.res);
    expect(s.salida.estado).toBe(201);
  });

  test('sin secreto JWT configurado → 500 config_error sin exponer valores', async () => {
    delete process.env.SUPABASE_JWT_SECRET;
    const s = simular({ headers: { authorization: `Bearer ${token()}` } });
    await handler(s.req, s.res);
    expect(s.salida.estado).toBe(500);
    expect(s.salida.cuerpo).toMatchObject({ error: { code: 'config_error' } });
    expect(JSON.stringify(s.salida.cuerpo)).not.toContain(secreto);
  });
});

test.describe('api/salud', () => {
  test('GET autenticado devuelve ok, user_id y entorno', async () => {
    process.env.SUPABASE_JWT_SECRET = secreto;
    process.env.VITE_APP_ENV = 'qa';
    const s = simular({ headers: { authorization: `Bearer ${token()}` } });
    await salud(s.req, s.res);
    expect(s.salida.estado).toBe(200);
    expect(s.salida.cuerpo).toEqual({ ok: true, user_id: usuario, entorno: 'qa' });
    delete process.env.VITE_APP_ENV;
  });

  test('sin token responde 401', async () => {
    const s = simular({});
    await salud(s.req, s.res);
    expect(s.salida.estado).toBe(401);
  });
});

test.describe('cliente admin de Supabase', () => {
  test('sin variables → config_error que nombra la variable pero no expone valores', () => {
    let error: unknown;
    try {
      crear_cliente_admin({ SUPABASE_URL: 'https://valor-secreto-123.example' });
    } catch (e) {
      error = e;
    }
    expect(error).toMatchObject({ code: 'config_error' });
    const mensaje = (error as Error).message;
    expect(mensaje).toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(mensaje).not.toContain('valor-secreto-123');
  });

  test('con variables crea el cliente', () => {
    const c = crear_cliente_admin({ SUPABASE_URL: 'http://127.0.0.1:54321', SUPABASE_SERVICE_ROLE_KEY: 'clave-falsa-local' });
    expect(typeof c.from).toBe('function');
  });
});
