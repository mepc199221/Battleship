import { expect, test } from '@playwright/test';
import { all_enemy_ship_cells, fire_by_click, start_battle_by_clicks } from './helpers';

test.describe('Flujo de victoria', () => {
  test('hundir toda la flota enemiga muestra la victoria y permite volver al mapa', async ({ page }) => {
    await start_battle_by_clicks(page);

    expect(all_enemy_ship_cells).toHaveLength(17);
    const last = all_enemy_ship_cells.length - 1;
    for (const [index, label] of all_enemy_ship_cells.entries()) {
      await fire_by_click(page, label, index !== last);
    }

    await expect(page.getByTestId('enemy-ships-remaining')).toHaveText('0');
    const modal = page.getByTestId('victory-modal');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('Victoria');
    await expect(page.getByTestId('endgame-shots')).toHaveText('17');
    await expect(page.getByTestId('battle-log')).toContainText('Victoria');

    await page.getByTestId('back-to-map-button').click();
    await expect(modal).toBeHidden();
    await expect(page.getByTestId('world-map')).toBeVisible();
    await expect(page.getByTestId('target-empty')).toBeVisible();
    await expect(page.getByTestId('phase-indicator')).toHaveAttribute('data-screen', 'map');
  });

  test('la revancha lleva al despliegue de flota contra el mismo enemigo', async ({ page }) => {
    await start_battle_by_clicks(page);
    for (const [index, label] of all_enemy_ship_cells.entries()) {
      await fire_by_click(page, label, index !== all_enemy_ship_cells.length - 1);
    }
    await page.getByTestId('rematch-button').click();
    await expect(page.getByTestId('placement-panel')).toBeVisible();
    await page.getByTestId('start-battle-button').click();
    await expect(page.getByTestId('enemy-ships-remaining')).toHaveText('5');
    await expect(page.getByTestId('enemy-cell-A1')).toHaveAttribute('data-state', 'unknown');
  });
});
