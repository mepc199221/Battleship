import { expect, test, type Page } from '@playwright/test';

/** Controles del modo historia: sin botones de carril, deslizar (toque real y ratón) y botón de pantalla completa en la esquina. */

async function zarpar(page: Page) {
  await page.goto('/?test_mode=true&inicio=on');
  await page.getByTestId('home-start-historia').click();
  await page.getByTestId('historia-select-pais').selectOption('Afghanistan');
  await page.getByTestId('historia-zarpar').click();
  await expect(page.getByTestId('historia-escena')).toBeVisible();
  await page.waitForFunction(() => window.__historia__ !== undefined);
}
const carril = (page: Page) => page.evaluate(() => window.__historia__!.barco().carril);
const disparos = (page: Page) => page.evaluate(() => window.__historia__!.disparos());

/** Deslizamiento con toques reales (CDP), sin eventos sintéticos de puntero. */
async function deslizar_toque(page: Page, dx: number) {
  const c = (await page.getByTestId('historia-escena').boundingBox())!;
  const x0 = c.x + c.width / 2;
  const y0 = c.y + c.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
  for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (dx * i) / 6, y: y0 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

for (const [nombre, w, h] of [['390x844', 390, 844], ['844x390', 844, 390]] as const) {
  test.describe(`controles por deslizamiento ${nombre}`, () => {
    test.use({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });

    test('sin botones de carril; el botón de pantalla completa está en la esquina de la escena', async ({ page }) => {
      await page.goto('/?test_mode=true&inicio=on');
      await page.getByTestId('home-start-historia').click();
      await expect(page.getByTestId('historia-select-pais')).toBeVisible();
      await expect(page.getByTestId('historia-pantalla-completa')).toHaveCount(0); // no está en el selector
      await page.getByTestId('historia-select-pais').selectOption('Afghanistan');
      await page.getByTestId('historia-zarpar').click();
      await page.waitForFunction(() => window.__historia__ !== undefined);
      await expect(page.getByTestId('historia-izq')).toHaveCount(0);
      await expect(page.getByTestId('historia-der')).toHaveCount(0);
      const esc = (await page.getByTestId('historia-escena').boundingBox())!;
      const b = (await page.getByTestId('historia-pantalla-completa').boundingBox())!;
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.x + b.width).toBeLessThanOrEqual(esc.x + esc.width + 1);
      expect(b.x + b.width).toBeGreaterThan(esc.x + esc.width - 24);
      expect(b.y).toBeGreaterThanOrEqual(esc.y - 1);
      expect(b.y).toBeLessThan(esc.y + 24);
    });

    test('tocar el botón de esquina no dispara ni mueve el barco; deslizar con el dedo cambia de carril', async ({ page }) => {
      await zarpar(page);
      await page.waitForFunction(() => (window.__historia__?.objetos().length ?? 0) > 0, undefined, { timeout: 15_000 });
      await page.getByTestId('historia-pantalla-completa').tap();
      await expect(page.getByTestId('historia-salir-pantalla-completa')).toBeVisible(); // visible también en pantalla completa
      expect(await disparos(page)).toBe(0);
      expect(await carril(page)).toBe(0);
      if (h > w) await page.getByTestId('historia-gira-ignorar').click(); // el aviso de girar tapa el centro en vertical
      await deslizar_toque(page, 120);
      await expect.poll(() => carril(page)).toBe(1);
      await deslizar_toque(page, -240);
      await expect.poll(() => carril(page)).toBe(-1);
      expect(await disparos(page)).toBe(0);
    });
  });
}

test.describe('ratón y teclado', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('arrastrar con el ratón mueve de carril sin disparar', async ({ page }) => {
    await zarpar(page);
    const c = (await page.getByTestId('historia-escena').boundingBox())!;
    const x0 = c.x + c.width / 2;
    const y0 = c.y + c.height / 2;
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move(x0 + 60, y0, { steps: 6 });
    await page.mouse.up();
    expect(await carril(page)).toBe(1);
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move(x0 - 100, y0, { steps: 8 });
    await page.mouse.up();
    expect(await carril(page)).toBe(-1);
    expect(await disparos(page)).toBe(0);
  });

  test('la pista de deslizamiento es decorativa y desaparece; el botón de esquina se alcanza con Tab', async ({ page }) => {
    await zarpar(page);
    const pista = page.getByTestId('historia-pista-deslizar');
    await expect(pista).toHaveAttribute('aria-hidden', 'true');
    await page.keyboard.press('ArrowRight');
    await expect(pista).toHaveCount(0);
    await page.getByTestId('historia-escena').focus();
    await page.keyboard.press('Shift+Tab');
    await expect(page.getByTestId('historia-pantalla-completa')).toBeFocused();
  });
});
