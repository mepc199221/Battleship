// Graba la partida de demostración de la portada: public/demo/partida.webm, poster.jpg y partida.es.vtt.
// Determinista: modo de prueba (flota enemiga fija, semilla fija), pausas calculadas y globos superpuestos.
// Uso: node scripts/grabar_demo.mjs            (levanta su propio servidor de Vite en el puerto 5275)
//      node scripts/grabar_demo.mjs --crudo    (metraje limpio para el video con audio: sin globos, con marcas de tiempo;
//                                               escribe video/public/generado/metraje_crudo.webm y marcas.json; ver video/README.md)
//      BASE=http://localhost:5273 node scripts/grabar_demo.mjs   (usa uno ya levantado)
import { chromium } from '@playwright/test';
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const modo_crudo = process.argv.includes('--crudo');
const salida = modo_crudo ? join('video', 'public', 'generado') : 'public/demo';
const crudo = join('node_modules', '.cache', 'demo_crudo');
mkdirSync(salida, { recursive: true });
rmSync(crudo, { recursive: true, force: true });
mkdirSync(crudo, { recursive: true });

let servidor = null;
let base = process.env.BASE;
if (!base) {
  base = 'http://localhost:5275';
  servidor = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'dev', '--', '--port', '5275', '--strictPort'], { stdio: 'ignore', shell: process.platform === 'win32' });
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {
      /* aún arrancando */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

const mock_voz = `(() => {
  const inst = [];
  function R() { this.started = false; inst.push(this); }
  R.prototype.start = function () { this.started = true; this.onstart && this.onstart(); };
  R.prototype.stop = function () { if (!this.started) return; this.started = false; this.onend && this.onend(); };
  R.prototype.abort = R.prototype.stop;
  window.SpeechRecognition = R; window.webkitSpeechRecognition = R;
  window.__decir__ = (t) => { const a = inst.filter((i) => i.started).pop(); const r = [{ transcript: t, confidence: 0.95 }]; r.isFinal = true; a.onresult({ resultIndex: 0, results: [r] }); };
})();`;

const cursor_y_globo = `document.addEventListener('DOMContentLoaded', () => {
  const css = document.createElement('style');
  css.textContent = '#demo-cursor{position:fixed;z-index:99999;width:22px;height:22px;margin:-11px 0 0 -11px;border:3px solid #fbbf24;border-radius:50%;pointer-events:none;box-shadow:0 0 12px #fbbf24;transition:transform .12s}#demo-cursor.p{transform:scale(.6);background:#fbbf2480}#demo-globo{position:fixed;z-index:99998;left:50%;top:14px;transform:translateX(-50%);max-width:80%;padding:10px 22px;border:2px solid #fbbf24;border-radius:8px;background:#06130dee;color:#fbbf24;font:700 26px Bahnschrift,"Arial Narrow",sans-serif;letter-spacing:.02em;pointer-events:none;opacity:0;transition:opacity .25s;text-align:center}#demo-globo.v{opacity:1}';
  document.head.appendChild(css);
  const c = document.createElement('div'); c.id = 'demo-cursor'; c.style.left = '-50px'; document.body.appendChild(c);
  const g = document.createElement('div'); g.id = 'demo-globo'; document.body.appendChild(g);
  addEventListener('mousemove', (e) => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; }, true);
  addEventListener('mousedown', () => c.classList.add('p'), true);
  addEventListener('mouseup', () => c.classList.remove('p'), true);
  window.__globo__ = (t) => { g.textContent = t; g.classList.toggle('v', !!t && !window.__sin_globo__); };
});`;

const navegador = await chromium.launch();
// Calentamiento: Vite compila al primer acceso; así la grabación no empieza con la pantalla en blanco.
const calentar = await navegador.newPage();
await calentar.goto(`${base}/?test_mode=true&inicio=on`);
await calentar.getByTestId('home-page').waitFor();
await calentar.close();
const contexto = await navegador.newContext({
  viewport: { width: 1280, height: 720 },
  locale: 'es-ES',
  recordVideo: { dir: crudo, size: { width: 1280, height: 720 } },
});
await contexto.addInitScript(mock_voz);
if (modo_crudo) await contexto.addInitScript('window.__sin_globo__ = true;');
await contexto.addInitScript(cursor_y_globo);
const page = await contexto.newPage();
const t0 = Date.now();
const cues = [];
const marcas = []; // modo crudo: eventos con su tiempo (s) y caja en pantalla para sincronizar efectos y señales
const ahora = () => (Date.now() - t0) / 1000;
const pausa = (ms) => page.waitForTimeout(ms);

/** Globo en pantalla (resumen corto) y línea de subtítulo (narración) con su tiempo en el vídeo. */
let abierta = null;
function cerrar_cue() {
  if (abierta) cues.push([abierta.inicio, (Date.now() - t0) / 1000 - 0.15, abierta.texto]);
  abierta = null;
}
async function escena(globo, subtitulo, ms) {
  cerrar_cue();
  marcas.push({ t: +ahora().toFixed(3), tipo: 'escena', globo });
  await page.evaluate((t) => window.__globo__ && window.__globo__(t), globo);
  abierta = { inicio: (Date.now() - t0) / 1000, texto: subtitulo };
  if (ms) await pausa(ms);
}
async function ir_a(locator) {
  await locator.scrollIntoViewIfNeeded();
  const caja = await locator.boundingBox();
  await page.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2, { steps: 12 });
  await pausa(180);
  return caja;
}
async function tocar(testid, espera = 900) {
  const el = page.getByTestId(testid);
  const caja = await ir_a(el);
  const t = ahora();
  await el.click();
  marcas.push({ t: +t.toFixed(3), tipo: 'clic', testid, caja });
  await pausa(espera);
}
async function turno() {
  await page.locator('[data-testid="turn-indicator"][data-turn="player"]').waitFor();
}
async function disparar(casilla, espera = 1200) {
  await turno();
  await tocar(`enemy-cell-${casilla}`, 0);
  // resultado del disparo (unknown/miss/hit/sunk) para elegir el efecto de sonido
  const resultado = await page.getByTestId(`enemy-cell-${casilla}`).getAttribute('data-state');
  marcas.push({ t: +ahora().toFixed(3), tipo: 'disparo', casilla, resultado });
  await pausa(espera);
}
async function decir(frase, espera) {
  marcas.push({ t: +ahora().toFixed(3), tipo: 'voz', frase });
  await page.evaluate((t) => window.__decir__(t), frase);
  await pausa(espera);
}

await page.goto(`${base}/?test_mode=true&inicio=on&confirmar=on`);
await page.getByTestId('home-page').waitFor();
await pausa(800);
await page.screenshot({ path: join(salida, 'poster.jpg'), type: 'jpeg', quality: 82 });

await escena('Batalla Naval · Centro de mando', 'Bienvenido, General. Esta es una partida completa de Batalla Naval.', 3500);
await escena('Elija al enemigo', 'Elija un país enemigo en el mapa. Cada país tiene su general.', 0);
const caja_inicio = await ir_a(page.getByTestId('home-start-cpu'));
marcas.push({ t: +ahora().toFixed(3), tipo: 'clic', testid: 'home-start-cpu', caja: caja_inicio });
await page.getByTestId('home-start-cpu').click();
await pausa(700);
await tocar('country-brazil', 1600);
await tocar('deploy-fleet-button', 900);

await escena('Despliegue con clic', 'Despliegue la flota con un clic: elija la casilla de proa de cada buque.', 0);
await tocar('reset-fleet-button', 700);
await tocar('ally-cell-B2', 1100); // portaaviones
await tocar('ally-cell-B4', 1100); // acorazado

await escena('Despliegue por voz', 'También puede desplegar por voz: «Coloca el crucero en B6 horizontal».', 0);
await tocar('mic-button', 900);
await decir('Coloca el crucero en B6 horizontal', 1900);
await decir('Sí', 1200);
await decir('Pon el submarino en B8 horizontal', 1700);
await decir('Sí', 1200);
await escena('Último buque: clic', 'El último buque, otra vez con un clic. La flota está completa.', 0);
await tocar('ally-cell-H10', 1600);
await tocar('mic-button', 600);
await tocar('start-battle-button', 2000);

await escena('Dispare al radar', 'Toque una casilla del radar enemigo. El punto es agua.', 0);
await disparar('J10', 1400);
await disparar('A9', 1200);
await escena('¡Hunda un buque!', 'Dos impactos seguidos hunden el destructor.', 0);
await disparar('B9', 2200);
await escena('Fuego por voz', 'O dispare por voz: «Fuego en A7» y confirme con «sí».', 0);
await tocar('mic-button', 700);
await turno();
await decir('Fuego en A7', 1900);
await decir('Sí', 1500);
await escena('Hunda toda la flota', 'Siga atacando hasta hundir los cinco buques enemigos.', 0);
for (const c of ['B7', 'C7', 'A1', 'B1', 'C1', 'D1', 'E1', 'A3', 'B3', 'C3', 'D3', 'A5', 'B5', 'C5']) {
  await disparar(c, 520);
}
await page.getByTestId('victory-modal').waitFor();
await escena('¡Victoria!', '¡Victoria, General! La flota enemiga ha sido destruida.', 4000);
cerrar_cue();
await page.evaluate(() => window.__globo__ && window.__globo__(''));

const duracion = (Date.now() - t0) / 1000;
await contexto.close();
await navegador.close();

if (modo_crudo) {
  // Metraje limpio: se conserva la grabación de Playwright tal cual (sin recomprimir); Remotion la lee directamente.
  if (servidor) servidor.kill();
  const bruto_crudo = readdirSync(crudo).find((f) => f.endsWith('.webm'));
  copyFileSync(join(crudo, bruto_crudo), join(salida, 'metraje_crudo.webm'));
  writeFileSync(join(salida, 'marcas.json'), JSON.stringify({ duracion: +duracion.toFixed(3), ancho: 1280, alto: 720, marcas }, null, 1));
  console.log(`Metraje crudo: ${duracion.toFixed(1)} s, ${marcas.length} marcas -> ${salida}`);
  process.exit(0);
}

// Subtítulos (WebVTT)
const t = (s) => {
  const ms = Math.round(s * 1000);
  const p = (n, l = 2) => String(n).padStart(l, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}.${p(ms % 1000, 3)}`;
};
const lineas = cues.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
writeFileSync(join(salida, 'partida.es.vtt'), `WEBVTT\n\n${lineas.map(([a, b, x], i) => `${i + 1}\n${t(Math.max(0, a))} --> ${t(b)}\n${x}\n`).join('\n')}`);

// Recompresión: el ffmpeg de Playwright no trae decodificador VP8, así que Chromium reproduce la grabación
// y la vuelve a codificar en VP9 a bitrate bajo (MediaRecorder); después se remuxa para tener duración y marcas de búsqueda.
const bruto = readdirSync(crudo).find((f) => f.endsWith('.webm'));
const entrada = join(crudo, bruto);
const nav2 = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const p2 = await nav2.newPage();
await p2.route('**/__demo_crudo.webm', (r) => r.fulfill({ path: entrada, contentType: 'video/webm' }));
await p2.goto(`${base ?? 'http://localhost:5275'}/?test_mode=true`).catch(() => {});
const base64 = await p2.evaluate(async () => {
  const v = document.createElement('video');
  v.muted = true;
  v.src = '/__demo_crudo.webm';
  await new Promise((ok) => (v.onloadedmetadata = ok));
  await v.play();
  const rec = new MediaRecorder(v.captureStream(), { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 300000 });
  const trozos = [];
  rec.ondataavailable = (e) => trozos.push(e.data);
  const fin = new Promise((ok) => (rec.onstop = ok));
  rec.start(1000);
  await new Promise((ok) => (v.onended = ok));
  rec.stop();
  await fin;
  const buf = new Uint8Array(await new Blob(trozos).arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
});
await nav2.close();
if (servidor) servidor.kill();
const transcodificado = join(crudo, 'vp9.webm');
writeFileSync(transcodificado, Buffer.from(base64, 'base64'));
const final = join(salida, 'partida.webm');
const raiz = process.env.PLAYWRIGHT_BROWSERS_PATH ?? (process.platform === 'win32' ? join(process.env.LOCALAPPDATA ?? '', 'ms-playwright') : join(homedir(), '.cache', 'ms-playwright'));
const candidatos = [];
if (existsSync(raiz)) for (const d of readdirSync(raiz).filter((d) => d.startsWith('ffmpeg'))) candidatos.push(join(raiz, d, process.platform === 'win32' ? 'ffmpeg-win64.exe' : 'ffmpeg-linux'));
candidatos.push('ffmpeg');
let ok = false;
for (const ff of candidatos) {
  const r = spawnSync(ff, ['-y', '-loglevel', 'error', '-i', transcodificado, '-c', 'copy', final]);
  if (r.status === 0) {
    ok = true;
    break;
  }
}
if (!ok) copyFileSync(transcodificado, final);
console.log(`Duración de la grabación: ${duracion.toFixed(1)} s; ${ok ? 'remuxado' : 'sin remuxar'}; ${(statSync(final).size / 1048576).toFixed(2)} MB`);
if (statSync(final).size > 6 * 1048576) {
  console.error('AVISO: el vídeo supera los 6 MB');
  process.exitCode = 1;
}
