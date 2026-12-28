import { expect, test, type Page } from '@playwright/test';

const url = (extra = '') => `/?test_mode=true${extra}`;

/** Registra errores de consola y fallos de página; las llamadas a /api/historia se simulan (sin sesión no deben ocurrir). */
function vigilar(page: Page) {
  const errores: string[] = [];
  const llamadas: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  page.on('pageerror', (e) => errores.push(e.message));
  void page.route('**/api/historia/**', (r) => {
    llamadas.push(r.request().url());
    return r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: { code: 'not_found', message: 'no' } }) });
  });
  return { errores, llamadas };
}

async function zarpar(page: Page, pais = 'Afghanistan', extra = '') {
  await page.goto(url('&inicio=on' + extra));
  await page.getByTestId('home-start-historia').click();
  await expect(page.getByTestId('screen-historia')).toBeVisible();
  await page.getByTestId('historia-select-pais').selectOption(pais);
  await expect(page.getByTestId('historia-pais')).toContainText('Nivel');
  await page.getByTestId('historia-zarpar').click();
  await expect(page.getByTestId('historia-escena')).toBeVisible();
}

test.describe('modo historia', () => {
  test('abrir, elegir país, ver el timeline y disparar a un objeto baja su barra', async ({ page }) => {
    const v = vigilar(page);
    await zarpar(page);
    await expect(page.getByTestId('historia-timeline')).toBeVisible();
    expect(await page.getByTestId('historia-marca-oleada').count()).toBeGreaterThanOrEqual(5);
    await expect(page.getByTestId('historia-marca-jefe')).toHaveCount(1);
    await expect(page.getByTestId('historia-casco')).toHaveAttribute('aria-label', 'Casco 5 de 5');
    await page.waitForFunction(() => (window.__historia__?.objetos().length ?? 0) > 0, undefined, { timeout: 15_000 });
    const caja = (await page.getByTestId('historia-escena').boundingBox())!;
    // Apunta al objeto más cercano y dispara hasta que su vida baje.
    const antes = await page.evaluate(() => window.__historia__!.objetos().sort((a, b) => b.y - a.y)[0]);
    let despues = antes;
    for (let i = 0; i < 8 && despues.vida >= antes.vida; i++) {
      const o = await page.evaluate((id) => window.__historia__!.objetos().find((x) => x.id === id) ?? null, antes.id);
      if (!o) break;
      await page.mouse.click(caja.x + o.x * caja.width, caja.y + o.y * caja.height);
      await page.waitForTimeout(400);
      despues = (await page.evaluate((id) => window.__historia__!.objetos().find((x) => x.id === id) ?? null, antes.id)) ?? { ...antes, vida: 0 };
    }
    expect(despues.vida).toBeLessThan(antes.vida);
    await expect(page.getByTestId('historia-precision')).not.toHaveText('0%');
    await expect(page.getByTestId('historia-aviso')).toContainText('no se guarda');
    expect(v.llamadas).toHaveLength(0);
    expect(v.errores).toEqual([]);
  });

  test('ruta rápida con piloto automático: victoria', async ({ page }) => {
    const v = vigilar(page);
    await zarpar(page, 'Afghanistan', '&historia_rapida=1');
    await page.evaluate(() => window.__historia__!.autojugar(true));
    await expect(page.getByTestId('historia-fin')).toBeVisible({ timeout: 25_000 });
    await expect(page.getByTestId('historia-fin')).toHaveAttribute('data-resultado', 'victoria');
    await expect(page.getByTestId('historia-fin-titulo')).toBeFocused();
    await expect(page.getByTestId('historia-reintentar')).toBeVisible();
    await page.getByTestId('historia-volver').click();
    await expect(page.getByTestId('screen-historia')).toBeVisible();
    expect(v.errores).toEqual([]);
  });

  test('derrota por casco y reintentar', async ({ page }) => {
    await zarpar(page, 'Afghanistan', '&historia_rapida=1');
    await expect(page.getByTestId('historia-fin')).toBeVisible({ timeout: 25_000 });
    await expect(page.getByTestId('historia-fin')).toHaveAttribute('data-resultado', 'derrota');
    await page.getByTestId('historia-reintentar').click();
    await expect(page.getByTestId('historia-fin')).toBeHidden();
    await expect(page.getByTestId('historia-casco')).toHaveAttribute('aria-label', /Casco [1-5] de 5/);
  });

  test('móvil 390 px: sin desborde horizontal', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await zarpar(page);
    const desborde = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await desborde()).toBeLessThanOrEqual(0);
    await page.getByTestId('historia-izq').click();
    await expect(page.getByTestId('historia-der')).toBeVisible();
    expect(await desborde()).toBeLessThanOrEqual(0);
  });

  test('la portada ofrece el modo historia', async ({ page }) => {
    await page.goto(url('&inicio=on'));
    await page.getByTestId('home-start-historia').click();
    await expect(page.getByTestId('screen-historia')).toBeVisible();
  });
});
