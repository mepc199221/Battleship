// Reproduce (en QA real, navegador a velocidad normal) por qué `fin` devuelve 422 en rutas legítimas:
//  A) victoria en Japón (nivel 3, 90 s) con piloto automático, a VIEWPORT (por defecto 1280x900; probar 390x844);
//  B) derrota legítima en Brasil (nivel 2) sin disparar.
// Imprime estado y cuerpo de cada llamada a /api/historia/* y el perfil de los disparos enviados (cantidad, ritmo máximo
// en 5 s). Usuario desechable `qf_d_*` que se borra siempre. Uso: node ui_historia_422.mjs [ancho] [alto] [solo_victoria|solo_derrota]
import { chromium } from '@playwright/test';
import { BASE, BYPASS, check, resumen, crear_usuario, borrar_usuario, clave_aleatoria, sql } from './lib.mjs';

if (/battleship-online-roan/i.test(BASE)) { console.error('Rechazado: producción.'); process.exit(2); }
const [ancho = 1280, alto = 900, solo = ''] = process.argv.slice(2);
const usuario = `qf_d_${Math.random().toString(36).slice(2, 5)}`, clave = clave_aleatoria();
const c = await crear_usuario(usuario, clave);
if (!c.id) { console.error('no se pudo crear el usuario', c.status); process.exit(1); }

// Campaña: el servidor solo deja jugar los países desbloqueados (3 al inicio: Afghanistan, Albania y Angola).
// Para jugar Japón (nivel 3) se siembra una fila de story_progress que lo deja abierto (los conquistados siempre se pueden repetir).
await sql(`insert into public.story_progress (user_id, country, best_score, best_time_ms, stars) values ('${c.id}', 'Japan', 0, 1, 0) on conflict do nothing`);
const t0 = Date.now();
const log = (m) => console.log(`[${Math.round((Date.now() - t0) / 1000)}s] ${m}`);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const ctx = await browser.newContext({ locale: 'es-ES', viewport: { width: Number(ancho), height: Number(alto) } });
  await ctx.route(`${BASE}/**`, (r) => r.continue({ headers: { ...r.request().headers(), 'x-vercel-protection-bypass': BYPASS } }));
  await ctx.addInitScript(() => { try { localStorage.setItem('battleship.tour_visto', '1'); } catch {} });
  const page = await ctx.newPage();
  page.on('response', async (r) => {
    if (!/\/api\/historia\/(inicio|fin)/.test(r.url())) return;
    const accion = r.url().split('/').pop();
    let cuerpo = (await r.text().catch(() => '')).slice(0, 220);
    let perfil = '';
    if (accion === 'fin') {
      try {
        const e = JSON.parse(r.request().postData() ?? '{}');
        const t = (e.eventos ?? []).map((x) => x.t);
        let max5 = 0;
        for (let i = 0, j = 0; i < t.length; i++) { while (t[i] - t[j] >= 5000) j++; max5 = Math.max(max5, i - j + 1); }
        perfil = ` | disparos=${t.length} carriles=${(e.carril ?? []).length} t_ultimo=${t.at(-1)} max_en_5s=${max5}`;
      } catch { perfil = ' | (cuerpo no analizable)'; }
    }
    log(`${accion} → ${r.status()} ${cuerpo}${perfil}`);
  });
  await page.goto(BASE + '/');
  await page.getByTestId('home-start-cpu').click({ timeout: 20000 });
  await page.getByTestId('mode-online').click({ timeout: 20000 });
  await page.getByTestId('auth-usuario').fill(usuario);
  await page.getByTestId('auth-clave').fill(clave);
  await page.getByTestId('auth-submit').click();
  await page.getByTestId('online-menu').waitFor({ timeout: 20000 });
  await page.goto(BASE + '/');
  await page.getByTestId('home-start-cpu').click({ timeout: 20000 });
  await page.getByTestId('mode-historia').click({ timeout: 10000 });
  await page.getByTestId('screen-historia').waitFor();
  const ruta = async (pais, auto) => {
    await page.getByTestId('historia-select-pais').selectOption(pais);
    await page.getByTestId('historia-zarpar').click();
    await page.waitForFunction(() => (window.__historia__?.objetos().length ?? 0) > 0, undefined, { timeout: 30000 });
    if (auto) await page.evaluate(() => window.__historia__.autojugar(true));
    await page.getByTestId('historia-fin').waitFor({ timeout: 200000 });
    await page.waitForFunction(() => !/^Resultado sin guardar\.$/.test(document.querySelector('[data-testid="historia-fin-guardado"]')?.textContent ?? ''), undefined, { timeout: 15000 }).catch(() => {});
    const res = await page.getByTestId('historia-fin').getAttribute('data-resultado');
    const guardado = await page.getByTestId('historia-fin-guardado').innerText();
    log(`${pais}: ${res} · «${guardado}»`);
    return { res, guardado };
  };
  if (solo !== 'solo_derrota') {
    const a = await ruta('Japan', true);
    check(`A) victoria en Japón (${ancho}x${alto}) se guarda`, a.res === 'victoria' && /guardado en su cuenta/i.test(a.guardado), JSON.stringify(a));
    await page.getByTestId('historia-volver').click();
  }
  if (solo !== 'solo_victoria') {
    const b = await ruta('Afghanistan', false);
    check('B) derrota legítima se registra (no «No se pudo guardar»)', b.res === 'derrota' && /guardado en su cuenta/i.test(b.guardado), JSON.stringify(b));
  }
  console.log(JSON.stringify(await sql(`select country, level, status, score, hull, duration_ms, started_at, finished_at from public.story_runs where user_id='${c.id}' order by started_at`)));
} catch (e) {
  check('ejecución sin excepción', false, String(e.message).slice(0, 400));
} finally {
  await browser.close();
  console.log(`usuario ${usuario} borrado (HTTP ${await borrar_usuario(c.id)})`);
}
resumen();
