// Prueba REAL de actualización de la PWA: compila dos versiones, abre la A (se instala el service worker), "publica" la B
// y comprueba que la página abierta avisa, que «Actualizar» carga la B y que la caché de la A se descarta.
// Uso: node scripts/verificar_actualizacion_pwa.mjs   (compila dos veces: tarda unos minutos)
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { chromium } from '@playwright/test';

const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.mp4': 'video/mp4', '.webm': 'video/webm', '.vtt': 'text/vtt', '.jpg': 'image/jpeg' };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pwa-'));
const dirs = { A: path.join(tmp, 'A'), B: path.join(tmp, 'B') };
const resultados = [];
const check = (n, ok, d = '') => { resultados.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  → ' + d}`); };

for (const k of ['A', 'B']) {
  const env = { ...process.env }; delete env.VERCEL_GIT_COMMIT_SHA; delete env.VERCEL; // build_id por hora: distinto en cada compilación
  execSync(`npx vite build --outDir "${dirs[k]}" --emptyOutDir`, { stdio: 'ignore', env });
  await new Promise((r) => setTimeout(r, 1200)); // el id de build usa la hora: separa las dos compilaciones
}
const sw = (k) => fs.readFileSync(path.join(dirs[k], 'sw.js'), 'utf8').match(/const VERSION = '([^']*)'/)?.[1];
const ver = (k) => JSON.parse(fs.readFileSync(path.join(dirs[k], 'version.json'), 'utf8')).build;
check('cada build estampa un identificador distinto en sw.js', sw('A') !== sw('B') && !/dev$/.test(sw('A')) && sw('A') === `batalla-naval-${ver('A')}`, `${sw('A')} ${sw('B')}`);

let actual = 'A';
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = path.join(dirs[actual], p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dirs[actual], 'index.html');
  res.writeHead(200, { 'content-type': tipos[path.extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
  res.end(fs.readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('battleship.tour_visto', '1'); } catch {} });
  const page = await ctx.newPage();
  await page.goto(base + '/');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 20000 }).catch(async () => { await page.reload(); });
  const caches_a = await page.evaluate(() => caches.keys());
  check('la versión A instala su service worker y su caché', caches_a.includes(sw('A')), JSON.stringify(caches_a));
  check('sin versión nueva no hay aviso', (await page.getByTestId('update-banner').count()) === 0);
  await page.evaluate(() => { window.__marca = 'A'; });

  actual = 'B'; // se publica la versión B
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // volver a la pestaña
  const aviso = await page.getByTestId('update-banner').waitFor({ timeout: 20000 }).then(() => true, () => false);
  check('la página abierta detecta la versión nueva y avisa', aviso);
  check('no recarga sola (el jugador puede estar en partida)', (await page.evaluate(() => window.__marca)) === 'A');
  const build_visto = await page.evaluate(async () => (await (await fetch('./version.json', { cache: 'no-store' })).json()).build);
  check('version.json del servidor ya es el de la B', build_visto === ver('B'), build_visto);

  await Promise.all([page.waitForNavigation(), page.getByTestId('update-reload').click()]);
  await page.waitForLoadState('load');
  check('tras «Actualizar ahora» corre el código de la B (sin aviso)', (await page.getByTestId('update-banner').count()) === 0 && (await page.evaluate(() => window.__marca)) === undefined);
  await page.waitForFunction((v) => caches.keys().then((k) => k.includes(v)), sw('B'), { timeout: 20000 }).catch(() => {});
  const caches_b = await page.evaluate(() => caches.keys());
  check('el worker nuevo crea su caché y descarta la de la versión A', caches_b.includes(sw('B')) && !caches_b.includes(sw('A')), JSON.stringify(caches_b));
  const html = await page.evaluate(async () => (await (await fetch('./', { cache: 'no-store' })).text()).match(/assets\/index-[^"']+\.js/)?.[0]);
  const html_b = fs.readFileSync(path.join(dirs.B, 'index.html'), 'utf8').match(/assets\/index-[^"']+\.js/)?.[0];
  check('la página servida es la de la B', html === html_b, `${html} vs ${html_b}`);
} finally {
  await browser.close(); server.close(); fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`=== ${resultados.filter(Boolean).length}/${resultados.length} comprobaciones correctas ===`);
process.exit(resultados.every(Boolean) ? 0 : 1);
