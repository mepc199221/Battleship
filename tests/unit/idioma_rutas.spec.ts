import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { parse_online_route } from '../../src/online/app/online_routes';

interface vercel_config {
  rewrites: { source: string; destination: string }[];
  redirects: { source: string; destination: string; permanent: boolean }[];
  headers: { source: string; headers: { key: string; value: string }[] }[];
}
const config = JSON.parse(readFileSync('vercel.json', 'utf8')) as vercel_config;

/** Patrón de Vercel (`:nombre` y `:nombre(a|b)`) → expresión regular exacta. */
function patron(source: string): RegExp {
  const re = source.replace(/:(\w+)\(([^)]+)\)/g, '($2)').replace(/:(\w+)/g, '[^/]+');
  return new RegExp(`^${re}$`);
}
/** Destino de una ruta: redirección, rewrite o `null` (archivo estático / 404). */
function resolver(ruta: string): { tipo: 'redirect' | 'rewrite'; destino: string } | null {
  const r = config.redirects.find((x) => patron(x.source).test(ruta));
  if (r) return { tipo: 'redirect', destino: r.destination };
  const w = config.rewrites.find((x) => patron(x.source).test(ruta));
  return w ? { tipo: 'rewrite', destino: w.destination } : null;
}

test.describe('idioma · rutas con prefijo (vercel.json)', () => {
  test('/es y /en (y sus salas e invitaciones) se reescriben a index.html', () => {
    for (const lang of ['es', 'en']) {
      for (const ruta of [`/${lang}`, `/${lang}/`, `/${lang}/sala/ABC123`, `/${lang}/invitar/CODIGO`]) {
        expect(resolver(ruta), ruta).toEqual({ tipo: 'rewrite', destino: '/index.html' });
      }
    }
  });

  test('las rutas sin prefijo siguen funcionando', () => {
    expect(resolver('/sala/ABC123')?.destino).toBe('/index.html');
    expect(resolver('/invitar/CODIGO')?.destino).toBe('/index.html');
  });

  test('rewrites explícitos: un prefijo no válido o un recurso bajo prefijo NO devuelven index.html', () => {
    for (const ruta of ['/fr', '/fr/', '/en/manifest.webmanifest', '/en/demo/partida.mp4', '/en/assets/index-x.js', '/en/favicon.svg', '/es/sw.js', '/en/version.json', '/enemigo']) {
      expect(resolver(ruta), ruta).toBeNull();
    }
  });

  test('/spa y /eng redirigen (no permanente) a /es y /en', () => {
    expect(resolver('/spa')).toEqual({ tipo: 'redirect', destino: '/es' });
    expect(resolver('/eng')).toEqual({ tipo: 'redirect', destino: '/en' });
    expect(config.redirects.every((r) => r.permanent === false)).toBe(true);
  });

  test('las cabeceras (CSP, COOP, HSTS…) siguen aplicando a todas las rutas y sw.js/version.json a la raíz sin caché', () => {
    const global = config.headers.find((h) => h.source === '/(.*)')!;
    expect(global.headers.map((h) => h.key)).toEqual(expect.arrayContaining(['Content-Security-Policy', 'Cross-Origin-Opener-Policy', 'Strict-Transport-Security', 'X-Frame-Options']));
    const csp = global.headers.find((h) => h.key === 'Content-Security-Policy')!.value;
    expect(csp).toContain("default-src 'self'");
    const sw = config.headers.find((h) => h.source === '/(sw.js|version.json)')!;
    expect(sw.headers[0].value).toContain('no-store');
  });
});

test.describe('idioma · online_routes con prefijo', () => {
  test('/en/sala/ABC123 y /sala/ABC123 dan la misma ruta', () => {
    expect(parse_online_route('/en/sala/ABC123')).toEqual({ kind: 'room', code: 'ABC123' });
    expect(parse_online_route('/es/sala/abc123')).toEqual({ kind: 'room', code: 'ABC123' });
    expect(parse_online_route('/sala/ABC123')).toEqual(parse_online_route('/en/sala/ABC123'));
  });

  test('invitaciones con y sin prefijo', () => {
    expect(parse_online_route('/en/invitar/CODIGO')).toEqual({ kind: 'invite', code: 'CODIGO' });
    expect(parse_online_route('/invitar/CODIGO')).toEqual({ kind: 'invite', code: 'CODIGO' });
  });

  test('portada con prefijo y prefijos no válidos no son rutas online', () => {
    expect(parse_online_route('/en/')).toBeNull();
    expect(parse_online_route('/en')).toBeNull();
    expect(parse_online_route('/fr/sala/ABC123')).toBeNull();
    expect(parse_online_route('/')).toBeNull();
  });
});
