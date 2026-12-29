import { expect, test } from '@playwright/test';
import { api_error, fetch_transport, get_access_token, renovar_si_caducada, set_access_token } from '../../src/online/http';
import { exp_del_jwt, jwt_caducado, evento_sesion_caducada } from '../../src/online/auth/renovar';

/** Cliente HTTP: renovación de sesión con refresh token (single-flight, reintento único, caducidad por `exp`). Sin red real. */

const clave = 'ba_online_session';
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (exp_s: number) => `${b64({ alg: 'HS256' })}.${b64({ exp: exp_s })}.firma`;
const ahora_s = () => Math.floor(Date.now() / 1000);

interface llamada {
  url: string;
  auth: string | null;
  body: string | null;
}

class Almacen {
  datos = new Map<string, string>();
  getItem = (k: string) => this.datos.get(k) ?? null;
  setItem = (k: string, v: string) => void this.datos.set(k, v);
  removeItem = (k: string) => void this.datos.delete(k);
}

let almacen: Almacen;
let llamadas: llamada[];
let eventos: number;
let respuesta: (l: llamada) => Response | Promise<Response>;
const original_fetch = globalThis.fetch;

const json = (status: number, cuerpo: unknown) => new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } });
const guardar = (access: string, refresh = 'refresh-viejo-123') => almacen.setItem(clave, JSON.stringify({ access_token: access, refresh_token: refresh, usuario: 'tester' }));
const guardada = () => JSON.parse(almacen.getItem(clave) ?? 'null') as { access_token: string; refresh_token: string } | null;

test.beforeEach(() => {
  almacen = new Almacen();
  llamadas = [];
  eventos = 0;
  const ventana = {
    localStorage: almacen,
    dispatchEvent: (e: Event) => {
      if (e.type === evento_sesion_caducada) eventos++;
      return true;
    },
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  };
  (globalThis as unknown as { window: unknown }).window = ventana;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const h = (init?.headers ?? {}) as Record<string, string>;
    const l = { url: String(url), auth: h.Authorization ?? null, body: (init?.body as string | undefined) ?? null };
    llamadas.push(l);
    return respuesta(l);
  }) as typeof fetch;
  set_access_token(null);
});

test.afterEach(() => {
  globalThis.fetch = original_fetch;
  delete (globalThis as unknown as { window?: unknown }).window;
  set_access_token(null);
});

/** Servidor: los datos aceptan solo el token «bueno»; refresh devuelve tokens nuevos. */
function servidor_normal(refresh: () => Response = () => json(200, { access_token: 'acc-nuevo', refresh_token: 'refresh-nuevo-456' })) {
  respuesta = (l) => {
    if (l.url.endsWith('/api/auth/refresh')) return refresh();
    return l.auth === 'Bearer acc-nuevo' ? json(200, { ok: true }) : json(401, { error: { code: 'unauthenticated', message: 'x' } });
  };
}

test.describe('renovación de sesión en el cliente HTTP', () => {
  test('401: renueva una vez, guarda tokens nuevos y reintenta la petición original una sola vez', async () => {
    guardar('acc-viejo');
    set_access_token('acc-viejo');
    servidor_normal();
    const r = await fetch_transport.request<{ ok: boolean }>('GET', '/api/historia/progreso');
    expect(r).toEqual({ ok: true });
    expect(llamadas.map((l) => l.url)).toEqual(['/api/historia/progreso', '/api/auth/refresh', '/api/historia/progreso']);
    expect(JSON.parse(llamadas[1].body!)).toEqual({ refresh_token: 'refresh-viejo-123' });
    expect(llamadas[1].auth).toBeNull(); // el refresh va por cuerpo, sin cabecera ni URL
    expect(llamadas[1].url).not.toContain('refresh-viejo');
    expect(guardada()).toMatchObject({ access_token: 'acc-nuevo', refresh_token: 'refresh-nuevo-456', usuario: 'tester' });
    expect(get_access_token()).toBe('acc-nuevo');
    expect(eventos).toBe(0);
  });

  test('single-flight: varias llamadas concurrentes con 401 comparten una sola renovación', async () => {
    guardar('acc-viejo');
    set_access_token('acc-viejo');
    let refrescos = 0;
    servidor_normal(() => {
      refrescos++;
      return json(200, { access_token: 'acc-nuevo', refresh_token: 'refresh-nuevo-456' });
    });
    const rs = await Promise.all([1, 2, 3, 4].map((i) => fetch_transport.request('GET', `/api/x${i}`)));
    expect(rs).toHaveLength(4);
    expect(refrescos).toBe(1);
  });

  test('el reintento es único: si sigue dando 401 no se renueva de nuevo y se propaga el error', async () => {
    guardar('acc-viejo');
    set_access_token('acc-viejo');
    let refrescos = 0;
    respuesta = (l) => {
      if (l.url.endsWith('/api/auth/refresh')) {
        refrescos++;
        return json(200, { access_token: 'acc-nuevo', refresh_token: 'refresh-nuevo-456' });
      }
      return json(401, { error: { code: 'unauthenticated', message: 'x' } });
    };
    await expect(fetch_transport.request('GET', '/api/x')).rejects.toMatchObject({ status: 401 });
    expect(refrescos).toBe(1);
    expect(llamadas.filter((l) => l.url === '/api/x')).toHaveLength(2);
  });

  test('refresh rechazado: se borra la sesión, token en memoria a null y se emite ba:sesion-caducada', async () => {
    guardar('acc-viejo');
    set_access_token('acc-viejo');
    servidor_normal(() => json(401, { error: { code: 'sesion_invalida', message: 'x' } }));
    const e = await fetch_transport.request('GET', '/api/x').catch((x) => x);
    expect(e).toBeInstanceOf(api_error);
    expect((e as api_error).status).toBe(401);
    expect(almacen.getItem(clave)).toBeNull();
    expect(get_access_token()).toBeNull();
    expect(eventos).toBe(1);
  });

  test('fallo transitorio (red o 5xx) conserva la sesión y no emite el evento', async () => {
    guardar('acc-viejo');
    set_access_token('acc-viejo');
    servidor_normal(() => json(503, {}));
    await expect(fetch_transport.request('GET', '/api/x')).rejects.toMatchObject({ status: 401 });
    expect(guardada()?.refresh_token).toBe('refresh-viejo-123');
    expect(eventos).toBe(0);
  });

  test('no renueva en login, register ni refresh, ni con 401 de credenciales, ni sin sesión guardada', async () => {
    guardar('acc-viejo');
    set_access_token('acc-viejo');
    respuesta = () => json(401, { error: { code: 'unauthenticated', message: 'x' } });
    for (const ruta of ['/api/auth/login', '/api/auth/register', '/api/auth/refresh']) {
      await expect(fetch_transport.request('POST', ruta, {})).rejects.toMatchObject({ status: 401 });
    }
    respuesta = () => json(401, { error: { code: 'credenciales_invalidas', message: 'x' } });
    await expect(fetch_transport.request('POST', '/api/auth/change-password', {})).rejects.toMatchObject({ code: 'credenciales_invalidas' });
    almacen.datos.clear();
    respuesta = () => json(401, { error: { code: 'unauthenticated', message: 'x' } });
    llamadas.length = 0;
    await expect(fetch_transport.request('GET', '/api/x')).rejects.toMatchObject({ status: 401 });
    expect(llamadas.some((l) => l.url.endsWith('/api/auth/refresh'))).toBe(false);
    expect(eventos).toBe(0);
  });

  test('JWT caducado: se detecta leyendo solo el exp y se renueva antes de la primera llamada (la caducada nunca se envía)', async () => {
    const caducado = jwt(ahora_s() - 600);
    expect(exp_del_jwt(caducado)).toBeLessThan(ahora_s());
    expect(jwt_caducado(caducado)).toBe(true);
    expect(jwt_caducado(jwt(ahora_s() + 3600))).toBe(false);
    expect(jwt_caducado('no-es-un-jwt')).toBe(false);
    guardar(caducado);
    set_access_token(caducado);
    servidor_normal();
    await fetch_transport.request('GET', '/api/x');
    expect(llamadas.map((l) => l.url)).toEqual(['/api/auth/refresh', '/api/x']);
    expect(llamadas.some((l) => l.auth === `Bearer ${caducado}`)).toBe(false);
  });

  test('al cargar: renovar_si_caducada renueva un token caducado y, si el servidor lo rechaza, borra la sesión con evento', async () => {
    guardar(jwt(ahora_s() - 600));
    servidor_normal();
    await renovar_si_caducada();
    expect(guardada()?.access_token).toBe('acc-nuevo');
    guardar(jwt(ahora_s() - 600));
    servidor_normal(() => json(401, { error: { code: 'sesion_invalida', message: 'x' } }));
    await renovar_si_caducada();
    expect(almacen.getItem(clave)).toBeNull();
    expect(eventos).toBe(1);
    // vigente: no hace nada
    guardar(jwt(ahora_s() + 3600));
    llamadas.length = 0;
    await renovar_si_caducada();
    expect(llamadas).toHaveLength(0);
  });
});
