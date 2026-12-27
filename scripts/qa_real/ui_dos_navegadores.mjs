// G2: partida real entre DOS navegadores (visibles) contra la web desplegada: login, presencia, reto, chat y batalla por interfaz.
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import { BASE, BYPASS, check, dormir, resumen, casillas_barajadas, sql } from './lib.mjs';
import { estado } from './juego.mjs';

const est = estado();
const dir = process.env.QA_SHOTS ?? new URL('./capturas/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
fs.mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ headless: process.env.QA_HEADLESS === '1' });

async function abrir(nombre, x) {
  const context = await browser.newContext({ locale: 'es-ES', viewport: { width: 760, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'], recordVideo: { dir: `${dir}/video_${nombre}`, size: { width: 760, height: 900 } } });
  // El bypass solo va a nuestro dominio (no a Supabase, cuyo CORS no admite esa cabecera)
  await context.route(`${BASE}/**`, (route) => route.continue({ headers: { ...route.request().headers(), 'x-vercel-protection-bypass': BYPASS } }));
  await context.addInitScript(() => { try { localStorage.setItem('battleship.tour_visto', '1'); } catch {} }); // el recorrido de primera vez no debe tapar la prueba
  const page = await context.newPage();
  page.on('pageerror', (e) => errores.push(`${nombre}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 404/.test(m.text())) errores.push(`${nombre} consola: ${m.text().slice(0, 160)}`); });
  await page.setViewportSize({ width: 760, height: 900 });
  await page.goto(BASE + '/');
  return { nombre, x, context, page };
}
const errores = [];
/** `isVisible` no espera: se usa waitFor para dar margen real. */
/** Espera de verdad a que `data-status` tome el valor esperado (getAttribute solo lee una vez). */
const estado_sala_ui = async (page, esperado, ms = 30000) => { const t = Date.now(); let v = null; while (Date.now() - t < ms) { v = await page.getByTestId('online-room').getAttribute('data-status', { timeout: 1000 }).catch(() => null); if (v === esperado) return v; await page.waitForTimeout(500); } return v; };
const visible = (loc, ms = 20000) => loc.waitFor({ state: 'visible', timeout: ms }).then(() => true, () => false);
const foto = (j, etiqueta) => j.page.screenshot({ path: `${dir}/${j.nombre}_${etiqueta}.png` }).catch(() => {});

const ana = await abrir('ana', est.usuarios.qa_ana), beto = await abrir('beto', est.usuarios.qa_beto);

for (const j of [ana, beto]) {
  await j.page.getByTestId('home-start-cpu').click({ timeout: 20000 }); // la portada no ofrece «Online»: está en el menú de modos
  await j.page.getByTestId('mode-online').click({ timeout: 20000 });
  await j.page.getByTestId('auth-usuario').fill(`qa_${j.nombre}`);
  await j.page.getByTestId('auth-clave').fill(j.x.clave);
  await j.page.getByTestId('auth-submit').click();
}
for (const j of [ana, beto]) {
  const ok = await visible(j.page.getByTestId('online-menu'), 20000);
  check(`G2 ${j.nombre} inicia sesión por la interfaz`, ok, (await j.page.locator('[role=alert]').allTextContents().catch(() => [])).join('|'));
  await foto(j, '1_menu');
}

// Amigos + presencia real (Supabase Realtime)
for (const j of [ana, beto]) await j.page.getByTestId('online-menu-friends').click();
await ana.page.getByTestId('friend-row').first().waitFor({ timeout: 20000 }).catch(() => {});
let presente = false;
for (let i = 0; i < 50 && !presente; i++) { presente = await ana.page.getByTestId('friend-challenge').first().isEnabled().catch(() => false); if (!presente) await ana.page.waitForTimeout(500); }
check('G2 presencia real: ana ve a beto en línea (botón Retar habilitado)', presente);
await foto(ana, '2_amigos');
if (presente) await ana.page.getByTestId('friend-challenge').first().click();
const enSala = await ana.page.getByTestId('online-room').getAttribute('data-status', { timeout: 20000 }).catch(() => null);
check('G2 el reto crea la sala y ana espera', enSala === 'waiting', String(enSala));
const code = ((await ana.page.getByTestId('room-header').getByTestId('room-code').textContent().catch(() => '')) ?? '').trim();
const aviso = await visible(beto.page.getByTestId('challenge-banner'), 25000);
check('G2 aviso del reto en vivo (canal privado user:<id>) llega al navegador de beto', aviso, 'sin banner: se depende del sondeo');
await foto(beto, '3_reto');
if (aviso) await beto.page.getByTestId('challenge-accept').click();
else await beto.page.goto(`${BASE}/sala/${code}`);
for (const j of [ana, beto]) {
  const st = await estado_sala_ui(j.page, 'placing');
  check(`G2 ${j.nombre} está en despliegue`, st === 'placing', String(st));
}

// Compartir por WhatsApp visible en la sala de espera: ya pasó; comprobamos chat en vivo
for (const p of [ana, beto]) { const c = p.page.getByTestId('chat-collapse'); if ((await c.getAttribute('aria-expanded', { timeout: 3000 }).catch(() => 'true')) === 'false') await c.click(); }
await ana.page.getByTestId('chat-input').fill('Te reto: veamos quién tiene mejor estrategia');
await ana.page.getByTestId('chat-send').click();
const llego = await visible(beto.page.getByTestId('chat-message-body').first(), 12000);
check('G2 el mensaje de chat de ana aparece en el navegador de beto', llego);
await foto(beto, '4_chat');

for (const j of [ana, beto]) { await j.page.getByTestId('auto-deploy-button').click(); await j.page.getByTestId('start-battle-button').click(); }
for (const j of [ana, beto]) check(`G2 ${j.nombre} entra a la batalla`, await visible(j.page.getByTestId('room-battle'), 25000));
await foto(ana, '5_batalla_inicio');

// Partida completa: cada navegador dispara cuando es su turno
const orden = { ana: casillas_barajadas(), beto: casillas_barajadas() };
const t0 = Date.now();
let turnos = { ana: 0, beto: 0 };
let resultado = null;
while (Date.now() - t0 < 12 * 60_000 && !resultado) {
  for (const j of [ana, beto]) {
    const fin = (await j.page.getByTestId('room-endgame').count()) ? await j.page.getByTestId('room-endgame').getAttribute('data-outcome', { timeout: 1000 }).catch(() => null) : null;
    if (fin) { resultado = resultado ?? { [j.nombre]: fin }; continue; }
    const mi_turno = (await j.page.getByTestId('online-turn-indicator').getAttribute('data-turn', { timeout: 1000 }).catch(() => null)) === 'mine';
    if (!mi_turno) continue;
    const celda = orden[j.nombre].pop();
    await j.page.getByTestId(`enemy-cell-${celda}`).click({ timeout: 5000 }).then(() => turnos[j.nombre]++).catch(() => orden[j.nombre].push(celda));
  }
  await dormir(250);
}
await foto(ana, '6_final'); await foto(beto, '6_final');
const [oa, ob] = await Promise.all([ana, beto].map((j) => j.page.getByTestId('room-endgame').getAttribute('data-outcome', { timeout: 15000 }).catch(() => null)));
check('G2 la partida termina con victoria para uno y derrota para el otro, en ambas pantallas', (oa === 'victory' && ob === 'defeat') || (oa === 'defeat' && ob === 'victory'), `ana=${oa} beto=${ob}; disparos por UI ${JSON.stringify(turnos)} en ${Math.round((Date.now() - t0) / 1000)} s`);
check('G2 sin errores de JavaScript en ninguno de los dos navegadores', errores.length === 0, errores.slice(0, 3).join(' | '));
const mensajeFinal = await visible(ana.page.getByTestId('room-view-ranking'), 8000);
check('G2 el fin de partida ofrece «Ver ranking»', mensajeFinal);

const ids = [est.usuarios.qa_ana.id, est.usuarios.qa_beto.id];
const ganador = oa === 'victory' ? ids[0] : ids[1];
const fila = await sql(`select code from public.rooms where code='${code}'`);
fs.writeFileSync(new URL('./.salas_ui.json', import.meta.url), JSON.stringify([{ nombre: 'G2 (UI)', code, ids, ganador, fin: 'victory', registro: null, flotas: null }]));
await ana.context.close(); await beto.context.close(); await browser.close();
fs.writeFileSync(new URL('./.resultado_ui.json', import.meta.url), JSON.stringify(resumen()));
process.exit(0);
