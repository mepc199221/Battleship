import { expect, test } from '@playwright/test';
import { say, speech_mock_script, start_battle_by_clicks, wait_for_player_turn } from './helpers';

test.describe('Potenciadores (ráfagas), fuego y fondo de agua', () => {
  test('el tablero tiene fondo de agua azul', async ({ page }) => {
    await start_battle_by_clicks(page);
    for (const board of ['enemy-board', 'ally-board']) {
      const sea = page.getByTestId(board).locator('.sea');
      await expect(sea).toBeVisible();
      const background = await sea.evaluate((el) => getComputedStyle(el).backgroundImage);
      expect(background).toContain('linear-gradient');
      const color = await sea.evaluate((el) => getComputedStyle(el).backgroundColor); // rgb(7, 89, 133)
      const [r, g, b] = color.match(/\d+/g)!.map(Number);
      expect(b).toBeGreaterThan(r + 60);
      expect(b).toBeGreaterThan(g);
    }
  });

  test('el panel de arsenal empieza vacío y explica cómo ganar ráfagas', async ({ page }) => {
    await start_battle_by_clicks(page);
    await expect(page.getByTestId('arsenal-panel')).toBeVisible();
    await expect(page.getByTestId('salvo-count')).toHaveText('0');
    await expect(page.getByTestId('salvo-button')).toBeDisabled();
    await expect(page.getByTestId('arsenal-panel')).toContainText('Hunda un buque');
    await expect(page.getByTestId('arsenal-panel')).toContainText('3 aciertos seguidos');
  });

  test('hundir un buque da una ráfaga que permite 3 disparos seguidos', async ({ page }) => {
    await start_battle_by_clicks(page);

    await page.getByTestId('enemy-cell-A9').click();
    await wait_for_player_turn(page);
    await expect(page.getByTestId('streak')).toHaveAttribute('data-streak', '1');
    await page.getByTestId('enemy-cell-B9').click(); // hunde el destructor
    await expect(page.getByTestId('salvo-count')).toHaveText('1');
    await expect(page.getByTestId('battle-log')).toContainText('+1 ráfaga');
    await wait_for_player_turn(page);

    await page.getByTestId('salvo-button').click();
    await expect(page.getByTestId('salvo-count')).toHaveText('0');
    await expect(page.getByTestId('shots-left')).toContainText('Quedan 3 disparos');

    await page.getByTestId('enemy-cell-J10').click();
    await expect(page.getByTestId('turn-indicator')).toHaveAttribute('data-turn', 'player');
    await expect(page.getByTestId('shots-left')).toContainText('Quedan 2 disparos');
    await page.getByTestId('enemy-cell-J9').click();
    await expect(page.getByTestId('shots-left')).toContainText('Quedan 1 disparo');
    await expect(page.getByTestId('turn-indicator')).toHaveAttribute('data-turn', 'player');
    await page.getByTestId('enemy-cell-J8').click();

    await expect(page.getByTestId('shots-left')).toHaveCount(0);
    await wait_for_player_turn(page); // el enemigo respondió una sola vez
    for (const label of ['J10', 'J9', 'J8']) await expect(page.getByTestId(`enemy-cell-${label}`)).toHaveAttribute('data-state', 'water');
    const enemy_shots = await page.getByTestId('battle-log').locator('[data-kind="enemy"]').count();
    expect(enemy_shots).toBe(3); // 2 turnos antes + 1 tras la ráfaga
  });

  test('tres aciertos seguidos dan una ráfaga', async ({ page }) => {
    await start_battle_by_clicks(page);
    for (const label of ['A1', 'B1', 'C1']) {
      await page.getByTestId(`enemy-cell-${label}`).click();
      await wait_for_player_turn(page);
    }
    await expect(page.getByTestId('salvo-count')).toHaveText('1');
    await expect(page.getByTestId('streak')).toHaveAttribute('data-streak', '0');
  });

  test('la ráfaga se activa también por voz ("ráfaga")', async ({ page }) => {
    await page.addInitScript(speech_mock_script);
    await start_battle_by_clicks(page);
    for (const label of ['A9', 'B9']) {
      await page.getByTestId(`enemy-cell-${label}`).click();
      await wait_for_player_turn(page);
    }
    await page.getByTestId('mic-button').click();
    await say(page, 'activar ráfaga');
    await expect(page.getByTestId('shots-left')).toContainText('Quedan 3 disparos');
  });

  test('un buque hundido arde: el enemigo muestra el barco en llamas y la casilla en fuego', async ({ page }) => {
    await start_battle_by_clicks(page);
    await expect(page.getByTestId('enemy-fleet-3d')).toHaveAttribute('data-ships', '0');
    for (const label of ['A9', 'B9']) {
      await page.getByTestId(`enemy-cell-${label}`).click();
      await wait_for_player_turn(page);
    }
    await expect(page.getByTestId('enemy-cell-A9')).toHaveAttribute('data-state', 'sunk');
    await expect(page.getByTestId('enemy-cell-A9')).toContainText('🔥');
    await expect(page.getByTestId('enemy-fleet-3d')).toHaveAttribute('data-ships', '1'); // el hundido aparece en 3D, ardiendo
    await expect(page.getByTestId('enemy-fleet-3d')).toHaveAttribute('data-fires', '2'); // una llama por casilla
  });

  test('al ganar se muestra la recompensa de ráfagas y se guarda para la siguiente partida', async ({ page }) => {
    await start_battle_by_clicks(page, 'country-brazil', '/?test_mode=true&arsenal=on');
    const cells = ['A1', 'B1', 'C1', 'D1', 'E1', 'A3', 'B3', 'C3', 'D3', 'A5', 'B5', 'C5', 'A7', 'B7', 'C7', 'A9', 'B9'];
    for (const [i, c] of cells.entries()) {
      await page.getByTestId(`enemy-cell-${c}`).click();
      if (i !== cells.length - 1) await wait_for_player_turn(page);
    }
    await expect(page.getByTestId('victory-modal')).toBeVisible();
    await expect(page.getByTestId('endgame-reward')).toContainText('Recompensa');
    await page.getByTestId('rematch-button').click();
    await page.getByTestId('start-battle-button').click();
    await expect(page.getByTestId('salvo-count')).not.toHaveText('0'); // arrancó con ráfagas ganadas
  });
});
