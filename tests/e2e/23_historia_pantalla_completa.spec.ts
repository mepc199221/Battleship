import { expect, test, type Page } from '@playwright/test';

/** Pantalla completa del modo historia: real (Fullscreen API), respaldo CSS, teléfono (orientación) y partida intacta. */

async function zarpar(page: Page, pais = 'Afghanistan', extra = '') {
  await page.goto(`/?test_mode=true&inicio=on&historia_desbloquear=todos${extra}`);
  await page.getByTestId('home-start-historia').click();
  await page.getByTestId('historia-select-pais').selectOption(pais);
  await page.getByTestId('historia-zarpar').click();
  await expect(page.getByTestId('historia-escena')).toBeVisible();
  await page.waitForFunction(() => window.__historia__ !== undefined);
}
const modo = (page: Page) => page.getByTestId('historia-raiz').getAttribute('data-modo-pantalla');
const segundos = async (page: Page) => parseInt((await page.getByTestId('historia-tiempo').textContent()) ?? '0', 10);
const sin_desborde = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

/** Sin Fullscreen API (como Safari en iPhone). */
const sin_api = async (page: Page) =>
  page.addInitScript(() => {
    for (const n of ['requestFullscreen', 'webkitRequestFullscreen']) (Element.prototype as unknown as Record<string, unknown>)[n] = undefined;
    Object.defineProperty(document, 'fullscreenEnabled', { value: false });
  });

test.describe('escritorio 1440x900', () => {
  test('entra y sale con la API real, ocupa toda la pantalla y no pierde la partida', async ({ page }) => {
    await zarpar(page, 'Afghanistan');
    expect(await modo(page)).toBe('normal');
    await page.waitForTimeout(1200);
    const antes = await segundos(page);
    await page.getByTestId('historia-pantalla-completa').click();
    await expect.poll(() => modo(page)).toBe('real');
    expect(await page.evaluate(() => document.fullscreenElement?.getAttribute('data-testid'))).toBe('historia-raiz');
    await expect(page.getByTestId('historia-salir-pantalla-completa')).toBeVisible();
    await expect(page.getByTestId('historia-pantalla-completa')).toHaveCount(0);
    const vp = page.viewportSize()!;
    const b = (await page.getByTestId('historia-escena').boundingBox())!;
    expect(b.width).toBeGreaterThan(vp.width * 0.95);
    expect(b.height).toBeGreaterThan(vp.height * 0.55);
    expect(await page.evaluate(() => window.__historia__ !== undefined)).toBe(true);
    await page.waitForTimeout(1200);
    expect(await segundos(page)).toBeGreaterThanOrEqual(antes + 1); // misma partida, sigue corriendo
    expect(await page.getByTestId('historia-gira-telefono').count()).toBe(0); // no es un teléfono
    await page.getByTestId('historia-salir-pantalla-completa').click();
    await expect.poll(() => modo(page)).toBe('normal');
    await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
    const al_salir = await segundos(page);
    await expect.poll(() => segundos(page), { timeout: 8000 }).toBeGreaterThan(al_salir); // la ruta sigue corriendo tras salir
    await expect(page.getByTestId('historia-pantalla-completa')).toBeVisible();
  });

  test('si el navegador sale solo (Esc nativo) la interfaz se entera', async ({ page }) => {
    await zarpar(page);
    await page.getByTestId('historia-pantalla-completa').click();
    await expect.poll(() => modo(page)).toBe('real');
    await page.evaluate(() => document.exitFullscreen());
    await expect.poll(() => modo(page)).toBe('normal');
    await expect(page.getByTestId('historia-pantalla-completa')).toBeVisible();
  });

  test('respaldo CSS sin Fullscreen API: cubre la ventana y Esc solo sale (no pausa)', async ({ page }) => {
    await sin_api(page);
    await zarpar(page);
    await page.getByTestId('historia-pantalla-completa').click();
    await expect.poll(() => modo(page)).toBe('pseudo');
    const raiz = page.getByTestId('historia-raiz');
    expect(await raiz.evaluate((e) => getComputedStyle(e).position)).toBe('fixed');
    const vp = page.viewportSize()!;
    const r = (await raiz.boundingBox())!;
    expect(r.width).toBeCloseTo(vp.width, 0);
    expect(r.height).toBeCloseTo(vp.height, 0);
    await page.waitForFunction(() => window.__historia__ !== undefined);
    await page.keyboard.press('Escape');
    await expect.poll(() => modo(page)).toBe('normal');
    await expect(page.getByTestId('historia-pausa')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('historia-pantalla-completa')).toBeVisible();
  });

  test('la pantalla completa sobrevive a terminar la ruta y a reintentar', async ({ page }) => {
    await sin_api(page);
    await zarpar(page, 'Afghanistan', '&historia_rapida=1');
    await page.getByTestId('historia-pantalla-completa').click();
    await expect.poll(() => modo(page)).toBe('pseudo');
    await page.waitForFunction(() => (window.__historia__?.objetos().length ?? 0) > 0, undefined, { timeout: 15_000 });
    await page.evaluate(() => window.__historia__!.autojugar(true));
    await expect(page.getByTestId('historia-fin')).toBeVisible({ timeout: 30_000 });
    expect(await modo(page)).toBe('pseudo');
    await page.getByTestId('historia-reintentar').click();
    await expect(page.getByTestId('historia-escena')).toBeVisible();
    expect(await modo(page)).toBe('pseudo');
  });

  test('en el mapa también hay botón y se sale a normal', async ({ page }) => {
    await sin_api(page);
    await page.goto('/?test_mode=true&inicio=on');
    await page.getByTestId('home-start-historia').click();
    await page.getByTestId('historia-pantalla-completa').click();
    await expect.poll(() => modo(page)).toBe('pseudo');
    await page.getByTestId('historia-salir-pantalla-completa').click();
    await expect.poll(() => modo(page)).toBe('normal');
  });
});

test.describe('teléfono horizontal 844x390', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  test('HUD compacto, controles sobre la escena y todo dentro de la pantalla', async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __bloqueos: string[] }).__bloqueos = [];
      Object.defineProperty(screen.orientation, 'lock', { value: (o: string) => ((window as unknown as { __bloqueos: string[] }).__bloqueos.push(o), Promise.reject(new Error('no permitido'))), configurable: true });
    });
    await zarpar(page, 'Japan');
    await page.getByTestId('historia-pantalla-completa').click();
    await expect.poll(async () => (await modo(page)) !== 'normal').toBe(true);
    await expect.poll(() => page.evaluate(() => (window as unknown as { __bloqueos: string[] }).__bloqueos)).toEqual(['landscape']); // intenta bloquear y ignora el rechazo
    await expect(page.getByTestId('historia-gira-telefono')).toHaveCount(0); // ya está en horizontal
    const escena = (await page.getByTestId('historia-escena').boundingBox())!;
    expect(escena.height).toBeGreaterThan(250);
    expect(escena.width).toBeGreaterThan(800);
    for (const id of ['historia-pausa', 'historia-radio', 'historia-salir-pantalla-completa']) {
      const b = (await page.getByTestId(id).boundingBox())!;
      expect(b.x, id).toBeGreaterThanOrEqual(0);
      expect(b.y, id).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, id).toBeLessThanOrEqual(844);
      expect(b.y + b.height, id).toBeLessThanOrEqual(390);
    }
    // Los controles están sobre la escena (superpuestos), no debajo.
    const pausa = (await page.getByTestId('historia-pausa').boundingBox())!;
    expect(pausa.y).toBeLessThan(escena.y + escena.height);
    // El botón de salir es un icono en la esquina superior derecha de la escena.
    const salir = (await page.getByTestId('historia-salir-pantalla-completa').boundingBox())!;
    expect(salir.x + salir.width).toBeGreaterThan(escena.x + escena.width - 60);
    expect(salir.y).toBeLessThan(escena.y + 60);
    expect(await sin_desborde(page)).toBe(true);
    // Sigue jugable: la flecha mueve el barco.
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => window.__historia__!.barco().carril === 1);
  });
});

test.describe('teléfono vertical 390x844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('aviso «Gira el teléfono» (descartable), sin desborde y la partida sigue', async ({ page }) => {
    await zarpar(page, 'Japan');
    const antes = await segundos(page);
    await page.getByTestId('historia-pantalla-completa').click();
    await expect.poll(async () => (await modo(page)) !== 'normal').toBe(true);
    await expect(page.getByTestId('historia-gira-telefono')).toBeVisible();
    await expect(page.getByTestId('historia-gira-telefono')).toContainText('Gira el teléfono');
    expect(await sin_desborde(page)).toBe(true);
    await page.getByTestId('historia-gira-ignorar').click();
    await expect(page.getByTestId('historia-gira-telefono')).toHaveCount(0);
    await page.waitForTimeout(1200);
    expect(await segundos(page)).toBeGreaterThan(antes);
    for (const id of ['historia-pausa', 'historia-radio']) {
      const b = (await page.getByTestId(id).boundingBox())!;
      expect(b.y + b.height, id).toBeLessThanOrEqual(844);
      expect(b.x + b.width, id).toBeLessThanOrEqual(390);
    }
    await page.getByTestId('historia-salir-pantalla-completa').click();
    await expect.poll(() => modo(page)).toBe('normal');
  });
});

test.describe('390x844 sin pantalla táctil (no es un teléfono)', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('no muestra el aviso de girar', async ({ page }) => {
    await zarpar(page);
    await page.getByTestId('historia-pantalla-completa').click();
    await expect.poll(async () => (await modo(page)) !== 'normal').toBe(true);
    await expect(page.getByTestId('historia-gira-telefono')).toHaveCount(0);
  });
});
