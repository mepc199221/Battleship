import { expect, test } from '@playwright/test';
import { set_transport, set_access_token, get_access_token, type http_transport } from '../../src/online/http';
import { finalizar, hay_sesion, iniciar, progreso } from '../../src/online/historia/api';

test('servicio historia: rutas, cuerpo y sesión', async () => {
  const llamadas: { m: string; p: string; b?: unknown }[] = [];
  const doble: http_transport = { request: async <T>(m: string, p: string, b?: unknown) => (llamadas.push({ m, p, b }), {} as T) };
  const anterior = set_transport(doble);
  try {
    set_access_token(null);
    expect(hay_sesion()).toBe(false);
    set_access_token('tok');
    expect(hay_sesion()).toBe(true);
    await iniciar('Japan');
    await finalizar('r1', [{ t: 5, x: 0.5, y: 0.6 }], [{ t: 9, c: 1 }]);
    await finalizar('r2', [], [], [{ t: 1500 }]);
    await progreso();
    expect(llamadas).toEqual([
      { m: 'POST', p: '/api/historia/inicio', b: { country: 'Japan' } },
      { m: 'POST', p: '/api/historia/fin', b: { run_id: 'r1', eventos: [{ t: 5, x: 0.5, y: 0.6 }], carril: [{ t: 9, c: 1 }] } },
      { m: 'POST', p: '/api/historia/fin', b: { run_id: 'r2', eventos: [], carril: [], usos: [{ t: 1500 }] } },
      { m: 'GET', p: '/api/historia/progreso', b: undefined },
    ]);
  } finally {
    set_access_token(null);
    set_transport(anterior);
  }
});

test('hay_sesion reutiliza la sesión guardada del navegador si el token no está en memoria', () => {
  const almacen = new Map<string, string>();
  const previo = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    localStorage: { getItem: (k: string) => almacen.get(k) ?? null, setItem: (k: string, v: string) => void almacen.set(k, v), removeItem: (k: string) => void almacen.delete(k) },
  };
  try {
    set_access_token(null);
    expect(hay_sesion()).toBe(false);
    almacen.set('ba_online_session', JSON.stringify({ access_token: 'guardado', refresh_token: 'r', usuario: 'ana' }));
    expect(hay_sesion()).toBe(true);
    expect(get_access_token()).toBe('guardado');
  } finally {
    set_access_token(null);
    (globalThis as { window?: unknown }).window = previo;
  }
});
