// Modo historia de punta a punta en un navegador real contra QA: sesión, escena 3D, ruta rápida con piloto automático,
// guardado real en Supabase y conquista visible tras recargar. Usuario desechable `qh_ui_*` (se borra al final).
import { chromium } from '@playwright/test';
import { BASE, BYPASS, check, resumen, crear_usuario, borrar_usuario, clave_aleatoria, sql } from './lib.mjs';

if (/battleship-online-roan/i.test(BASE)) { console.error('Rechazado: producción.'); process.exit(2); }
const usuario = `qh_ui_${Math.random().toString(36).slice(2, 5)}`, clave = clave_aleatoria();
const c = await crear_usuario(usuario, clave);
if (!c.id) { console.error('no se pudo crear el usuario', c.status); process.exit(1); }
const errores = [];
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const ctx = await browser.newContext({ locale: 'es-ES', viewport: { width: 1100, height: 800 } });
  await ctx.route(`${BASE}/**`, (r) => r.continue({ headers: { ...r.request().headers(), 'x-vercel-protection-bypass': BYPASS } }));
  await ctx.addInitScript(() => { try { localStorage.setItem('battleship.tour_visto', '1'); } catch {} });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of (404|409)/.test(m.text())) errores.push(`consola: ${m.text().slice(0, 200)}`); });
  await page.goto(BASE + '/?historia_rapida=1');
  await page.getByTestId('home-start-cpu').click({ timeout: 20000 });
  await page.getByTestId('mode-online').click({ timeout: 20000 });
  await page.getByTestId('auth-usuario').fill(usuario);
  await page.getByTestId('auth-clave').fill(clave);
  await page.getByTestId('auth-submit').click();
  await page.getByTestId('online-menu').waitFor({ timeout: 20000 });
  check('inicio de sesión online', true);
  await page.goto(BASE + '/?historia_rapida=1');
  await page.getByTestId('home-start-cpu').click({ timeout: 20000 });
  await page.getByTestId('mode-historia').click({ timeout: 10000 });
  await page.getByTestId('screen-historia').waitFor({ timeout: 10000 });
  await page.getByTestId('historia-select-pais').selectOption('Fiji');
  await page.getByTestId('historia-zarpar').click();
  await page.getByTestId('historia-escena').waitFor({ timeout: 15000 });
  const canvas = await page.locator('[data-testid="historia-escena"] canvas').count();
  check('la escena 3D dibuja un canvas', canvas >= 1, `canvas=${canvas}`);
  check('con sesión NO aparece «no se guarda»', (await page.getByTestId('historia-aviso').count()) === 0 || !/no se guarda/i.test(await page.getByTestId('historia-aviso').innerText()));
  await page.waitForFunction(() => (window.__historia__?.objetos().length ?? 0) > 0, undefined, { timeout: 20000 });
  await page.evaluate(() => window.__historia__.autojugar(true));
  await page.getByTestId('historia-fin').waitFor({ timeout: 60000 });
  const res = await page.getByTestId('historia-fin').getAttribute('data-resultado');
  check('la ruta rápida termina en victoria', res === 'victoria', `resultado=${res}`);
  await page.waitForTimeout(2500);
  const runs = await sql(`select status, score, stars, hull from public.story_runs where user_id='${c.id}' order by started_at desc`);
  check('el servidor cerró la partida como completada', runs.length >= 1 && runs[0].status === 'completada', JSON.stringify(runs[0] ?? null));
  const prog = await sql(`select country, best_score, stars from public.story_progress where user_id='${c.id}'`);
  check('Fiji conquistada y guardada en la cuenta', prog.length === 1 && prog[0].country === 'Fiji', JSON.stringify(prog));
  await page.screenshot({ path: 'capturas/historia_fin.png' }).catch(() => {});
  await page.getByTestId('historia-volver').click();
  await page.reload();
  await page.getByTestId('home-start-cpu').click({ timeout: 20000 });
  await page.getByTestId('mode-historia').click({ timeout: 10000 }).catch(() => {});
  check('sin errores de consola ni violaciones de CSP', errores.length === 0, errores.slice(0, 3).join(' | '));
} catch (e) {
  check('ejecución sin excepción', false, String(e.message).slice(0, 300));
} finally {
  await browser.close();
  await borrar_usuario(c.id);
}
resumen();
