// Prueba REAL de actualización de la PWA, por prefijo de idioma: compila dos versiones (con la base de Vercel, `/`),
// abre la A bajo cada prefijo (se instala el service worker), "publica" la B y comprueba que la página abierta avisa,
// que «Actualizar» carga la B, que la caché de la A se descarta y que el idioma del prefijo se conserva.
// El servidor imita los rewrites EXPLÍCITOS de `vercel.json` (los lee de allí): un recurso que no exista devuelve 404, nunca
// `index.html`, y la prueba falla si cualquier recurso (no documento) recibe `text/html` o un 404.
// Uso: node scripts/verificar_actualizacion_pwa.mjs [prefijo ...]   (por defecto: / /es/ /en/; compila dos veces: tarda unos minutos)
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { chromium } from '@playwright/test';

const prefijos = process.argv.slice(2).length ? process.argv.slice(2) : ['/', '/es/', '/en/'];
for (const p of prefijos) if (!/^\/((es|en)\/)?$/.test(p)) { console.error(`prefijo no válido: ${p} (use /, /es/ o /en/)`); process.exit(2); }

const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.mp4': 'video/mp4', '.webm': 'video/webm', '.vtt': 'text/vtt', '.jpg': 'image/jpeg' };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pwa-'));
const dirs = { A: path.join(tmp, 'A'), B: path.join(tmp, 'B') };
const resultados = [];
const check = (n, ok, d = '') => { resultados.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  → ' + d}`); };

// Misma lógica que Vercel para `:nombre` y `:nombre(a|b)`.
const config = JSON.parse(fs.readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
const patron = (source) => new RegExp('^' + source.replace(/:(\w+)\(([^)]+)\)/g, '($2)').replace(/:(\w+)/g, '[^/]+') + '$');
const reescrituras = config.rewrites.filter((r) => r.destination === '/index.html').map((r) => patron(r.source));
const redirecciones = config.redirects.map((r) => ({ re: patron(r.source), destino: r.destination }));

for (const k of ['A', 'B']) {
  const env = { ...process.env, VERCEL: '1' }; delete env.VERCEL_GIT_COMMIT_SHA; // base «/» como en Vercel; build_id por hora: distinto en cada compilación
  execSync(`npx vite build --outDir "${dirs[k]}" --emptyOutDir`, { stdio: 'ignore', env });
  await new Promise((r) => setTimeout(r, 1200)); // el id de build usa la hora: separa las dos compilaciones
}
const sw = (k) => fs.readFileSync(path.join(dirs[k], 'sw.js'), 'utf8').match(/const VERSION = '([^']*)'/)?.[1];
const ver = (k) => JSON.parse(fs.readFileSync(path.join(dirs[k], 'version.json'), 'utf8')).build;
check('cada build estampa un identificador distinto en sw.js', sw('A') !== sw('B') && !/dev$/.test(sw('A')) && sw('A') === `batalla-naval-${ver('A')}`, `${sw('A')} ${sw('B')}`);
const html_a = fs.readFileSync(path.join(dirs.A, 'index.html'), 'utf8');
check('index.html (build tipo Vercel) apunta a manifest, favicon e iconos con ruta absoluta', /href="\/manifest\.webmanifest"/.test(html_a) && /href="\/favicon\.svg"/.test(html_a) && /href="\/icons\/apple-touch-icon\.png"/.test(html_a), html_a.match(/<link[^>]*>/g)?.join(' '));

async function verificar(prefijo) {
  const etiqueta = prefijo === '/' ? '/' : prefijo;
  const idioma = prefijo === '/en/' ? 'en' : 'es';
  const t = (n) => `[${etiqueta}] ${n}`;
  let actual = 'A';
  const huecos = []; // recursos 404 / HTML indebido vistos por el servidor
  const pedidos = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const p = decodeURIComponent(url.pathname);
    pedidos.push(p);
    const rd = redirecciones.find((r) => r.re.test(p));
    if (rd) { res.writeHead(307, { location: rd.destino }); return res.end(); }
    const f = path.join(dirs[actual], p);
    let archivo = null;
    if (p !== '/' && fs.existsSync(f) && fs.statSync(f).isFile()) archivo = f;
    else if (p === '/' || reescrituras.some((re) => re.test(p))) archivo = path.join(dirs[actual], 'index.html');
    if (!archivo) { huecos.push(`404 ${p}`); res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('no encontrado'); }
    const sin_cache = /^\/(sw\.js|version\.json)$/.test(p);
    res.writeHead(200, { 'content-type': tipos[path.extname(archivo)] ?? 'application/octet-stream', 'cache-control': sin_cache ? 'no-cache, no-store, must-revalidate' : 'no-cache' });
    res.end(fs.readFileSync(archivo));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 }, locale: 'es-ES' });
    await ctx.addInitScript((lang) => { try { localStorage.setItem('battleship.tour_visto', '1'); if (lang) localStorage.setItem('battleship.idioma', lang); } catch {} }, prefijo === '/' ? 'es' : null);
    const page = await ctx.newPage();
    page.on('response', (r) => {
      const tipo = r.request().resourceType();
      if (['image', 'media', 'script', 'stylesheet', 'manifest', 'font'].includes(tipo) && (r.headers()['content-type'] ?? '').includes('text/html')) huecos.push(`HTML como ${tipo}: ${r.url()}`);
    });
    await page.goto(base + prefijo);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 20000 }).catch(async () => { await page.reload(); });
    check(t('la portada carga bajo el prefijo'), await page.getByTestId('home-page').isVisible().catch(() => false) || (await page.getByTestId('screen-map').count()) > 0);
    check(t(`<html lang> es «${idioma}»`), (await page.evaluate(() => document.documentElement.lang)) === idioma);
    const caches_a = await page.evaluate(() => caches.keys());
    check(t('la versión A instala su service worker y su caché'), caches_a.includes(sw('A')), JSON.stringify(caches_a));
    check(t('sin versión nueva no hay aviso'), (await page.getByTestId('update-banner').count()) === 0);
    await page.evaluate(() => { window.__marca = 'A'; });

    actual = 'B'; // se publica la versión B
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // volver a la pestaña
    const aviso = await page.getByTestId('update-banner').waitFor({ timeout: 20000 }).then(() => true, () => false);
    check(t('la página abierta detecta la versión nueva y avisa'), aviso);
    check(t(`el aviso sale en ${idioma === 'en' ? 'inglés' : 'español'}`), aviso && (await page.getByTestId('update-reload').textContent()).trim() === (idioma === 'en' ? 'Update now' : 'Actualizar ahora'));
    check(t('no recarga sola (el jugador puede estar en partida)'), (await page.evaluate(() => window.__marca)) === 'A');
    const build_visto = await page.evaluate(async () => (await (await fetch('/version.json', { cache: 'no-store' })).json()).build);
    check(t('version.json (en la raíz) ya es el de la B'), build_visto === ver('B'), build_visto);

    await page.getByTestId('update-reload').click();
    await page.waitForFunction(() => window.__marca === undefined, undefined, { timeout: 20000 }).catch(() => {}); // la marca solo desaparece si la página se recargó
    await page.waitForLoadState('load');
    check(t('tras «Actualizar» corre el código de la B (sin aviso)'), (await page.getByTestId('update-banner').count()) === 0 && (await page.evaluate(() => window.__marca)) === undefined);
    check(t('se conserva el idioma tras actualizar'), (await page.evaluate(() => document.documentElement.lang)) === idioma);
    await page.waitForFunction(([nueva, vieja]) => caches.keys().then((k) => k.includes(nueva) && !k.includes(vieja)), [sw('B'), sw('A')], { timeout: 20000 }).catch(() => {}); // el worker nuevo borra la caché vieja al activarse
    const caches_b = await page.evaluate(() => caches.keys());
    check(t('el worker nuevo crea su caché y descarta la de la versión A'), caches_b.includes(sw('B')) && !caches_b.includes(sw('A')), JSON.stringify(caches_b));
    const js = await page.evaluate(async () => (await (await fetch(location.pathname, { cache: 'no-store' })).text()).match(/assets\/index-[^"']+\.js/)?.[0]);
    const js_b = fs.readFileSync(path.join(dirs.B, 'index.html'), 'utf8').match(/assets\/index-[^"']+\.js/)?.[0];
    check(t('la página servida es la de la B'), js === js_b, `${js} vs ${js_b}`);
    check(t('sw.js y version.json se piden siempre en la raíz (nunca bajo el prefijo)'), !pedidos.some((p) => /^\/(es|en)\/(sw\.js|version\.json|manifest\.webmanifest)/.test(p)), pedidos.filter((p) => /^\/(es|en)\//.test(p)).join(' '));
    // Sin conexión (ya con la B instalada): una segunda visita pasa por el worker y guarda los recursos; después el shell guardado sirve el prefijo.
    await page.reload();
    await page.getByTestId('home-page').waitFor();
    await page.waitForTimeout(1500);
    await ctx.setOffline(true);
    const sin_red = await ctx.newPage();
    await sin_red.goto(base + prefijo).catch(() => undefined);
    check(t('sin conexión se sirve el shell guardado en el idioma del prefijo'), (await sin_red.getByTestId('home-page').isVisible().catch(() => false)) && (await sin_red.evaluate(() => document.documentElement.lang)) === idioma);
    await sin_red.close();
    await ctx.setOffline(false);
    check(t('ningún recurso devolvió 404 ni HTML en lugar del recurso'), huecos.length === 0, huecos.join(' | '));
  } finally {
    await browser.close(); server.close();
  }
}

try {
  for (const p of prefijos) await verificar(p);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`=== ${resultados.filter(Boolean).length}/${resultados.length} comprobaciones correctas (${prefijos.join(' ')}) ===`);
process.exit(resultados.every(Boolean) ? 0 : 1);
