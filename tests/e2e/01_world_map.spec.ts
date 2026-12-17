import { expect, test } from '@playwright/test';
import { test_mode_url } from './helpers';

test.describe('Fase 1 · Mapa mundial', () => {
  test('selecciona un país, muestra el resumen táctico y despliega la flota', async ({ page }) => {
    await page.goto(test_mode_url);

    await expect(page.getByTestId('world-map')).toBeVisible();
    await expect(page.getByTestId('target-empty')).toBeVisible();
    await expect(page.getByTestId('phase-indicator')).toHaveAttribute('data-screen', 'map');

    const brasil = page.getByTestId('country-brazil');
    await brasil.hover();
    await expect(page.getByTestId('map-tooltip')).toContainText('Brasil');
    await expect(page.getByTestId('map-tooltip')).toContainText('Flota nivel');

    await brasil.click();
    await expect(brasil).toHaveAttribute('data-selected', 'true');
    await expect(page.getByTestId('target-panel')).toBeVisible();
    await expect(page.getByTestId('target-country-name')).toHaveText('Brasil');
    await expect(page.getByTestId('target-level')).toContainText('Veterano');

    await page.getByTestId('deploy-fleet-button').click();
    await expect(page.getByTestId('placement-panel')).toBeVisible();
    await expect(page.getByTestId('start-battle-button')).toBeEnabled(); // flota fija en modo determinista

    await page.getByTestId('start-battle-button').click();
    await expect(page.getByTestId('screen-battle')).toBeVisible();
    await expect(page.getByTestId('enemy-board')).toBeVisible();
    await expect(page.getByTestId('ally-board')).toBeVisible();
    await expect(page.getByTestId('battle-log')).toContainText('Brasil');
    await expect(page.getByTestId('enemy-ships-remaining')).toHaveText('5');
  });

  test('cambiar de país actualiza el panel y Cancelar limpia el objetivo', async ({ page }) => {
    await page.goto(test_mode_url);

    await page.getByTestId('country-brazil').click();
    await expect(page.getByTestId('target-country-name')).toHaveText('Brasil');

    await page.getByTestId('country-china').click(); // forma compacta: el centro de su bounding box cae dentro del país
    await expect(page.getByTestId('target-country-name')).toHaveText('China');
    await expect(page.getByTestId('target-level')).toContainText('Élite');
    await expect(page.getByTestId('country-brazil')).toHaveAttribute('data-selected', 'false');

    await page.getByTestId('clear-target-button').click();
    await expect(page.getByTestId('target-empty')).toBeVisible();
  });

  test('despliegue manual: colocar los 5 buques habilita "Iniciar batalla"', async ({ page }) => {
    await page.goto('/'); // sin modo de prueba: el tablero comienza vacío
    await page.getByTestId('home-start-cpu').click(); // la portada aparece fuera del modo de prueba
    await page.getByTestId('country-brazil').click();
    await page.getByTestId('deploy-fleet-button').click();
    await expect(page.getByTestId('start-battle-button')).toBeDisabled();

    // Cada buque en su propia fila, desde la columna A (horizontal).
    for (const [index] of ['carrier', 'battleship', 'cruiser', 'submarine', 'destroyer'].entries()) {
      await page.getByTestId(`ally-cell-A${index + 1}`).click();
    }
    await expect(page.getByTestId('start-battle-button')).toBeEnabled();
    await expect(page.getByTestId('ally-cell-E1')).toHaveAttribute('data-state', 'ship');

    await page.getByTestId('reset-fleet-button').click();
    await expect(page.getByTestId('start-battle-button')).toBeDisabled();

    await page.getByTestId('auto-deploy-button').click();
    await expect(page.getByTestId('start-battle-button')).toBeEnabled();
  });
});
