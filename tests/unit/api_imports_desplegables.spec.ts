import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * En Vercel solo se despliegan `api/` y lo que importen desde `src/`: `scripts/`, `tests/` o `vault/` no existen
 * en la función. Un import ahí provoca FUNCTION_INVOCATION_FAILED en producción y pasa todas las pruebas locales.
 */
const raiz = path.resolve(process.cwd());

function archivos(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const ruta = path.join(dir, e.name);
    return e.isDirectory() ? archivos(ruta) : /\.(ts|tsx)$/.test(e.name) ? [ruta] : [];
  });
}

function importados(archivo: string): string[] {
  const texto = fs.readFileSync(archivo, 'utf-8');
  const re = /(?:^|\n)\s*(?:import|export)\s+(?!type\b)[^;'"]*?from\s+['"](\.[^'"]+)['"]|(?:^|\n)\s*import\s+['"](\.[^'"]+)['"]/g;
  const salida: string[] = [];
  for (const m of texto.matchAll(re)) salida.push(m[1] ?? m[2]);
  return salida;
}

function resolver(desde: string, spec: string): string | null {
  const base = path.resolve(path.dirname(desde), spec.replace(/\.(js|ts)$/, ''));
  for (const c of [`${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) if (fs.existsSync(c)) return c;
  return null;
}

test('las funciones de api/ solo dependen de api/ y src/ (recursivamente)', () => {
  const visitados = new Set<string>();
  const fuera: string[] = [];
  const sin_extension: string[] = [];
  const pendientes = archivos(path.join(raiz, 'api'));
  while (pendientes.length) {
    const actual = pendientes.pop()!;
    if (visitados.has(actual)) continue;
    visitados.add(actual);
    for (const spec of importados(actual)) {
      const destino = resolver(actual, spec);
      if (!destino) continue;
      if (!/\.(js|ts)$/.test(spec)) sin_extension.push(`${path.relative(raiz, actual)} → ${spec}`);
      const rel = path.relative(raiz, destino).split(path.sep).join('/');
      if (!rel.startsWith('api/') && !rel.startsWith('src/')) fuera.push(`${path.relative(raiz, actual)} → ${rel}`);
      else pendientes.push(destino);
    }
  }
  expect(fuera).toEqual([]);
  // Node ESM en Vercel no resuelve imports relativos sin extensión (ERR_MODULE_NOT_FOUND): deben acabar en .js
  expect(sin_extension).toEqual([]);
  expect(visitados.size).toBeGreaterThan(20);
});
