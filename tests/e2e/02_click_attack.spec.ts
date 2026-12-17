import { expect, test } from '@playwright/test';
import { fire_by_click, start_battle_by_clicks } from './helpers';

test.describe('Fase 2 · Ataque por clic en el tablero', () => {
  test.beforeEach(async ({ page }) => {
    await start_battle_by_clicks(page);
  });

  test('un clic en una celda con barco marca impacto y registra el log', async ({ page }) => {
    const cell = page.getByTestId('enemy-cell-A1');
    await expect(cell).toHaveAttribute('data-state', 'unknown');

    await fire_by_click(page, 'A1');

    await expect(cell).toHaveAttribute('data-state', 'hit');
    await expect(cell).toBeDisabled();
    await expect(page.getByTestId('battle-log')).toContainText('A1');
    await expect(page.getByTestId('battle-log')).toContainText('IMPACTO');
    await expect(page.getByTestId('enemy-ships-remaining')).toHaveText('5'); // aún no se hunde nada
  });

  test('un clic en agua marca la celda como agua', async ({ page }) => {
    await fire_by_click(page, 'J10');

    await expect(page.getByTestId('enemy-cell-J10')).toHaveAttribute('data-state', 'water');
    await expect(page.getByTestId('battle-log').getByTestId('log-entry').filter({ hasText: 'J10: agua' })).toHaveCount(1);
  });

  test('hundir el destructor actualiza el contador de flota y el estado a "sunk"', async ({ page }) => {
    await fire_by_click(page, 'A9');
    await expect(page.getByTestId('enemy-cell-A9')).toHaveAttribute('data-state', 'hit');
    await expect(page.getByTestId('enemy-ships-remaining')).toHaveText('5');

    await fire_by_click(page, 'B9');
    await expect(page.getByTestId('enemy-cell-A9')).toHaveAttribute('data-state', 'sunk');
    await expect(page.getByTestId('enemy-cell-B9')).toHaveAttribute('data-state', 'sunk');
    await expect(page.getByTestId('enemy-ships-remaining')).toHaveText('4');
    await expect(page.getByTestId('battle-log')).toContainText('Destructor enemigo HUNDIDO');
  });

  test('el enemigo responde tras cada disparo y su ataque aparece en la flota aliada', async ({ page }) => {
    await fire_by_click(page, 'J10');
    await fire_by_click(page, 'H8');

    const enemy_shots = page.locator('[data-testid^="ally-cell-"]:is([data-state="water"],[data-state="hit"],[data-state="sunk"])');
    await expect(enemy_shots).toHaveCount(2);
    await expect(page.getByTestId('battle-log').locator('[data-kind="enemy"]')).toHaveCount(2);
  });
});
