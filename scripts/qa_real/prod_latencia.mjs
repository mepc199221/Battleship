// Partida completa en PRODUCCIÓN entre dos navegadores reales con medición de latencia y prueba de chat.
// Uso: QA_BASE_URL=https://battleship-online-roan.vercel.app node scripts/qa_real/prod_latencia.mjs
// Crea 2 usuarios desechables (≤ 14 caracteres) y los borra al terminar (try/finally). Una sola partida.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { BASE, api, borrar_usuario, clave_aleatoria, crear_usuario, dormir, casillas_barajadas, sql } from './lib.mjs';

if (/qa\.vercel|localhost/.test(BASE) === false) console.log('Objetivo:', BASE);
const sufijo = Math.random().toString(36).slice(2, 5);
const nombres = { ana: `qp_a${sufijo}`, beto: `qp_b${sufijo}` };
const dir = fileURLToPath(new URL('./capturas_prod/', import.meta.url));
fs.mkdirSync(dir, { recursive: true });
const ids = [], errores = [], red = [], ws_info = [], ws_frames = {}, ws_traza = [];
const pct = (a, p) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor((p / 100) * a.length))] : null);
const resumen_lat = (a) => (a.length ? { n: a.length, min: Math.min(...a), p50: pct(a, 50), p90: pct(a, 90), max: Math.max(...a) } : { n: 0 });
const salida = { base: BASE };

// Observadores dentro de la página: instante (ms epoch) de cada cambio de turno y de cada mensaje nuevo de chat.
const observador = () => {
  window.__t = { turnos: [], chat: [], celdas: [] };
  const ahora = () => performance.timeOrigin + performance.now();
  const iniciar = () => {
    new MutationObserver((muts) => {
      for (const m of muts) {
        if (m.type === 'attributes' && m.target.dataset?.testid === 'online-turn-indicator') window.__t.turnos.push({ t: ahora(), v: m.target.getAttribute('data-turn') });
        for (const n of m.addedNodes) if (n.nodeType === 1 && (n.dataset?.testid === 'chat-message' || n.querySelector?.('[data-testid="chat-message"]'))) window.__t.chat.push({ t: ahora(), texto: (n.textContent ?? '').slice(0, 80) });
      }
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-turn'] });
  };
  if (document.documentElement) iniciar(); else document.addEventListener('DOMContentLoaded', iniciar);
};

const browser = await chromium.launch({ headless: true });
async function abrir(nombre) {
  const context = await browser.newContext({ locale: 'es-ES', viewport: { width: 1100, height: 900 } });
  await context.addInitScript(() => { try { localStorage.setItem('battleship.tour_visto', '1'); } catch {} });
  await context.addInitScript(observador);
  // El QA está protegido por Vercel: el bypass solo va a nuestro dominio (no a Supabase, cuyo CORS no admite esa cabecera).
  if (process.env.VERCEL_BYPASS && /qa\.vercel/.test(BASE)) await context.route(`${BASE}/**`, (route) => route.continue({ headers: { ...route.request().headers(), 'x-vercel-protection-bypass': process.env.VERCEL_BYPASS } }));
  const page = await context.newPage();
  page.on('pageerror', (e) => errores.push(`${nombre}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of (404|409)/.test(m.text())) errores.push(`${nombre} consola: ${m.text().slice(0, 140)}`); });
  page.on('websocket', (ws) => { ws_info.push({ jugador: nombre, url: ws.url().replace(/apikey=[^&]+/, 'apikey=…').slice(0, 90), t: Date.now() }); ws.on('framesent', (f) => { if (!process.env.WS_TRAZA) return; try { const a = JSON.parse(String(f.payload)); const ev = a[3]; const tema = String(a[2] ?? ''); if (/^phx_(join|leave)$/.test(ev) && tema.includes('room:')) ws_traza.push({ j: nombre, t: Date.now(), tema: 'realtime:room:* (enviado)', ev }); } catch {} });
  ws.on('framereceived', (f) => { ws_frames[nombre] = (ws_frames[nombre] ?? 0) + 1; if (process.env.WS_TRAZA) { try { const a = JSON.parse(String(f.payload)); const tema = String(a[2] ?? '').replace(/room:[A-Z0-9]{6}/, 'room:*').replace(/user:[0-9a-f-]+/i, 'user:*').replace(/presence:user:[0-9a-f-]+/i, 'presence:*'); const ev = a[3]; if (ev !== 'heartbeat' && !(ev === 'phx_reply' && tema === 'phoenix')) ws_traza.push({ j: nombre, t: Date.now(), tema, ev, st: ev === 'phx_reply' ? a[4]?.status : undefined, tipo: ev === 'broadcast' ? a[4]?.event : undefined }); } catch {} } }); });
  const pend = new Map();
  page.on('request', (r) => { if (r.url().includes('/api/')) pend.set(r, Date.now()); });
  page.on('response', (r) => { const t0 = pend.get(r.request()); if (t0) red.push({ jugador: nombre, ruta: new URL(r.url()).pathname, metodo: r.request().method(), status: r.status(), ms: Date.now() - t0, t: t0 }); });
  return { nombre, context, page };
}
const foto = (j, e) => j.page.screenshot({ path: `${dir}/${j.nombre}_${e}.png` }).catch(() => {});
const visible = (loc, ms = 20000) => loc.waitFor({ state: 'visible', timeout: ms }).then(() => true, () => false);
const leer = (j) => j.page.evaluate(() => window.__t);

try {
  // 1) Usuarios desechables + sesión por interfaz
  const claves = { ana: clave_aleatoria(), beto: clave_aleatoria() };
  for (const k of ['ana', 'beto']) { const c = await crear_usuario(nombres[k], claves[k]); if (!c.id) throw new Error('no se creó ' + k + ' ' + JSON.stringify(c)); ids.push(c.id); }
  const ana = await abrir('ana'), beto = await abrir('beto');
  const t_login = {};
  for (const j of [ana, beto]) {
    await j.page.goto(BASE + '/');
    const t0 = Date.now();
    await j.page.getByTestId('home-start-cpu').click({ timeout: 20000 });
    await j.page.getByTestId('mode-online').click({ timeout: 20000 });
    await j.page.getByTestId('auth-usuario').fill(nombres[j.nombre]);
    await j.page.getByTestId('auth-clave').fill(claves[j.nombre]);
    await j.page.getByTestId('auth-submit').click();
    await j.page.getByTestId('online-menu').waitFor({ timeout: 20000 });
    t_login[j.nombre] = Date.now() - t0;
  }
  salida.login_ms = t_login;
  await foto(ana, '1_menu');

  // 2) Sala: ana crea por API con su token; ambos entran por la URL de la sala
  const tk = await api('POST', '/api/auth/login', { cuerpo: { usuario: nombres.ana, clave: claves.ana } });
  const sala = await api('POST', '/api/rooms', { token: tk.datos.access_token, cuerpo: {} });
  const code = sala.datos.code;
  salida.crear_sala_ms = sala.ms;
  for (const j of [ana, beto]) {
    const t0 = Date.now();
    await j.page.goto(`${BASE}/sala/${code}`);
    await j.page.getByTestId('online-room').waitFor({ timeout: 25000 });
    salida[`abrir_sala_${j.nombre}_ms`] = Date.now() - t0;
  }
  const estado = async (j) => j.page.getByTestId('online-room').getAttribute('data-status').catch(() => null);
  for (let i = 0; i < 40 && (await estado(ana)) !== 'placing'; i++) await dormir(500);
  salida.estado_tras_unirse = { ana: await estado(ana), beto: await estado(beto) };
  await foto(ana, '2_despliegue'); await foto(beto, '2_despliegue');

  // 3) Chat durante el despliegue: latencia de entrega y comportamiento visible
  for (const j of [ana, beto]) { const c = j.page.getByTestId('chat-collapse'); if ((await c.getAttribute('aria-expanded', { timeout: 3000 }).catch(() => 'true')) === 'false') await c.click(); }
  const chat_lat = [];
  const textos = [['ana', 'Hola, ¿listo para jugar?'], ['beto', 'Listo, que gane el mejor'], ['ana', 'Voy a desplegar mi flota'], ['beto', '¡Suerte! 👍']];
  for (const [de, texto] of textos) {
    const E = de === 'ana' ? ana : beto, R = de === 'ana' ? beto : ana;
    const antes = (await leer(R)).chat.length;
    const t0 = Date.now();
    await E.page.getByTestId('chat-input').fill(texto);
    await E.page.getByTestId('chat-send').click();
    let llego = null;
    for (let i = 0; i < 80 && llego === null; i++) { const c = (await leer(R)).chat; if (c.length > antes) llego = c[antes].t - t0; else await dormir(100); }
    chat_lat.push(llego);
    (salida.chat_abs ??= []).push({ de, t0, llego_abs: llego === null ? null : t0 + llego });
    await dormir(400);
  }
  salida.chat_entrega_ms = chat_lat; salida.chat_entrega_resumen = resumen_lat(chat_lat.filter((x) => x !== null));
  await foto(beto, '3_chat');
  // ¿Quién es quién? Cada mensaje debe distinguirse como mío/del rival
  salida.chat_remitente_beto = await beto.page.getByTestId('chat-message').evaluateAll((els) => els.map((e) => ({ de: e.getAttribute('data-sender'), texto: e.querySelector('[data-testid="chat-message-body"]')?.textContent })));
  // Chat plegado: contador de no leídos y rotulado
  await beto.page.getByTestId('chat-collapse').click();
  await ana.page.getByTestId('chat-input').fill('Mensaje con el chat de beto plegado');
  await ana.page.getByTestId('chat-send').click();
  await dormir(3500);
  salida.chat_plegado_no_leidos = await beto.page.getByTestId('chat-unread').getAttribute('data-count').catch(() => 'sin contador');
  await foto(beto, '4_chat_plegado');
  await beto.page.getByTestId('chat-collapse').click();
  // Reportar: tamaño de letra del enlace
  salida.reportar = await beto.page.locator('[data-testid="chat-message"]').first().evaluate((e) => { const b = [...e.querySelectorAll('button')].find((x) => /report/i.test(x.textContent ?? '')); if (!b) return 'sin botón'; const s = getComputedStyle(b); return { texto: b.textContent?.trim(), fuente: s.fontSize, mensaje: getComputedStyle(e.querySelector('[data-testid="chat-message-body"]')).fontSize }; }).catch((e) => String(e).slice(0, 80));

  // 4) Despliegue y batalla
  const t_ini = Date.now();
  for (const j of [ana, beto]) { await j.page.getByTestId('auto-deploy-button').click(); await j.page.getByTestId('start-battle-button').click(); }
  for (const j of [ana, beto]) if (!(await visible(j.page.getByTestId('room-battle'), 30000))) throw new Error(j.nombre + ' no entró a la batalla');
  salida.entrar_batalla_ms = Date.now() - t_ini;
  await foto(ana, '5_batalla'); await foto(beto, '5_batalla');

  // 5) Partida completa
  const orden = { ana: casillas_barajadas(), beto: casillas_barajadas() };
  const clic = []; // {j, t, cell}
  const optimista = [];
  const turnos = { ana: 0, beto: 0 };
  let resultado = null, capturada_pausa = false;
  const t0 = Date.now();
  const max_disparos = Number(process.env.MAX_DISPAROS ?? 0) || Infinity;
  while (Date.now() - t0 < 20 * 60_000 && !resultado && turnos.ana + turnos.beto < max_disparos) {
    for (const j of [ana, beto]) {
      const { fin, turno } = await j.page.evaluate(() => ({ fin: document.querySelector('[data-testid="room-endgame"]')?.getAttribute('data-outcome') ?? null, turno: document.querySelector('[data-testid="online-turn-indicator"]')?.getAttribute('data-turn') ?? null }));
      if (fin) { resultado = resultado ?? { [j.nombre]: fin }; continue; }
      if (turno !== 'mine') {
        if (!capturada_pausa && turnos.ana + turnos.beto >= 3) { capturada_pausa = true; salida.aviso_espera_texto = await j.page.getByTestId('online-turn-indicator').innerText().catch(() => null); await foto(j, '6_espera_rival'); }
        continue;
      }
      const celda = orden[j.nombre].pop();
      const t_clic = Date.now();
      const ok = await j.page.getByTestId(`enemy-cell-${celda}`).click({ timeout: 5000 }).then(() => true, () => false);
      if (!ok) { orden[j.nombre].push(celda); continue; }
      turnos[j.nombre]++;
      clic.push({ j: j.nombre, t: t_clic, celda });
      // Cuánto tarda en reflejarse en la propia pantalla (celda marcada) — respuesta percibida
      const marcada = await j.page.waitForFunction((c) => { const e = document.querySelector(`[data-testid="enemy-cell-${c}"]`); return !e || e.disabled || e.getAttribute('aria-disabled') === 'true' || /hit|miss|water|sunk/i.test(e.className + ' ' + (e.getAttribute('data-state') ?? '') + (e.getAttribute('aria-label') ?? '')); }, celda, { timeout: 8000, polling: 'raf' }).then(() => Date.now() - t_clic, () => null);
      optimista.push(marcada);
    }
    await dormir(40);
  }
  salida.duracion_partida_s = Math.round((Date.now() - t0) / 1000);
  salida.disparos = turnos;

  // 6) Latencias derivadas
  const A = await leer(ana), B = await leer(beto);
  const por_j = { ana: A, beto: B };
  const al_rival = []; // clic del tirador → cambio de turno visible en el rival (pasa a 'mine')
  const al_propio = []; // clic → turno propio pasa a 'rival'
  for (const c of clic) {
    const rival = c.j === 'ana' ? 'beto' : 'ana';
    const prop = por_j[c.j].turnos.find((x) => x.t >= c.t && x.v === 'rival');
    const riv = por_j[rival].turnos.find((x) => x.t >= c.t && x.v === 'mine');
    if (prop) al_propio.push(Math.round(prop.t - c.t));
    if (riv) al_rival.push(Math.round(riv.t - c.t));
  }
  salida.respuesta_propia_celda_ms = resumen_lat(optimista.filter((x) => x !== null));
  salida.turno_propio_cambia_ms = resumen_lat(al_propio);
  salida.rival_ve_su_turno_ms = resumen_lat(al_rival);
  const por_dir = { 'ana→beto': [], 'beto→ana': [] };
  for (const c of clic) { const rival = c.j === 'ana' ? 'beto' : 'ana'; const riv = por_j[rival].turnos.find((x) => x.t >= c.t && x.v === 'mine'); if (riv) por_dir[`${c.j}→${rival}`].push(Math.round(riv.t - c.t)); }
  salida.rival_ve_su_turno_por_direccion = { 'ana→beto': resumen_lat(por_dir['ana→beto']), 'beto→ana': resumen_lat(por_dir['beto→ana']) };
  const disp = red.filter((r) => /shot|fire/i.test(r.ruta));
  salida.api_disparo_ms = resumen_lat(disp.map((r) => r.ms));
  const sondeo = red.filter((r) => !/shot|fire|ready|join|login/i.test(r.ruta));
  const por_ruta = {};
  for (const r of red) (por_ruta[`${r.metodo} ${r.ruta}`] ??= []).push(r.ms);
  salida.api_por_ruta = Object.fromEntries(Object.entries(por_ruta).map(([k, v]) => [k, { ...resumen_lat(v), errores: red.filter((r) => `${r.metodo} ${r.ruta}` === k && r.status >= 400).length }]));
  salida.ws_traza = ws_traza.filter((x) => x.tema.startsWith("realtime:room")).slice(0, 400).map((x) => ({ ...x, t: x.t - t0 })); salida.t0_juego = t0; salida.red_chat = red.filter((x) => x.ruta.includes("/chat")).map((x) => ({ j: x.jugador, m: x.metodo, t: x.t - t0, ms: x.ms, st: x.status }));
  salida.red_estado = red.filter((x) => x.ruta.endsWith('/state')).map((x) => ({ j: x.jugador, t: x.t - t0, ms: x.ms })).filter((x) => x.t > -1000);
  salida.turnos_dom = { ana: A.turnos.map((x) => ({ t: Math.round(x.t - t0), v: x.v })), beto: B.turnos.map((x) => ({ t: Math.round(x.t - t0), v: x.v })) };
  salida.websockets = ws_info.length; salida.websocket_tramas_recibidas = ws_frames;
  salida.peticiones_total = red.length;
  salida.peticiones_por_s = +(red.length / Math.max(1, salida.duracion_partida_s)).toFixed(2);

  await foto(ana, '7_final'); await foto(beto, '7_final');
  const [oa, ob] = await Promise.all([ana, beto].map((j) => j.page.getByTestId('room-endgame').getAttribute('data-outcome', { timeout: 15000 }).catch(() => null)));
  salida.resultado = { ana: oa, beto: ob };
  salida.final_texto = { ana: await ana.page.getByTestId('room-endgame-title').innerText().catch(() => null), beto: await beto.page.getByTestId('room-endgame-title').innerText().catch(() => null) };
  salida.errores_js = errores.slice(0, 5);
  await ana.context.close(); await beto.context.close();
} catch (e) {
  salida.excepcion = String(e).slice(0, 300);
} finally {
  await browser.close().catch(() => {});
  for (const id of ids) await borrar_usuario(id).catch(() => {});
  const restantes = await sql(`select count(*)::int n from auth.users where email like 'qp\\_%'`).catch(() => [{ n: '?' }]);
  salida.usuarios_qp_restantes = restantes[0].n;
  fs.writeFileSync(fileURLToPath(new URL('./.resultado_prod_latencia.json', import.meta.url)), JSON.stringify(salida, null, 1));
  console.log(JSON.stringify(salida, null, 1));
}
