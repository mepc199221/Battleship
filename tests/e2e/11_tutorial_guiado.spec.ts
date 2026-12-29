import { expect, test, type Page } from '@playwright/test';
import { all_enemy_ship_cells, en_menu_opciones, fire_by_click, speech_mock_script, test_mode_url } from './helpers';

const paso = (page: Page, id: string) => expect(page.getByTestId('tour-bubble')).toHaveAttribute('data-step', id);

test.describe('Tutorial interactivo', () => {
  test('señala los elementos reales y avanza cuando la persona hace la acción', async ({ page }) => {
    await page.goto(test_mode_url);
    await en_menu_opciones(page, 'tour-open-button');
    await expect(page.getByTestId('tour-bubble')).toHaveAttribute('role', 'dialog');
    await paso(page, 'pais');
    await expect(page.getByTestId('tour-next')).toBeDisabled();
    // El halo rodea el elemento real que hay que tocar.
    const halo = await page.getByTestId('tour-spotlight').boundingBox();
    const pais = await page.getByTestId('country-brazil').boundingBox();
    expect(Math.abs(halo!.x + halo!.width / 2 - (pais!.x + pais!.width / 2))).toBeLessThan(3);

    await page.getByTestId('country-brazil').click();
    await paso(page, 'desplegar');
    await page.getByTestId('deploy-fleet-button').click();
    await paso(page, 'portaaviones');
    // La práctica empieza con el tablero vacío aunque el modo de prueba use flota fija.
    await expect(page.getByTestId('placement-ship-carrier')).toHaveAttribute('data-placed', 'false');
    await page.getByTestId('placement-ship-carrier').click();
    await paso(page, 'girar');
    await page.getByTestId('rotate-button').click();
    await paso(page, 'colocar');
    await page.getByTestId('ally-cell-B3').click();
    await expect(page.getByTestId('ally-cell-B3')).toHaveAttribute('data-state', 'ship');
    await paso(page, 'voz-colocar');
    await expect(page.getByTestId('tour-text')).toContainText('Coloca el portaaviones en B3 horizontal');
    await page.getByTestId('tour-next').click();
    await paso(page, 'auto');
    await page.getByTestId('auto-deploy-button').click();
    await paso(page, 'iniciar');
    await page.getByTestId('start-battle-button').click();
    await paso(page, 'disparar');
    await page.getByTestId('enemy-cell-D4').click();
    await paso(page, 'voz-disparar');
    await expect(page.getByTestId('tour-text')).toContainText('Fuego en B4');
    await expect(page.getByTestId('voice-help-battle')).toHaveAttribute('open', '');
    await page.getByTestId('tour-next').click();
    await paso(page, 'fin');
    await expect(page.getByTestId('tour-next')).toHaveText('Terminar');
    await page.getByTestId('tour-next').click();
    await expect(page.getByTestId('tour-overlay')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('battleship.tour_visto'))).toBe('1');
    // La partida sigue siendo jugable tras cerrar el tutorial.
    await expect(page.getByTestId('screen-battle')).toBeVisible();
  });

  test('Anterior, Esc, flechas y foco atrapado', async ({ page }) => {
    await page.goto(test_mode_url);
    await en_menu_opciones(page, 'tour-open-button');
    await page.getByTestId('country-brazil').click();
    await paso(page, 'desplegar');
    await page.getByTestId('tour-prev').click();
    await paso(page, 'pais');
    // Tras volver, «Siguiente» queda disponible para avanzar sin repetir la acción.
    await expect(page.getByTestId('tour-next')).toBeEnabled();
    await page.keyboard.press('ArrowRight');
    await paso(page, 'desplegar');
    await page.keyboard.press('ArrowLeft');
    await paso(page, 'pais');

    // El foco no sale del globo y del elemento señalado.
    const dentro = async () =>
      page.evaluate(() => {
        const activo = document.activeElement;
        return !!activo && (!!activo.closest('[data-testid="tour-bubble"]') || !!activo.closest('[data-testid="country-brazil"]') || activo.getAttribute('data-testid') === 'country-brazil');
      });
    for (let i = 0; i < 7; i++) {
      await page.keyboard.press('Tab');
      expect(await dentro()).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('tour-overlay')).toHaveCount(0);
  });

  test('Saltar cierra el tutorial y no vuelve a abrirse solo; se reabre con «Cómo se juega»', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on&tour=on');
    await page.getByTestId('home-start-cpu').click();
    await expect(page.getByTestId('tour-overlay')).toBeVisible();
    await page.getByTestId('tour-skip').click();
    await expect(page.getByTestId('tour-overlay')).toHaveCount(0);
    await page.getByTestId('home-button').click();
    await page.getByTestId('home-start-cpu').click();
    await expect(page.getByTestId('tour-overlay')).toHaveCount(0);
    await en_menu_opciones(page, 'tour-open-button');
    await paso(page, 'pais');
  });

  test('la práctica no guarda en la memoria', async ({ page }) => {
    const guardados: string[] = [];
    await page.route('**/api/memoria**', (route) => {
      if (route.request().method() !== 'GET') guardados.push(route.request().method());
      return route.fulfill({ status: 404, body: '' });
    });
    await page.goto('/?test_mode=true&memoria=on');
    await en_menu_opciones(page, 'tour-open-button');
    await page.getByTestId('country-brazil').click();
    await page.getByTestId('deploy-fleet-button').click();
    await page.getByTestId('auto-deploy-button').click();
    await page.getByTestId('start-battle-button').click();
    await expect(page.getByTestId('screen-battle')).toBeVisible();
    await page.getByTestId('tour-skip').click();
    for (const [index, label] of all_enemy_ship_cells.entries()) {
      await fire_by_click(page, label, index !== all_enemy_ship_cells.length - 1);
    }
    await expect(page.getByTestId('victory-modal')).toBeVisible();
    await expect(page.getByTestId('victory-modal')).toContainText('Partida de práctica');
    expect(guardados).toEqual([]);
  });

  test('con la voz simulada la práctica sigue funcionando', async ({ page }) => {
    await page.addInitScript(speech_mock_script);
    await page.goto(test_mode_url);
    await en_menu_opciones(page, 'tour-open-button');
    await expect(page.getByTestId('tour-bubble')).toBeVisible();
  });

  test('en 390 px el globo cabe en la pantalla y no hay desborde', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(test_mode_url);
    await en_menu_opciones(page, 'tour-open-button');
    for (const id of ['pais', 'desplegar', 'portaaviones']) {
      await paso(page, id);
      const caja = await page.getByTestId('tour-bubble').boundingBox();
      expect(caja!.x).toBeGreaterThanOrEqual(0);
      expect(caja!.x + caja!.width).toBeLessThanOrEqual(391);
      expect(caja!.y).toBeGreaterThanOrEqual(0);
      expect(caja!.y + caja!.height).toBeLessThanOrEqual(845);
      if (id === 'pais') await page.getByTestId('country-brazil').click({ force: true });
      if (id === 'desplegar') await page.getByTestId('deploy-fleet-button').click();
    }
    const { ancho } = await page.evaluate(() => ({ ancho: document.documentElement.scrollWidth }));
    expect(ancho).toBeLessThanOrEqual(391);
  });

  test('la portada trae el vídeo de la partida, sin autoplay y sin desborde en 390 px', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?test_mode=true&inicio=on');
    const video = page.getByTestId('home-demo-video');
    await expect(video).toHaveAttribute('poster', /poster\.jpg/);
    await expect(video).toHaveAttribute('controls', '');
    await expect(video).not.toHaveAttribute('autoplay', /.*/);
    await expect(video).not.toHaveAttribute('muted', /.*/);
    await expect(video.locator('source[type="video/mp4"]')).toHaveCount(1);
    await expect(video.locator('source[type="video/webm"]')).toHaveCount(1);
    await expect(page.getByTestId('home-demo-voz')).toHaveCount(0); // una sola voz, mezclada en el video
    await expect(video.locator('track[kind="captions"]')).toHaveAttribute('srclang', 'es');
    const ancho = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(ancho).toBeLessThanOrEqual(391);
    await en_menu_opciones(page, 'home-start-tour');
    await expect(page.getByTestId('tour-bubble')).toBeVisible();
  });
});
