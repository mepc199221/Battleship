import { expect, test, type Page } from '@playwright/test';
import { test_mode_url } from './helpers';

const ready = (page: Page) => page.getByTestId('versus-ready').click();

/** Menú → Versus → N jugadores → despliegue de cada uno (flota fija de pruebas) → primer turno. */
async function start_versus(page: Page, names: string[]): Promise<void> {
  await page.goto(test_mode_url);
  await page.getByTestId('mode-versus').click();
  await page.getByTestId(`versus-count-${names.length}`).click();
  for (const [i, name] of names.entries()) if (name) await page.getByTestId(`versus-name-${i + 1}`).fill(name);
  await page.getByTestId('versus-continue').click();
  for (let i = 0; i < names.length; i++) {
    await expect(page.getByTestId('versus-pass')).toBeVisible();
    await ready(page);
    await expect(page.getByTestId('versus-placement')).toHaveAttribute('data-player', String(i + 1));
    await page.getByTestId('start-battle-button').click(); // "Confirmar flota"
  }
  await expect(page.getByTestId('versus-pass')).toBeVisible(); // aviso del primer turno
  await ready(page);
  await expect(page.getByTestId('versus-battle')).toBeVisible();
}

const water = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8'];
const fleet = ['J1', 'J2', 'J3', 'J4', 'J5', 'H1', 'H2', 'H3', 'H4', 'F1', 'F2', 'F3', 'F6', 'F7', 'F8', 'H6', 'H7'];

test.describe('Menú de modo y versus local', () => {
  test('el menú ofrece computadora (por defecto, con mapa) y versus', async ({ page }) => {
    await page.goto(test_mode_url);
    await expect(page.getByTestId('mode-menu')).toBeVisible();
    await expect(page.getByTestId('mode-cpu')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('screen-map')).toBeVisible();

    await page.getByTestId('mode-versus').click();
    await expect(page.getByTestId('versus-setup')).toBeVisible();
    await expect(page.getByTestId('screen-map')).toHaveCount(0);
    await expect(page.getByTestId('phase-indicator')).toContainText('Versus');

    await page.getByTestId('mode-cpu').click();
    await expect(page.getByTestId('screen-map')).toBeVisible();
    await expect(page.getByTestId('versus-setup')).toHaveCount(0);
  });

  test('se elige de 2 a 4 jugadores y aparece un nombre por jugador', async ({ page }) => {
    await page.goto(test_mode_url);
    await page.getByTestId('mode-versus').click();
    await expect(page.locator('[data-testid^="versus-name-"]')).toHaveCount(2);
    await page.getByTestId('versus-count-3').click();
    await expect(page.locator('[data-testid^="versus-name-"]')).toHaveCount(3);
    await page.getByTestId('versus-count-4').click();
    await expect(page.locator('[data-testid^="versus-name-"]')).toHaveCount(4);
    await expect(page.getByTestId('versus-count-5')).toHaveCount(0);
  });

  test('3 jugadores: pantalla de relevo, un solo tablero rival a la vez y turnos rotativos', async ({ page }) => {
    await start_versus(page, ['Ana', 'Beto', '']);
    await expect(page.getByTestId('versus-turn')).toContainText('Turno de Ana');

    // Dos rivales posibles, pero solo un radar enemigo en pantalla.
    await expect(page.getByTestId('versus-target-2')).toContainText('Beto');
    await expect(page.getByTestId('versus-target-3')).toContainText('Jugador 3');
    await expect(page.getByTestId('versus-target-1')).toHaveCount(0); // no puede dispararse a sí misma
    await expect(page.getByTestId('enemy-board')).toHaveCount(1);
    await expect(page.getByTestId('enemy-board')).toContainText('Beto'); // por defecto, el primer rival

    await page.getByTestId('versus-target-3').click();
    await expect(page.getByTestId('enemy-board')).toContainText('Jugador 3');
    await page.getByTestId('enemy-cell-J1').click();
    await expect(page.getByTestId('versus-pass-name')).toHaveText('Beto');
    await expect(page.getByTestId('versus-pass-detail')).toContainText('Ana disparó a Jugador 3 en J1: ¡impacto!');
    await expect(page.getByTestId('enemy-board')).toHaveCount(0); // nada de tableros hasta que el relevo confirme

    await ready(page);
    await expect(page.getByTestId('versus-turn')).toContainText('Turno de Beto');
    await expect(page.getByTestId('versus-target-1')).toContainText('Ana');
    // El tablero de Beto no recibió el disparo de Ana a Jugador 3.
    await page.getByTestId('versus-target-3').click();
    await expect(page.getByTestId('enemy-cell-J1')).toHaveAttribute('data-state', 'hit'); // ya impactado por Ana
    await page.getByTestId('versus-target-1').click();
    await expect(page.getByTestId('enemy-cell-J1')).toHaveAttribute('data-state', 'unknown'); // Ana está intacta
    await page.getByTestId('enemy-cell-A1').click();
    await ready(page);
    await expect(page.getByTestId('versus-turn')).toContainText('Turno de Jugador 3');
  });

  test('una casilla ya disparada en ese tablero no gasta el turno', async ({ page }) => {
    await start_versus(page, ['Ana', 'Beto']);
    await page.getByTestId('enemy-cell-D5').click();
    await ready(page);
    await page.getByTestId('enemy-cell-A1').click(); // Beto dispara a Ana
    await ready(page);
    await expect(page.getByTestId('versus-turn')).toContainText('Turno de Ana');
    await expect(page.getByTestId('enemy-cell-D5')).toBeDisabled(); // ya usada: no se puede repetir
  });

  test('2 jugadores: al hundir toda la flota rival se declara al ganador', async ({ page }) => {
    await start_versus(page, ['Ana', 'Beto']);
    let w = 0;
    for (const [i, cell] of fleet.entries()) {
      await page.getByTestId(`enemy-cell-${cell}`).click();
      if (i === fleet.length - 1) break;
      await ready(page); // pasa a Beto
      await page.getByTestId(`enemy-cell-${water[w++]}`).click();
      await ready(page); // vuelve a Ana
    }
    await expect(page.getByTestId('versus-winner')).toBeVisible();
    await expect(page.getByTestId('versus-winner-name')).toContainText('Ana');
    await page.getByTestId('versus-new').click();
    await expect(page.getByTestId('versus-setup')).toBeVisible();
  });

  test('desde el menú se puede salir del versus y volver al mapa', async ({ page }) => {
    await page.goto(test_mode_url);
    await page.getByTestId('mode-versus').click();
    await page.getByTestId('versus-continue').click();
    await ready(page);
    await expect(page.getByTestId('versus-placement')).toBeVisible();
    await page.getByTestId('back-to-map-from-placement').click(); // "Volver"
    await expect(page.getByTestId('versus-setup')).toBeVisible();
  });
});
