import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { expect, test } from '@playwright/test';

const raiz = process.cwd();
const config = JSON.parse(readFileSync(join(raiz, 'vercel.json'), 'utf8')) as {
  rewrites: { source: string; destination: string }[];
};

function archivos_api(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === '_lib' ? [] : archivos_api(p);
    return p.endsWith('.ts') ? [relative(raiz, p).replaceAll('\\', '/')] : [];
  });
}
const funciones = archivos_api(join(raiz, 'api'));

/** Resuelve una URL pública (sin query) como Vercel: archivo exacto, rewrite y luego ruta dinámica. Devuelve archivo y acción. */
function resolver(url: string): { archivo: string; accion?: string } | undefined {
  const buscar = (ruta: string): { archivo: string; accion?: string } | undefined => {
    const exacto = `${ruta.slice(1)}.ts`;
    if (funciones.includes(exacto)) return { archivo: exacto };
    const partes = ruta.slice(1).split('/');
    const accion = partes.pop() as string;
    const dinamico = `${partes.join('/')}/[accion].ts`;
    return funciones.includes(dinamico) ? { archivo: dinamico, accion } : undefined;
  };
  for (const r of config.rewrites) {
    const nombres: string[] = [];
    const re = new RegExp('^' + r.source.replace(/:(\w+)/g, (_m, n: string) => (nombres.push(n), '([^/]+)')) + '$');
    const m = re.exec(url);
    if (!m) continue;
    let destino = r.destination;
    nombres.forEach((n, i) => (destino = destino.replace(`:${n}`, m[i + 1])));
    return buscar(destino);
  }
  return buscar(url);
}

const publicas: [string, string, string?][] = [
  ['/api/auth/register', 'api/auth/[accion].ts', 'register'],
  ['/api/auth/login', 'api/auth/[accion].ts', 'login'],
  ['/api/auth/change-password', 'api/auth/[accion].ts', 'change-password'],
  ['/api/auth/logout-all', 'api/auth/[accion].ts', 'logout-all'],
  ['/api/account', 'api/account.ts'],
  ['/api/salud', 'api/salud.ts'],
  ['/api/rooms', 'api/rooms/[accion].ts', 'crear'],
  ...['join', 'ready', 'shoot', 'state', 'heartbeat', 'tick', 'abandon', 'rematch', 'challenge'].map(
    (a): [string, string, string] => [`/api/rooms/${a}`, 'api/rooms/[accion].ts', a],
  ),
  ['/api/rooms/chat', 'api/chat/[accion].ts', 'mensajes'],
  ['/api/rooms/chat/report', 'api/chat/[accion].ts', 'report'],
  ['/api/friends', 'api/friends/[accion].ts', 'list'],
  ...['invite', 'request', 'respond', 'cancel', 'remove', 'block', 'unblock'].map(
    (a): [string, string, string] => [`/api/friends/${a}`, 'api/friends/[accion].ts', a],
  ),
  ['/api/ranking', 'api/matches/[accion].ts', 'ranking'],
  ['/api/matches', 'api/matches/[accion].ts', 'list'],
  ['/api/matches/export', 'api/matches/[accion].ts', 'export'],
];

test('el número de funciones serverless es ≤ 10 (límite Hobby: 12)', () => {
  expect(funciones.length).toBeLessThanOrEqual(10);
});

for (const [url, archivo, accion] of publicas) {
  test(`la URL pública ${url} se resuelve a ${archivo}`, () => {
    const r = resolver(url);
    expect(r?.archivo).toBe(archivo);
    expect(existsSync(join(raiz, archivo))).toBe(true);
    if (accion) expect(r?.accion).toBe(accion);
  });
}

test('los rewrites de vercel.json apuntan a archivos existentes', () => {
  for (const r of config.rewrites.filter((x) => x.destination.startsWith('/api/'))) {
    const destino = r.destination.replace(/:\w+/g, 'x');
    expect(resolver(destino), r.source).toBeDefined();
  }
});
