import { expect, test, type Page } from '@playwright/test';

/** Tareas 6.9-6.12: teclado, foco, estado de guardado y pulido visual del modo historia (API simulada con page.route). */

const SESION = { access_token: 'tok_falso', refresh_token: 'ref_falso', usuario: 'qa_mock' };

interface opts {
  con_sesion?: boolean;
  fin_ms?: number;
  conquistados?: string[];
}

async function preparar(page: Page, { con_sesion = false, fin_ms = 0, conquistados = [] }: opts = {}) {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(e.message));
  if (con_sesion) await page.addInitScript((s) => localStorage.setItem('ba_online_session', JSON.stringify(s)), SESION);
  await page.route('**/api/historia/**', async (r) => {
    const accion = new URL(r.request().url()).pathname.split('/').pop();
    const json = (cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) });
    if (accion === 'progreso')
      return json({ paises: conquistados.map((c) => ({ country: c, conquered_at: '2026-01-01T00:00:00Z', best_score: 850, best_time_ms: 60000, stars: 2 })) });
    if (accion === 'inicio') return json({ run_id: 'run-1', seed: 4242, level: 1, started_at: new Date().toISOString() });
    if (fin_ms) await new Promise((x) => setTimeout(x, fin_ms));
    return json({ status: 'derrota', score: 500, stars: 1, conquistado: false });
  });
  return errores;
}

async function zarpar(page: Page, pais = 'Afghanistan', extra = '') {
  await page.goto(`/?test_mode=true&inicio=on${extra}`);
  await page.getByTestId('home-start-historia').click();
  await page.getByTestId('historia-select-pais').selectOption(pais);
  await page.getByTestId('historia-zarpar').click();
  await expect(page.getByTestId('historia-escena')).toBeVisible();
}

const terminar = async (page: Page) => {
  await page.waitForFunction(() => (window.__historia__?.objetos().length ?? 0) > 0, undefined, { timeout: 15_000 });
  await page.evaluate(() => window.__historia__!.autojugar(true));
  await expect(page.getByTestId('historia-fin')).toBeVisible({ timeout: 25_000 });
};
const dentro_del_viewport = async (page: Page, id: string) => {
  const b = (await page.getByTestId(id).boundingBox())!;
  const vp = page.viewportSize()!;
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.y + b.height).toBeLessThanOrEqual(vp.height);
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(vp.width);
};

test.describe('6.9 / 6.10 teclado y foco', () => {
  test('Espacio con el foco en Pausa la activa; con el foco en la escena dispara', async ({ page }) => {
    await preparar(page);
    await zarpar(page);
    await page.getByTestId('historia-pausa').focus();
    await page.keyboard.press('Space');
    await expect(page.getByTestId('historia-pausa')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Space');
    await expect(page.getByTestId('historia-pausa')).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('historia-escena').focus();
    const prevenido = await page.evaluate(() => {
      const e = new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true });
      document.querySelector('[data-testid="historia-escena"]')!.dispatchEvent(e);
      return e.defaultPrevented;
    });
    expect(prevenido).toBe(true);
  });

  test('al zarpar el foco está en la escena, que tiene nombre accesible', async ({ page }) => {
    await preparar(page);
    await zarpar(page);
    await expect(page.getByTestId('historia-escena')).toBeFocused();
    await expect(page.getByTestId('historia-escena')).toHaveAttribute('aria-label', /Escena de combate/);
  });

  test('diálogo final: Tab y Mayús+Tab no salen; Esc vuelve al mapa y deja el foco en el selector', async ({ page }) => {
    await preparar(page);
    await zarpar(page, 'Afghanistan', '&historia_rapida=1');
    await terminar(page);
    const dentro = () => page.evaluate(() => !!document.activeElement?.closest('[data-testid="historia-fin"]'));
    await expect(page.getByTestId('historia-fin-titulo')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    expect(await dentro()).toBe(true);
    await expect(page.getByTestId('historia-volver')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('historia-reintentar')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(page.getByTestId('historia-volver')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('screen-historia')).toBeVisible();
    await expect(page.getByTestId('historia-select-pais')).toBeFocused();
  });
});

test.describe('6.11 estado del guardado', () => {
  test('mientras fin está en vuelo se lee «Guardando…», nunca «Resultado sin guardar.»', async ({ page }) => {
    await preparar(page, { con_sesion: true, fin_ms: 1500 });
    await page.addInitScript(() => {
      // Registra todos los textos que toma el estado de guardado (detecta parpadeos del texto engañoso).
      (window as unknown as { __textos: Set<string> }).__textos = new Set();
      new MutationObserver(() => {
        const el = document.querySelector('[data-testid="historia-fin-guardado"]');
        if (el) (window as unknown as { __textos: Set<string> }).__textos.add(el.textContent ?? '');
      }).observe(document, { subtree: true, childList: true, characterData: true });
    });
    await zarpar(page, 'Afghanistan', '&historia_rapida=1');
    await terminar(page);
    await expect(page.getByTestId('historia-fin-guardado')).toHaveText('Guardando el resultado…');
    await expect(page.getByTestId('historia-fin-guardado')).toHaveText('Progreso guardado en su cuenta.', { timeout: 5_000 });
    const textos = await page.evaluate(() => [...(window as unknown as { __textos: Set<string> }).__textos]);
    expect(textos).not.toContain('Resultado sin guardar.');
  });
});

test.describe('6.12 pulido visual', () => {
  test('escritorio 1440x900: sin panel de voz y HUD, escena y controles caben sin desplazarse', async ({ page }) => {
    await preparar(page);
    await zarpar(page);
    await expect(page.getByTestId('voice-controls')).toHaveCount(0);
    await expect(page.getByTestId('sound-toggle')).toBeVisible();
    for (const id of ['historia-hud', 'historia-escena', 'historia-pausa']) await dentro_del_viewport(page, id);
    await page.screenshot({ path: 'test-results/historia_escritorio.png' });
  });

  test('móvil 390x844: al zarpar los botones Izquierda/Pausa/Derecha están a la vista, sin desborde', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await preparar(page);
    await zarpar(page);
    for (const id of ['historia-hud', 'historia-escena', 'historia-izq', 'historia-pausa', 'historia-der']) await dentro_del_viewport(page, id);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: 'test-results/historia_movil.png' });
  });

  test('móvil: pantalla final con fondo opaco y botones siempre dentro de la pantalla (también en horizontal)', async ({ page }) => {
    for (const vp of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(vp);
      await preparar(page);
      await zarpar(page, 'Afghanistan', '&historia_rapida=1&sin_persistencia=1');
      await terminar(page);
      const alfa = await page.getByTestId('historia-fin').evaluate((e) => getComputedStyle(e).backgroundColor);
      expect(alfa).not.toMatch(/rgba\(.*,\s*0?\.\d+\)/); // sin transparencia
      await dentro_del_viewport(page, 'historia-reintentar');
      await dentro_del_viewport(page, 'historia-volver');
      await page.screenshot({ path: `test-results/historia_fin_${vp.width}.png` });
      await page.unrouteAll();
    }
  });

  test('derrota en rojo con estrellas vacías visibles; el casco vacío y la leyenda se ven', async ({ page }) => {
    await preparar(page);
    await zarpar(page, 'Afghanistan', '&historia_rapida=1');
    await expect(page.getByTestId('historia-leyenda')).toContainText('Oleada');
    await expect(page.getByTestId('historia-leyenda')).toContainText('Jefe');
    await expect(page.getByTestId('historia-fin')).toBeVisible({ timeout: 25_000 });
    await expect(page.getByTestId('historia-fin')).toHaveAttribute('data-resultado', 'derrota');
    await expect(page.getByTestId('historia-fin-titulo')).toHaveClass(/text-red-/);
    await expect(page.getByTestId('historia-fin-estrellas').locator('span').first()).toHaveClass(/text-slate-400|text-amber/);
    const hud = page.getByTestId('historia-casco').locator('span.text-slate-300\\/80');
    expect(await hud.count()).toBeGreaterThan(0);
  });

  test('un país conquistado pequeño (Fiyi) tiene marca visible y leyenda en el mapa', async ({ page }) => {
    await preparar(page, { con_sesion: true, conquistados: ['Fiji'] });
    await page.goto('/?test_mode=true&inicio=on');
    await page.getByTestId('home-start-historia').click();
    await expect(page.getByTestId('map-leyenda-conquistado')).toContainText('conquistado');
    const marca = page.locator('[data-testid^="mapa-marca-"]');
    await expect(marca).toHaveCount(1);
    const caja = (await marca.locator('circle').last().boundingBox())!;
    expect(caja.width).toBeGreaterThanOrEqual(6);
    // La marca está en el Pacífico sur, al este de Australia y a su altura (la caja del trazo de Fiyi abarca el mapa entero por el antimeridiano).
    const australia = (await page.getByTestId('country-australia').boundingBox())!;
    const cx = caja.x + caja.width / 2;
    const cy = caja.y + caja.height / 2;
    expect(cx).toBeGreaterThan(australia.x + australia.width);
    expect(cy).toBeGreaterThan(australia.y);
    expect(cy).toBeLessThan(australia.y + australia.height);
    await page.mouse.move(5, 5);
    await page.getByTestId('world-map').screenshot({ path: 'test-results/historia_mapa.png' });
  });
});
