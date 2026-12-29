// Lanzador: empaqueta balance_poderes.ts con esbuild (ya instalado con Vite) y lo ejecuta.
import { build } from 'esbuild';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const salida = join(mkdtempSync(join(tmpdir(), 'balance-')), 'balance.mjs');
await build({ entryPoints: ['scripts/balance_poderes.ts'], bundle: true, platform: 'node', format: 'esm', outfile: salida, logLevel: 'error' });
await import(pathToFileURL(salida).href);
