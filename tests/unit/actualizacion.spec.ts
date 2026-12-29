import { expect, test } from '@playwright/test';
import { hay_version_nueva, leer_build_publicado, origen_publicado } from '../../src/services/actualizacion';

test.describe('detección de versión nueva', () => {
  test('avisa solo cuando el build publicado es distinto del que corre', () => {
    expect(hay_version_nueva('abc123', 'abc123')).toBe(false);
    expect(hay_version_nueva('abc123', 'def456')).toBe(true);
  });
  test('sin dato de alguno de los dos lados no avisa (desarrollo, error de red, JSON raro)', () => {
    expect(hay_version_nueva('', 'def456')).toBe(false);
    expect(hay_version_nueva(undefined, 'def456')).toBe(false);
    expect(hay_version_nueva('abc123', null)).toBe(false);
    expect(hay_version_nueva('abc123', '')).toBe(false);
    expect(hay_version_nueva('abc123', 42)).toBe(false);
  });
  test('leer_build_publicado: pide version.json sin caché y devuelve el build', async () => {
    let pedido: { url: string; cache?: RequestCache } | null = null;
    const f = (async (url: string, init?: RequestInit) => { pedido = { url, cache: init?.cache }; return new Response(JSON.stringify({ build: 'zzz999', version: '1.4.0' })); }) as unknown as typeof fetch;
    expect(await leer_build_publicado('./', f)).toBe('zzz999');
    expect(pedido!.url.startsWith('./version.json?t=')).toBe(true);
    expect(pedido!.cache).toBe('no-store');
  });
  test('leer_build_publicado: errores, 404 y cuerpos inválidos dan null', async () => {
    expect(await leer_build_publicado('./', (async () => new Response('x', { status: 404 })) as unknown as typeof fetch)).toBeNull();
    expect(await leer_build_publicado('./', (async () => new Response('no es json')) as unknown as typeof fetch)).toBeNull();
    expect(await leer_build_publicado('./', (async () => new Response('{"build":7}')) as unknown as typeof fetch)).toBeNull();
    expect(await leer_build_publicado('./', (async () => { throw new Error('offline'); }) as unknown as typeof fetch)).toBeNull();
  });
});

test('la app nativa deduce el origen publicado de VITE_UPDATE_URL o de una API https; sin https no hay origen', () => {
  expect(origen_publicado({ VITE_UPDATE_URL: 'https://ejemplo.test/ruta/x' })).toBe('https://ejemplo.test/');
  expect(origen_publicado({ VITE_API_BASE_URL: 'https://api.ejemplo.test' })).toBe('https://api.ejemplo.test/');
  expect(origen_publicado({ VITE_UPDATE_URL: 'https://a.test', VITE_API_BASE_URL: 'https://b.test' })).toBe('https://a.test/');
  expect(origen_publicado({ VITE_UPDATE_URL: 'http://inseguro.test', VITE_API_BASE_URL: '' })).toBe('');
  expect(origen_publicado({})).toBe('');
});
