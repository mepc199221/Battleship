import { expect, test, type Page } from '@playwright/test';
import { all_enemy_ship_cells, fire_by_click, start_battle_by_clicks } from './helpers';

/** Cuenta los osciladores y fuentes de ruido que crea la app: prueba que el audio se genera sin necesitar altavoces. */
const audio_counter_script = `
(() => {
  window.__audio_nodes__ = { osc: 0, noise: 0 };
  const proto = window.AudioContext && window.AudioContext.prototype;
  if (!proto) return;
  const create_oscillator = proto.createOscillator;
  proto.createOscillator = function () { window.__audio_nodes__.osc++; return create_oscillator.apply(this, arguments); };
  const create_buffer_source = proto.createBufferSource;
  proto.createBufferSource = function () { window.__audio_nodes__.noise++; return create_buffer_source.apply(this, arguments); };
})();
`;

const audio_nodes = (page: Page) =>
  page.evaluate(() => {
    const nodes = (window as unknown as { __audio_nodes__: { osc: number; noise: number } }).__audio_nodes__;
    return nodes.osc + nodes.noise;
  });

test.describe('Banda sonora y efectos de disparo', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(audio_counter_script);
  });

  test('muestra 3 canciones y la música arranca y se pausa con el botón', async ({ page }) => {
    const errores: string[] = [];
    page.on('pageerror', (e) => errores.push(e.message));
    await start_battle_by_clicks(page);

    const player = page.getByTestId('music-player');
    await expect(page.locator('[data-testid^="music-track-"]')).toHaveCount(3);
    await expect(player).toHaveAttribute('data-playing', 'false'); // en modo de prueba no arranca sola

    const antes = await audio_nodes(page);
    await page.getByTestId('music-toggle').click();
    await expect(player).toHaveAttribute('data-playing', 'true');
    await expect.poll(() => audio_nodes(page)).toBeGreaterThan(antes + 5); // el secuenciador está generando notas
    await expect(page.getByTestId('music-now-playing')).toContainText('Trueno de Acero');

    await page.getByTestId('music-toggle').click();
    await expect(player).toHaveAttribute('data-playing', 'false');
    expect(errores).toEqual([]);
  });

  test('se puede cambiar de canción (elegir una o pasar a la siguiente)', async ({ page }) => {
    await start_battle_by_clicks(page);
    const player = page.getByTestId('music-player');
    await expect(player).toHaveAttribute('data-track', 'trueno');

    await page.getByTestId('music-track-marcha').click();
    await expect(player).toHaveAttribute('data-track', 'marcha');
    await expect(player).toHaveAttribute('data-playing', 'true'); // elegir una canción la activa
    await expect(page.getByTestId('music-now-playing')).toContainText('Marcha de Guerra');

    await page.getByTestId('music-next').click();
    await expect(player).toHaveAttribute('data-track', 'radar');
    await page.getByTestId('music-next').click();
    await expect(player).toHaveAttribute('data-track', 'trueno'); // vuelve al inicio

    await expect(page.getByTestId('music-track-trueno')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('music-track-radar')).toHaveAttribute('aria-pressed', 'false');
  });

  test('recuerda la canción y el volumen al recargar', async ({ page }) => {
    // Sin persistencia de partida: la prueba quiere volver al mapa tras recargar y empezar otra batalla.
    await start_battle_by_clicks(page, 'country-brazil', '/?test_mode=true&sin_persistencia=1');
    await page.getByTestId('music-track-radar').click();
    await page.getByTestId('music-volume').fill('0.8');
    await page.getByTestId('music-toggle').click(); // pausar

    await page.reload();
    await page.getByTestId('country-brazil').click();
    await page.getByTestId('deploy-fleet-button').click();
    await page.getByTestId('start-battle-button').click();

    await expect(page.getByTestId('music-player')).toHaveAttribute('data-track', 'radar');
    await expect(page.getByTestId('music-volume')).toHaveValue('0.8');
  });

  test('con "Sonido: OFF" la música se silencia aunque esté activada', async ({ page }) => {
    await start_battle_by_clicks(page);
    await page.getByTestId('music-toggle').click();
    await expect(page.getByTestId('music-player')).toHaveAttribute('data-playing', 'true');

    await page.getByTestId('sound-toggle').click();
    await expect(page.getByTestId('music-player')).toHaveAttribute('data-playing', 'false');
    await page.getByTestId('sound-toggle').click();
    await expect(page.getByTestId('music-player')).toHaveAttribute('data-playing', 'true');
  });

  test('la música se detiene al terminar la batalla', async ({ page }) => {
    await start_battle_by_clicks(page);
    await page.getByTestId('music-toggle').click();
    await expect(page.getByTestId('music-player')).toHaveAttribute('data-playing', 'true');

    const ultimo = all_enemy_ship_cells.length - 1;
    for (const [i, celda] of all_enemy_ship_cells.entries()) await fire_by_click(page, celda, i !== ultimo);

    await expect(page.getByTestId('victory-modal')).toBeVisible();
    await expect(page.getByTestId('music-player')).toHaveAttribute('data-playing', 'false');
  });

  test('cada disparo genera sonido (estampido, silbido e impacto)', async ({ page }) => {
    await start_battle_by_clicks(page);
    const antes = await audio_nodes(page);

    await page.getByTestId('enemy-cell-J10').click(); // agua: disparo + chapoteo
    await expect.poll(() => audio_nodes(page)).toBeGreaterThanOrEqual(antes + 4);

    const despues_agua = await audio_nodes(page);
    await page.getByTestId('turn-indicator').and(page.locator('[data-turn="player"]')).waitFor();
    await page.getByTestId('enemy-cell-A1').click(); // impacto: disparo + explosión
    await expect.poll(() => audio_nodes(page)).toBeGreaterThanOrEqual(despues_agua + 4);
  });

  test('efectos visuales: destello en impacto, y ninguno en agua', async ({ page }) => {
    await start_battle_by_clicks(page);

    await fire_by_click(page, 'J10');
    await expect(page.getByTestId('enemy-flash')).toHaveCount(0);
    await expect(page.getByTestId('enemy-cell-J10')).toHaveAttribute('data-last-shot', 'true');

    await fire_by_click(page, 'A1');
    await expect(page.getByTestId('enemy-flash')).toHaveCount(1);
    await expect(page.getByTestId('enemy-cell-A1')).toHaveAttribute('data-last-shot', 'true');
    await expect(page.getByTestId('enemy-cell-J10')).toHaveAttribute('data-last-shot', 'false');
  });
});
