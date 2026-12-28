// QA funcional (tarea 5.1) del modo historia en QA real, con navegador, a velocidad normal y piloto automático.
// Flujo: conquistar Afghanistan (nivel 1) con juego flojo → conquistar Japón (nivel 3, a 390 px) → volver a Afghanistan para mejorar
// el récord (best_score sube, conquered_at no cambia) → perder Brasil (nivel 2, sin disparar) → «Reintentar» y
// conquistarlo → recargar y ver las conquistas en el selector y el mapa → contrastar todo con story_runs/story_progress.
// 5 rutas reales (≈ 5–6 min). Usuario desechable `qf_h_*` (≤ 14 caracteres) que se borra siempre. Capturas en capturas/.
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import { BASE, BYPASS, check, resumen, crear_usuario, borrar_usuario, clave_aleatoria, sql } from './lib.mjs';

if (/battleship-online-roan/i.test(BASE)) { console.error('Rechazado: producción.'); process.exit(2); }
fs.mkdirSync('capturas', { recursive: true });
const usuario = `qf_h_${Math.random().toString(36).slice(2, 5)}`, clave = clave_aleatoria();
const c = await crear_usuario(usuario, clave);
if (!c.id) { console.error('no se pudo crear el usuario', c.status); process.exit(1); }
const uid = c.id;

// Campaña: el servidor solo deja jugar los países desbloqueados (3 al inicio: Afghanistan, Albania y Angola).
// Para jugar Japón (nivel 3) y Brasil (nivel 2) se siembra una fila de story_progress que lo deja abierto (los conquistados siempre se pueden repetir).
await sql(`insert into public.story_progress (user_id, country, best_score, best_time_ms, stars) values ('${uid}', 'Japan', 0, 1, 0), ('${uid}', 'Brazil', 0, 1, 0) on conflict do nothing`);
const errores = [];
const t0 = Date.now();
const log = (m) => console.log(`[${Math.round((Date.now() - t0) / 1000)}s] ${m}`);
const cap = (page, nombre) => page.screenshot({ path: `capturas/${nombre}.png` }).catch((e) => log(`captura ${nombre} falló: ${e.message.slice(0, 80)}`));
const runs_db = () => sql(`select country, level, status, score, stars, hull, shots, hits, duration_ms, started_at, finished_at from public.story_runs where user_id='${uid}' order by started_at`);
const prog_db = () => sql(`select country, conquered_at, best_score, best_time_ms, stars, runs from public.story_progress where user_id='${uid}' order by country`);

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const ctx = await browser.newContext({ locale: 'es-ES', viewport: { width: 1280, height: 900 } });
  await ctx.route(`${BASE}/**`, (r) => r.continue({ headers: { ...r.request().headers(), 'x-vercel-protection-bypass': BYPASS } }));
  await ctx.addInitScript(() => { try { localStorage.setItem('battleship.tour_visto', '1'); } catch {} });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of (404|409)/.test(m.text())) errores.push(`consola: ${m.text().slice(0, 200)}`); });

  // Sesión online real por la interfaz.
  await page.goto(BASE + '/');
  await page.getByTestId('home-login').click({ timeout: 20000 });
  await page.getByTestId('auth-usuario').fill(usuario);
  await page.getByTestId('auth-clave').fill(clave);
  await page.getByTestId('auth-submit').click();
  await page.getByTestId('home-start-online').click({ timeout: 20000 }); // tras iniciar sesión se vuelve a la portada
  await page.getByTestId('online-menu').waitFor({ timeout: 20000 });
  check('inicio de sesión online', true);

  const abrir_historia = async () => {
    await page.goto(BASE + '/');
    // Con «conservar la partida al recargar» el modo historia puede reabrirse solo (sin pasar por la portada).
    const portada = page.getByTestId('home-start-historia'), historia = page.getByTestId('screen-historia');
    await portada.or(historia).first().waitFor({ timeout: 15000 });
    if (!(await historia.isVisible().catch(() => false))) await portada.click({ timeout: 10000 });
    await page.getByTestId('screen-historia').waitFor({ timeout: 10000 });
  };
  const elegir = async (pais_en) => {
    await page.getByTestId('historia-select-pais').selectOption(pais_en);
    await page.getByTestId('historia-pais').waitFor();
  };
  /** Zarpa y juega una ruta completa. modo: 'auto' | 'floja' (sin disparar 20 s) | 'pasivo' (no dispara nunca). */
  const jugar = async (etiqueta, modo, { capturas = '', desde_reintentar = false } = {}) => {
    if (!desde_reintentar) await page.getByTestId('historia-zarpar').click();
    else await page.getByTestId('historia-reintentar').click();
    await page.getByTestId('historia-escena').waitFor({ timeout: 20000 });
    await page.waitForFunction(() => (window.__historia__?.objetos().length ?? 0) > 0, undefined, { timeout: 30000 });
    log(`${etiqueta}: ruta en marcha (${modo})`);
    if (modo === 'auto') await page.evaluate(() => window.__historia__.autojugar(true));
    if (capturas) { await page.waitForTimeout(12000); await cap(page, `${capturas}_escena_movimiento`); await page.getByTestId('historia-hud').screenshot({ path: `capturas/${capturas}_hud.png` }).catch(() => {}); }
    if (modo === 'floja') { await page.waitForTimeout(capturas ? 8000 : 20000); await page.evaluate(() => window.__historia__.autojugar(true)); }
    await page.getByTestId('historia-fin').waitFor({ timeout: 200000 });
    const res = await page.getByTestId('historia-fin').getAttribute('data-resultado');
    // «Resultado sin guardar.» es también el texto provisional mientras `fin` está en vuelo: se espera al estado final.
    await page.waitForFunction(() => !/^(Resultado sin guardar\.|Guardando el resultado…)$/.test((document.querySelector('[data-testid="historia-fin-guardado"]')?.textContent ?? '').trim()), undefined, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(500);
    const out = {
      res,
      puntos: Number(await page.getByTestId('historia-fin-puntos').innerText()),
      guardado: await page.getByTestId('historia-fin-guardado').innerText(),
      estrellas: await page.getByTestId('historia-fin-estrellas').getAttribute('aria-label'),
      titulo: await page.getByTestId('historia-fin-titulo').innerText(),
    };
    if (capturas) await cap(page, `${capturas}_fin`);
    log(`${etiqueta}: ${res}, ${out.puntos} pts, ${out.estrellas}, «${out.guardado}»`);
    return out;
  };

  await abrir_historia();
  await cap(page, 'desktop_selector_vacio');

  // R1: Afghanistan (nivel 1), juego flojo.
  await elegir('Afghanistan');
  let r1 = await jugar('R1 Afghanistan', 'floja', { capturas: 'desktop' });
  if (r1.res !== 'victoria') { log('R1 no ganó con juego flojo; se reintenta con piloto completo'); r1 = await jugar('R1b Afghanistan', 'auto', { desde_reintentar: true }); }
  check('R1 Afghanistan: victoria y guardado en la cuenta', r1.res === 'victoria' && /guardado en su cuenta/i.test(r1.guardado), JSON.stringify(r1));
  let runs = await runs_db(), prog = await prog_db();
  const f1 = prog.find((p) => p.country === 'Afghanistan');
  const ult1 = runs.filter((r) => r.country === 'Afghanistan' && r.status === 'completada').at(-1);
  check('R1 SQL: story_progress tiene Afghanistan con la puntuación mostrada', f1 && ult1 && f1.best_score === r1.puntos && ult1.score === r1.puntos && f1.runs >= 1, JSON.stringify({ f1, ult1, mostrado: r1.puntos }));
  check('R1 SQL: la partida es de nivel 1 y completada', ult1?.level === 1 && ult1?.status === 'completada', JSON.stringify(ult1));
  const conquistada_fiji = f1?.conquered_at;
  const score_fiji_1 = f1?.best_score;
  await page.getByTestId('historia-volver').click();
  await page.getByTestId('screen-historia').waitFor();
  await elegir('Afghanistan');
  const est = await page.getByTestId('historia-estado').innerText();
  check('selector: Afghanistan aparece conquistada con su mejor puntuación', /Conquistado/.test(est) && est.includes(String(score_fiji_1)), est);
  await cap(page, 'desktop_selector_conquistado');

  // R2: Japón (nivel 3) a 390 px.
  await page.setViewportSize({ width: 390, height: 844 });
  await elegir('Japan');
  await cap(page, 'movil_selector');
  const r2 = await jugar('R2 Japón', 'auto', { capturas: 'movil' });
  check('R2 Japón (nivel 3): victoria y guardado', r2.res === 'victoria' && /guardado en su cuenta/i.test(r2.guardado), JSON.stringify(r2));
  runs = await runs_db(); prog = await prog_db();
  const j = prog.find((p) => p.country === 'Japan');
  const jr = runs.filter((r) => r.country === 'Japan').at(-1);
  check('R2 SQL: Japón conquistado, nivel 3, puntos = mostrados', j && jr?.level === 3 && jr.status === 'completada' && j.best_score === r2.puntos, JSON.stringify({ j, jr, mostrado: r2.puntos }));
  check('R2 SQL: dos países conquistados de niveles distintos', prog.length === 2 && new Set(runs.map((r) => r.level)).size >= 2, JSON.stringify(prog.map((p) => p.country)));
  await page.getByTestId('historia-volver').click();
  await page.setViewportSize({ width: 1280, height: 900 });

  // R3: Afghanistan otra vez, piloto completo: debe mejorar el récord (best_score sube) sin tocar conquered_at.
  await elegir('Afghanistan');
  const r3 = await jugar('R3 Afghanistan (mejora)', 'auto');
  runs = await runs_db(); prog = await prog_db();
  const f3 = prog.find((p) => p.country === 'Afghanistan');
  check('R3 Afghanistan: victoria y guardado', r3.res === 'victoria' && /guardado en su cuenta/i.test(r3.guardado), JSON.stringify(r3));
  check('R3 SQL: best_score = máximo de las dos rutas y runs = 2', f3 && f3.best_score === Math.max(score_fiji_1, r3.puntos) && f3.runs === 2, JSON.stringify({ f3, antes: score_fiji_1, ahora: r3.puntos }));
  check('R3 SQL: la segunda ruta superó a la primera y el récord SUBIÓ', r3.puntos > score_fiji_1 && f3?.best_score === r3.puntos, JSON.stringify({ antes: score_fiji_1, ahora: r3.puntos, best: f3?.best_score }));
  check('R3 SQL: conquered_at no cambia al mejorar el récord', f3 && new Date(f3.conquered_at).getTime() === new Date(conquistada_fiji).getTime(), JSON.stringify({ antes: conquistada_fiji, despues: f3?.conquered_at }));
  await page.getByTestId('historia-volver').click();

  // R4: Brasil (nivel 2), sin disparar → derrota; R5: «Reintentar» → victoria.
  await elegir('Brazil');
  const r4 = await jugar('R4 Brasil (derrota)', 'pasivo');
  check('R4 Brasil: derrota por casco y texto claro', r4.res === 'derrota' && /derrota/i.test(r4.titulo), JSON.stringify(r4));
  await cap(page, 'desktop_fin_derrota');
  runs = await runs_db(); prog = await prog_db();
  const br = runs.filter((r) => r.country === 'Brazil');
  check('R4 SQL: la derrota queda en story_runs (status derrota, casco 0) y NO conquista', br.length === 1 && br[0].status === 'derrota' && br[0].hull === 0 && !prog.some((p) => p.country === 'Brazil'), JSON.stringify({ br, prog: prog.map((p) => p.country) }));
  const r5 = await jugar('R5 Brasil (reintento)', 'auto', { desde_reintentar: true });
  check('R5 Brasil: «Reintentar» lleva a victoria y guardado', r5.res === 'victoria' && /guardado en su cuenta/i.test(r5.guardado), JSON.stringify(r5));
  runs = await runs_db(); prog = await prog_db();
  const b5 = prog.find((p) => p.country === 'Brazil');
  check('R5 SQL: Brasil conquistado, 2 partidas (derrota y completada), nivel 2', b5 && b5.best_score === r5.puntos && runs.filter((r) => r.country === 'Brazil').map((r) => r.status).join() === 'derrota,completada' && runs.filter((r) => r.country === 'Brazil').every((r) => r.level === 2), JSON.stringify({ b5, st: runs.filter((r) => r.country === 'Brazil').map((r) => r.status) }));
  await page.getByTestId('historia-volver').click();

  // Recarga completa: las conquistas se ven en el selector y el mapa y coinciden con la base de datos.
  await abrir_historia();
  await page.waitForFunction(() => document.querySelectorAll('[data-conquered="true"]').length > 0, undefined, { timeout: 15000 }).catch(() => {});
  const marcados_mapa = await page.evaluate(() => [...document.querySelectorAll('[data-conquered="true"]')].map((e) => e.getAttribute('aria-label')));
  const marcados_lista = await page.evaluate(() => [...document.querySelectorAll('[data-testid="historia-select-pais"] option')].filter((o) => o.textContent.includes('✔')).map((o) => o.value));
  prog = await prog_db();
  const esperados = prog.map((p) => p.country).sort();
  check('tras recargar, el selector marca ✔ exactamente los países de story_progress', JSON.stringify(marcados_lista.sort()) === JSON.stringify(esperados), JSON.stringify({ marcados_lista, esperados }));
  check('tras recargar, el mapa marca como conquistados los mismos países', marcados_mapa.length === esperados.length && marcados_mapa.every((l) => /conquistado/.test(l)), JSON.stringify(marcados_mapa));
  for (const p of prog) {
    await elegir(p.country);
    const txt = await page.getByTestId('historia-estado').innerText();
    check(`tras recargar, ${p.country} muestra «Conquistado · mejor ${p.best_score} pts · ${'★'.repeat(p.stars)}»`, txt.includes(`mejor ${p.best_score} pts`) && txt.includes('★'.repeat(p.stars) + '☆'.repeat(3 - p.stars)), txt);
  }
  await elegir('Albania');
  check('un país no conquistado sigue sin conquistar (abierto)', /Disponible/.test(await page.getByTestId('historia-estado').innerText()));
  await cap(page, 'desktop_selector_tras_recarga');
  await page.setViewportSize({ width: 390, height: 844 });
  await cap(page, 'movil_selector_tras_recarga');
  runs = await runs_db();
  check('story_runs: 5 partidas, ninguna en curso, estados esperados', runs.length === 5 && !runs.some((r) => r.status === 'en_curso') && runs.filter((r) => r.status === 'derrota').length === 1, JSON.stringify(runs.map((r) => `${r.country}:${r.status}:${r.score}`)));
  check('duración registrada en servidor plausible en las victorias (≥ 50 % de la ruta: abatir al jefe antes del final es válido; el servidor la valida contra el tiempo simulado)', runs.filter((r) => r.status === 'completada').every((r) => r.duration_ms >= 0.5 * { 1: 60000, 2: 75000, 3: 90000 }[r.level]), JSON.stringify(runs.map((r) => r.duration_ms)));
  check('sin errores de consola ni violaciones de CSP', errores.length === 0, errores.slice(0, 3).join(' | '));
} catch (e) {
  check('ejecución sin excepción', false, String(e.message).slice(0, 300) + ' @ ' + (String(e.stack).match(/ui_historia_flujo\.mjs:\d+/g) ?? []).join(','));
} finally {
  await browser.close();
  const st = await borrar_usuario(uid);
  const resto = await sql(`select count(*)::int as n from public.story_runs where user_id='${uid}'`).catch(() => [{ n: '?' }]);
  console.log(`usuario ${usuario} borrado (HTTP ${st}); filas restantes en story_runs: ${resto[0].n}`);
}
resumen();
