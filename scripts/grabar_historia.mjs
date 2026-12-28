// Graba el metraje REAL del modo historia (390x844, factor 2) para el clip «Reto: Modo historia»:
//   video/public/generado/historia/toma_ruta.mp4   (mapa con candados + navegación manual: rocas, barcos, misil, cambio de carril)
//   video/public/generado/historia/toma_victoria.mp4 (ruta rápida con piloto automático: jefe, panel de victoria y mapa con conquistas)
//   video/public/generado/historia/marcas_historia.json (eventos con su tiempo en segundos desde el inicio de cada toma)
// Solo usa el modo sin sesión y los ganchos de pruebas (nunca en producción). Uso: node scripts/grabar_historia.mjs
//   BASE=http://localhost:5321 node scripts/grabar_historia.mjs   (usa un servidor ya levantado)  ·  PW_PORT=5321 (puerto propio)
import { chromium } from '@playwright/test';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const puerto = process.env.PW_PORT ?? '5321';
const base = process.env.BASE ?? `http://localhost:${puerto}`;
const salida = join('video', 'public', 'generado', 'historia');
const crudo = join('node_modules', '.cache', 'historia_crudo');
mkdirSync(salida, { recursive: true });
rmSync(crudo, { recursive: true, force: true });
mkdirSync(crudo, { recursive: true });

let servidor = null;
if (!process.env.BASE) {
  servidor = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'dev', '--', '--port', puerto, '--strictPort'], {
    stdio: 'ignore',
    shell: process.platform === 'win32',
    // Igual que playwright.config.ts: nunca leer el .env local (claves reales)
    env: { ...process.env, VITE_ONLINE: '', VITE_API_BASE_URL: '', VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '', VITE_SENTRY_DSN: '', VITE_TURNSTILE_SITE_KEY: '', VITE_APP_ENV: '' },
  });
  for (let i = 0; i < 90; i++) {
    try { if ((await fetch(base)).ok) break; } catch { /* arrancando */ }
    await new Promise((r) => setTimeout(r, 1000));
  }
}
const navegador = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--force-device-scale-factor=2', '--window-size=390,844'] });
// Calentamiento: Vite compila al primer acceso (Three.js, mapa); así las tomas no incluyen esperas de carga.
{
  const c = await navegador.newContext({ viewport: null });
  const p = await c.newPage();
  await p.goto(`${base}/?test_mode=true`);
  await p.getByTestId('mode-historia').click();
  await p.getByTestId('historia-select-pais').selectOption('Afghanistan');
  await p.getByTestId('historia-zarpar').click();
  await p.getByTestId('historia-escena').waitFor();
  await p.waitForTimeout(4000);
  await c.close();
}
const marcas = {};

const ffmpeg = (() => {
  // ffmpeg del PATH o, en Windows, el de winget (Gyan.FFmpeg), como el resto de scripts de video
  if (spawnSync('ffmpeg', ['-version']).status === 0) return 'ffmpeg';
  const base_w = join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet', 'Packages');
  for (const d of existsSync(base_w) ? readdirSync(base_w).filter((x) => x.startsWith('Gyan.FFmpeg')) : []) {
    const sub = readdirSync(join(base_w, d)).find((x) => x.startsWith('ffmpeg-'));
    if (sub) return join(base_w, d, sub, 'bin', 'ffmpeg.exe');
  }
  throw new Error('No se encontró ffmpeg (winget install Gyan.FFmpeg).');
})();

/** Toma: captura de cuadros con el «screencast» del navegador a la resolución REAL del dispositivo (390x844 CSS x2 = 780x1688).
 *  (recordVideo de Playwright no escala hacia arriba: rellena de gris.) Los cuadros se guardan con su marca de tiempo y se
 *  ensamblan con ffmpeg a 25 fps constantes en toma_<nombre>.mp4 (H.264 de alta calidad, solo para el montaje). */
async function toma(nombre, fn) {
  // viewport: null + --force-device-scale-factor=2: el screencast entrega cuadros de 780x1688 (con la emulación de Playwright saldrían de 390x844)
  const ctx = await navegador.newContext({ viewport: null, locale: 'es-ES' });
  const page = await ctx.newPage();
  const dir = resolve(crudo, nombre);
  mkdirSync(dir, { recursive: true });
  const cdp = await ctx.newCDPSession(page);
  const cuadros = [];
  cdp.on('Page.screencastFrame', async (e) => {
    const f = join(dir, `${String(cuadros.length).padStart(5, '0')}.jpg`);
    cuadros.push({ f, ts: e.metadata.timestamp });
    writeFileSync(f, Buffer.from(e.data, 'base64'));
    await cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => undefined);
  });
  const lista = [];
  const mk = (tipo, extra = {}) => lista.push({ abs: Date.now() / 1000, tipo, ...extra });
  const pausa = (ms) => page.waitForTimeout(ms);
  await page.route('**/api/historia/**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
  const errores = [];
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  page.on('pageerror', (e) => errores.push(e.message));
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 780, maxHeight: 1688, everyNthFrame: 1 });
  await fn({ page, mk, pausa });
  mk('fin_cuadros');
  await cdp.send('Page.stopScreencast');
  await ctx.close();
  const t0 = cuadros[0].ts;
  const fin = lista.at(-1).abs - t0;
  const concat = cuadros.map((c, i) => `file '${c.f.replace(/\\/g, '/')}'\nduration ${(((cuadros[i + 1]?.ts ?? t0 + fin) - c.ts)).toFixed(4)}`).join('\n');
  writeFileSync(resolve(dir, 'lista.txt'), `${concat}\nfile '${cuadros.at(-1).f.replace(/\\/g, '/')}'\n`);
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', resolve(dir, 'lista.txt'), '-vf', 'fps=25,format=yuv420p', '-c:v', 'libx264', '-crf', '14', '-preset', 'medium', '-movflags', '+faststart', join(salida, `toma_${nombre}.mp4`)]);
  if (r.status !== 0) throw new Error(`ffmpeg falló: ${r.stderr}`);
  const dt = cuadros.length > 1 ? (cuadros.at(-1).ts - t0) / (cuadros.length - 1) : 0;
  marcas[nombre] = { marcas: lista.map(({ abs, ...x }) => ({ t: +(abs - t0).toFixed(2), ...x })), duracion: +fin.toFixed(2), cuadros: cuadros.length, fps_medio: +(1 / dt).toFixed(1), errores };
}

const entrar = async ({ page, pausa, mk }, extra = '') => {
  await page.goto(`${base}/?test_mode=true${extra}`);
  await page.getByTestId('mode-historia').waitFor();
  await pausa(900);
  await page.getByTestId('mode-historia').click();
  await page.getByTestId('screen-historia').waitFor();
  mk('mapa');
  await pausa(1800);
};
const zarpar = async ({ page, pausa, mk }, pais) => {
  // Un país bloqueado del mapa (Japón: Élite) muestra el candado y el aviso; después el abierto (Afganistán: Recluta).
  await page.getByTestId('country-japan').dispatchEvent('click');
  await pausa(2200);
  mk('bloqueado', { pais: 'Japan' });
  await page.getByTestId('historia-select-pais').selectOption(pais);
  await pausa(1400);
  mk('pais_elegido', { pais });
  await page.getByTestId('historia-zarpar').click();
  await page.getByTestId('historia-escena').waitFor();
  mk('zarpa');
};

// TOMA 1: mapa con candados y navegación manual (velocidad normal)
await toma('ruta', async (c) => {
  const { page, mk, pausa } = c;
  await entrar(c);
  await zarpar(c, 'Afghanistan');
  await page.waitForFunction(() => (window.__historia__?.objetos().length ?? 0) > 0, undefined, { timeout: 30_000 });
  const caja = await page.getByTestId('historia-escena').boundingBox();
  const vistos = new Set();
  let carril = 0;
  const fin = Date.now() + 36_000;
  let ult_carril = Date.now();
  while (Date.now() < fin) {
    const objs = await page.evaluate(() => window.__historia__?.objetos() ?? []);
    for (const o of objs) if (!vistos.has(o.tipo)) { vistos.add(o.tipo); mk('objeto', { clase: o.tipo }); }
    const o = objs.filter((x) => x.vida > 0).sort((a, b) => b.y - a.y)[0];
    if (Date.now() - ult_carril > 6000) {
      await page.getByTestId(carril % 2 ? 'historia-izq' : 'historia-der').click();
      mk('carril', { dir: carril % 2 ? 'izq' : 'der' });
      carril++;
      ult_carril = Date.now();
    } else if (o) {
      const vida = o.vida;
      await page.mouse.click(caja.x + o.x * caja.width, caja.y + o.y * caja.height);
      mk('disparo', { clase: o.tipo, vida });
    }
    await pausa(450);
  }
  mk('fin_toma');
});

// TOMA 2: ruta rápida con piloto automático hasta la victoria, y vuelta al mapa con la conquista
await toma('victoria', async (c) => {
  const { page, mk, pausa } = c;
  await entrar(c, '&historia_rapida=1');
  await zarpar(c, 'Afghanistan');
  await page.evaluate(() => window.__historia__.autojugar(true));
  const vistos = new Set();
  const limite = Date.now() + 60_000;
  while (Date.now() < limite && !(await page.getByTestId('historia-fin').isVisible())) {
    const objs = await page.evaluate(() => window.__historia__?.objetos() ?? []);
    for (const o of objs) if (!vistos.has(o.tipo)) { vistos.add(o.tipo); mk('objeto', { clase: o.tipo }); }
    await pausa(200);
  }
  mk('panel_fin', { resultado: await page.getByTestId('historia-fin').getAttribute('data-resultado') });
  await pausa(3500);
  await page.getByTestId('historia-volver').click();
  await page.getByTestId('screen-historia').waitFor();
  mk('mapa_conquista');
  await pausa(1500);
  await page.getByTestId('historia-select-pais').selectOption('Afghanistan');
  await pausa(2200);
  mk('conquistado');
  await page.getByTestId('country-armenia').dispatchEvent('click');
  await pausa(2200);
  mk('abierto_nuevo');
  mk('fin_toma');
});

await navegador.close();
servidor?.kill();
writeFileSync(join(salida, 'marcas_historia.json'), JSON.stringify(marcas, null, 1));
for (const [k, v] of Object.entries(marcas)) console.log(k, v.duracion, 's', v.cuadros, 'cuadros', v.fps_medio, 'fps', v.marcas.filter((m) => m.tipo !== 'disparo').map((m) => `${m.t}:${m.tipo}${m.clase ? '/' + m.clase : ''}`).join(' '), v.errores.length ? `ERRORES ${v.errores}` : '');
console.log(readdirSync(salida).join(', '));
