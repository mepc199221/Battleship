// Retoma una sala ya en batalla (QA_SALA=<código>) con DOS navegadores visibles y la juega hasta el final por la interfaz.
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import { BASE, BYPASS, check, dormir, resumen, casillas_barajadas, sql } from './lib.mjs';
import { estado } from './juego.mjs';

const est = estado();
const code = process.env.QA_SALA;
const dir = process.env.QA_SHOTS ?? 'capturas';
fs.mkdirSync(dir, { recursive: true });
const errores = [];
const browser = await chromium.launch({ headless: process.env.QA_HEADLESS === '1' });
const ids = { ana: est.usuarios.qa_ana.id, beto: est.usuarios.qa_beto.id };
const disparadas = { ana: new Set(), beto: new Set() };
for (const r of await sql(`select shooter_id,cell from public.room_shots where room_id=(select id from public.rooms where code='${code}')`)) disparadas[r.shooter_id === ids.ana ? 'ana' : 'beto'].add(r.cell);

async function abrir(nombre) {
  const context = await browser.newContext({ locale: 'es-ES', viewport: { width: 760, height: 900 } });
  await context.route(`${BASE}/**`, (route) => route.continue({ headers: { ...route.request().headers(), 'x-vercel-protection-bypass': BYPASS } }));
  await context.addInitScript(() => { try { localStorage.setItem('battleship.tour_visto', '1'); } catch {} });
  const page = await context.newPage();
  page.on('pageerror', (e) => errores.push(`${nombre}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of (404|409)/.test(m.text())) errores.push(`${nombre} consola: ${m.text().slice(0, 160)}`); });
  await page.goto(BASE + '/');
  await page.getByTestId('home-login').click({ timeout: 20000 });
  await page.getByTestId('auth-usuario').fill(`qa_${nombre}`);
  await page.getByTestId('auth-clave').fill(est.usuarios[`qa_${nombre}`].clave);
  await page.getByTestId('auth-submit').click();
  await page.getByTestId('home-start-online').click({ timeout: 20000 }); // tras iniciar sesión se vuelve a la portada
  await page.getByTestId('online-menu').waitFor({ timeout: 20000 });
  return { nombre, context, page };
}
const ana = await abrir('ana'), beto = await abrir('beto');
for (const j of [ana, beto]) { await j.page.goto(`${BASE}/sala/${code}`); }
check('continuación: ambos navegadores vuelven a la sala en batalla', (await Promise.all([ana, beto].map((j) => j.page.getByTestId('room-battle').waitFor({ timeout: 25000 }).then(() => true, () => false)))).every(Boolean));

const pendientes = { ana: casillas_barajadas().filter((c) => !disparadas.ana.has(c)), beto: casillas_barajadas().filter((c) => !disparadas.beto.has(c)) };
const t0 = Date.now(); let resultado = false;
while (Date.now() - t0 < 25 * 60_000 && !resultado) {
  for (const j of [ana, beto]) {
    if (await j.page.getByTestId('room-endgame').count()) { resultado = true; continue; }
    const mi = (await j.page.getByTestId('online-turn-indicator').getAttribute('data-turn', { timeout: 1000 }).catch(() => null)) === 'mine';
    if (!mi) continue;
    const celda = pendientes[j.nombre].pop();
    await j.page.getByTestId(`enemy-cell-${celda}`).click({ timeout: 5000 }).catch(() => pendientes[j.nombre].push(celda));
  }
  await dormir(200);
}
await dormir(2000);
const [oa, ob] = await Promise.all([ana, beto].map((j) => j.page.getByTestId('room-endgame').getAttribute('data-outcome', { timeout: 15000 }).catch(() => null)));
check('G2 la partida termina con victoria para uno y derrota para el otro, en ambas pantallas', (oa === 'victory' && ob === 'defeat') || (oa === 'defeat' && ob === 'victory'), `ana=${oa} beto=${ob}`);
check('G2 sin errores de JavaScript en ninguno de los dos navegadores', errores.length === 0, errores.slice(0, 3).join(' | '));
check('G2 el fin de partida ofrece «Ver ranking»', await ana.page.getByTestId('room-view-ranking').waitFor({ timeout: 8000 }).then(() => true, () => false));
await ana.page.screenshot({ path: `${dir}/ana_6_final.png` }).catch(() => {}); await beto.page.screenshot({ path: `${dir}/beto_6_final.png` }).catch(() => {});
fs.writeFileSync(new URL('./.salas_ui.json', import.meta.url), JSON.stringify([{ nombre: 'G2 (UI)', code, ids: [ids.ana, ids.beto], ganador: oa === 'victory' ? ids.ana : ids.beto, fin: 'victory', registro: null, flotas: null }]));
await ana.context.close(); await beto.context.close(); await browser.close();
fs.writeFileSync(new URL('./.resultado_ui.json', import.meta.url), JSON.stringify(resumen()));
process.exit(0);
