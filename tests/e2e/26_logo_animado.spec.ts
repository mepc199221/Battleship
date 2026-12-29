import { expect, test } from '@playwright/test';
import { fire_by_click, start_battle_by_clicks, test_mode_url } from './helpers';

test.describe('logo animado', () => {
  test('arranque: se ve el logo antes de que cargue React y luego aparece la portada', async ({ page }) => {
    // Se retrasa el módulo principal: mientras tanto solo debe verse la pantalla inicial de index.html.
    await page.route('**/src/main.tsx*', async (route) => {
      await new Promise((r) => setTimeout(r, 1200));
      await route.continue();
    });
    await page.goto('/?test_mode=true&inicio=on', { waitUntil: 'commit' });
    await expect(page.getByTestId('arranque-inicial')).toBeVisible();
    await expect(page.getByTestId('arranque-inicial')).toContainText('Cargando');
    await expect(page.getByTestId('home-page')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('arranque-inicial')).toHaveCount(0);
  });

  test('móvil 390x844: la pantalla de arranque no desborda', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route('**/src/main.tsx*', async (route) => {
      await new Promise((r) => setTimeout(r, 1000));
      await route.continue();
    });
    await page.goto('/?test_mode=true&inicio=on', { waitUntil: 'commit' });
    await expect(page.getByTestId('arranque-inicial')).toBeVisible();
    const sin_desborde = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(sin_desborde).toBe(true);
    await expect(page.getByTestId('home-page')).toBeVisible({ timeout: 15_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test('con ?test_mode=true no hay transiciones', async ({ page }) => {
    await page.goto(`${test_mode_url}&inicio=on`);
    await page.getByTestId('title-home').count();
    await page.getByTestId('home-start-cpu').click().catch(() => undefined);
    await expect(page.getByTestId('logo-animado')).toHaveCount(0);
  });

  test('transición: aparece al cambiar de pantalla, no bloquea clics y desaparece sola', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/?test_mode=true&inicio=on&transiciones=on');
    await expect(page.getByTestId('home-page')).toBeVisible();
    await page.getByTestId('home-start-versus').click();
    const logo = page.getByTestId('logo-animado');
    await expect(logo).toHaveAttribute('data-variante', 'transicion');
    await expect(logo).toHaveAttribute('aria-hidden', 'true');
    // El clic atraviesa la capa (pointer-events: none).
    const pe = await page.locator('.logo-anim-completa').evaluate((el) => getComputedStyle(el).pointerEvents);
    expect(pe).toBe('none');
    await page.getByTestId('title-home').click();
    await expect(page.getByTestId('home-page')).toBeVisible();
    await expect(logo).toHaveCount(0, { timeout: 2_000 });
  });

  test('?sin_transiciones=1 las apaga aunque se pidan', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on&transiciones=on&sin_transiciones=1');
    await page.getByTestId('home-start-versus').click();
    await expect(page.getByTestId('screen-versus')).toBeVisible();
    await expect(page.getByTestId('logo-animado')).toHaveCount(0);
  });

  test('prefers-reduced-motion: la transición no anima el barrido (solo fundido)', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/?test_mode=true&inicio=on&transiciones=on');
    await page.getByTestId('home-start-versus').click();
    const barrido = page.locator('.logo-anim-barrido');
    await expect(barrido).toHaveCount(1);
    const anim = await barrido.evaluate((el) => getComputedStyle(el).animationName);
    expect(anim).toBe('none');
  });

  test('con movimiento permitido el barrido sí anima', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/?test_mode=true&inicio=on&transiciones=on');
    await page.getByTestId('home-start-versus').click();
    const anim = await page.locator('.logo-anim-barrido').evaluate((el) => getComputedStyle(el).animationName);
    expect(anim).toBe('logo-barrido');
  });

  test('en combate nunca se cubre la pantalla con el logo, aunque las transiciones estén encendidas', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await start_battle_by_clicks(page, 'country-brazil', '/?test_mode=true&transiciones=on');
    await expect(page.getByTestId('screen-battle')).toBeVisible();
    await expect(page.getByTestId('logo-animado')).toHaveCount(0);
    await fire_by_click(page, 'J10');
    await expect(page.getByTestId('logo-animado')).toHaveCount(0);
  });
});
