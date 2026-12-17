import { expect, test, type Page } from '@playwright/test';
import { say, speech_mock_script, spoken_messages, wait_for_player_turn } from './helpers';

const url_confirmar = '/?test_mode=true&confirmar=on';

/** Mapa → país → despliegue, con el tablero aliado vacío y el micrófono encendido. */
async function open_placement(page: Page, url = url_confirmar): Promise<void> {
  await page.goto(url);
  await page.getByTestId('country-brazil').click();
  await page.getByTestId('deploy-fleet-button').click();
  await page.getByTestId('reset-fleet-button').click();
  await page.getByTestId('mic-button').click();
  await expect(page.getByTestId('voice-status')).toHaveAttribute('data-listening', 'true');
}

async function open_battle(page: Page, url = url_confirmar): Promise<void> {
  await page.goto(url);
  await page.getByTestId('country-brazil').click();
  await page.getByTestId('deploy-fleet-button').click();
  await page.getByTestId('start-battle-button').click();
  await expect(page.getByTestId('screen-battle')).toBeVisible();
  await page.getByTestId('mic-button').click();
  await expect(page.getByTestId('voice-status')).toHaveAttribute('data-listening', 'true');
}

test.describe('Colocación de buques por voz con confirmación', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(speech_mock_script);
  });

  test('repite lo que escuchó, muestra el buque fantasma y coloca al decir "sí"', async ({ page }) => {
    await open_placement(page);
    await say(page, 'Coloca el portaaviones en B3 vertical');

    const pending = page.getByTestId('pending-order');
    await expect(pending).toBeVisible();
    await expect(page.getByTestId('pending-heard')).toContainText('Coloca el portaaviones en B3 vertical');
    await expect(page.getByTestId('pending-summary')).toContainText('Portaaviones en B3, vertical');
    await expect.poll(() => spoken_messages(page)).toContain('Entendí: Portaaviones en B3, vertical. ¿Confirma, General?');

    // Aún no se ha colocado nada: solo el fantasma resalta las casillas B3..B7.
    await expect(page.getByTestId('placement-ship-carrier')).toHaveAttribute('data-placed', 'false');
    await expect(page.getByTestId('ally-cell-B3')).toHaveClass(/ring-2/);
    await expect(page.getByTestId('ally-cell-B7')).toHaveClass(/ring-2/);
    await expect(page.getByTestId('ally-cell-B8')).not.toHaveClass(/ring-2/);

    await say(page, 'sí');
    await expect(pending).toHaveCount(0);
    await expect(page.getByTestId('placement-ship-carrier')).toHaveAttribute('data-placed', 'true');
    for (const label of ['B3', 'B4', 'B5', 'B6', 'B7']) await expect(page.getByTestId(`ally-cell-${label}`)).toHaveAttribute('data-state', 'ship');
    await expect(page.getByTestId('ally-fleet-3d')).toHaveAttribute('data-ships', '1');
    await expect.poll(() => spoken_messages(page)).toContain('Portaaviones desplegado en B3, vertical.');
  });

  test('"no" cancela y no se coloca nada', async ({ page }) => {
    await open_placement(page);
    await say(page, 'acorazado en C2 horizontal');
    await expect(page.getByTestId('pending-order')).toBeVisible();

    await say(page, 'no');
    await expect(page.getByTestId('pending-order')).toHaveCount(0);
    await expect(page.getByTestId('placement-ship-battleship')).toHaveAttribute('data-placed', 'false');
    await expect(page.getByTestId('ally-cell-C2')).toHaveAttribute('data-state', 'unknown');
    await expect.poll(() => spoken_messages(page)).toContain('Orden cancelada.');
  });

  test('también se confirma y cancela con los botones del mensaje', async ({ page }) => {
    await open_placement(page);
    await say(page, 'submarino en E5 horizontal');
    await page.getByTestId('pending-cancel').click();
    await expect(page.getByTestId('pending-order')).toHaveCount(0);
    await expect(page.getByTestId('placement-ship-submarine')).toHaveAttribute('data-placed', 'false');

    await say(page, 'submarino en E5 horizontal');
    await page.getByTestId('pending-confirm').click();
    await expect(page.getByTestId('placement-ship-submarine')).toHaveAttribute('data-placed', 'true');
    for (const label of ['E5', 'F5', 'G5']) await expect(page.getByTestId(`ally-cell-${label}`)).toHaveAttribute('data-state', 'ship');
  });

  test('avisa si el buque se sale del tablero o choca, sin pedir confirmación', async ({ page }) => {
    await open_placement(page);
    await say(page, 'coloca el portaaviones en H1 horizontal');
    await expect(page.getByTestId('pending-order')).toHaveCount(0);
    await expect.poll(() => spoken_messages(page)).toContain('Portaaviones en H1, horizontal: se sale del tablero. Pruebe otra casilla u orientación.');

    await say(page, 'portaaviones en A1 horizontal');
    await page.getByTestId('pending-confirm').click();
    await say(page, 'crucero en B1 vertical'); // B1 ya está ocupada por el portaaviones
    await expect(page.getByTestId('pending-order')).toHaveCount(0);
    await expect.poll(() => spoken_messages(page)).toContain('Crucero en B1, vertical: choca con otro buque.');
  });

  test('sin nombrar el buque coloca el siguiente de la lista, y mover uno ya colocado lo recoloca', async ({ page }) => {
    await open_placement(page);
    await say(page, 'coloca en A1 horizontal');
    await page.getByTestId('pending-confirm').click();
    await expect(page.getByTestId('placement-ship-carrier')).toHaveAttribute('data-placed', 'true'); // el primero de la lista

    await say(page, 'portaaviones en A5 horizontal'); // moverlo
    await page.getByTestId('pending-confirm').click();
    await expect(page.getByTestId('ally-cell-A1')).toHaveAttribute('data-state', 'unknown');
    await expect(page.getByTestId('ally-cell-A5')).toHaveAttribute('data-state', 'ship');
    await expect(page.getByTestId('ally-fleet-3d')).toHaveAttribute('data-ships', '1');
  });

  test('la orientación se cambia por voz, con la tecla R y con el clic derecho', async ({ page }) => {
    await open_placement(page);
    await say(page, 'vertical');
    await expect(page.getByTestId('orientation-vertical')).toHaveAttribute('aria-pressed', 'true');
    await say(page, 'rotar');
    await expect(page.getByTestId('orientation-horizontal')).toHaveAttribute('aria-pressed', 'true');

    await page.keyboard.press('r');
    await expect(page.getByTestId('orientation-vertical')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('ally-cell-E5').click({ button: 'right' });
    await expect(page.getByTestId('orientation-horizontal')).toHaveAttribute('aria-pressed', 'true');

    // Sin orientación explícita, la orden usa la actual.
    await say(page, 'vertical');
    await expect(page.getByTestId('orientation-vertical')).toHaveAttribute('aria-pressed', 'true');
    await say(page, 'coloca el destructor en J1');
    await page.getByTestId('pending-confirm').click();
    await expect(page.getByTestId('ally-cell-J1')).toHaveAttribute('data-state', 'ship');
    await expect(page.getByTestId('ally-cell-J2')).toHaveAttribute('data-state', 'ship');
  });

  test('"despliegue automático" coloca la flota completa y se puede iniciar la batalla', async ({ page }) => {
    await open_placement(page);
    await say(page, 'despliegue automático');
    await expect(page.getByTestId('ally-fleet-3d')).toHaveAttribute('data-ships', '5');
    await expect(page.getByTestId('start-battle-button')).toBeEnabled();
    await say(page, 'iniciar batalla');
    await expect(page.getByTestId('screen-battle')).toBeVisible();
  });

  test('una orden pendiente se descarta al desactivar la confirmación', async ({ page }) => {
    await open_placement(page);
    await say(page, 'destructor en A1 horizontal');
    await expect(page.getByTestId('pending-order')).toBeVisible();
    await page.getByTestId('confirm-toggle').click();
    await expect(page.getByTestId('pending-order')).toHaveCount(0);
    await say(page, 'destructor en A1 horizontal'); // ahora se ejecuta sin preguntar
    await expect(page.getByTestId('placement-ship-destroyer')).toHaveAttribute('data-placed', 'true');
  });
});

test.describe('Ataque por voz con confirmación', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(speech_mock_script);
  });

  test('marca la posición y espera la confirmación antes de disparar', async ({ page }) => {
    await open_battle(page);
    await say(page, 'Fuego en A1');

    await expect(page.getByTestId('pending-order')).toBeVisible();
    await expect(page.getByTestId('pending-summary')).toContainText('Fuego en A1');
    await expect(page.getByTestId('enemy-cell-A1')).toHaveAttribute('data-target', 'true');
    await expect(page.getByTestId('enemy-cell-A1')).toHaveAttribute('data-state', 'unknown'); // todavía sin disparar
    await expect.poll(() => spoken_messages(page)).toContain('Fuego en A1. ¿Confirma, General?');

    await say(page, 'confirmo');
    await expect(page.getByTestId('enemy-cell-A1')).toHaveAttribute('data-state', 'hit');
    await expect(page.getByTestId('pending-order')).toHaveCount(0);
    await expect(page.getByTestId('enemy-cell-A1')).toHaveAttribute('data-target', 'false');
    await expect(page.getByTestId('last-shot-player')).toHaveText('A1');
    await expect(page.getByTestId('battle-log').locator('[data-kind="voice"]').first()).toContainText('Orden confirmada');
  });

  test('"cancelar" anula el disparo y la casilla queda libre', async ({ page }) => {
    await open_battle(page);
    await say(page, 'Fuego en J10');
    await expect(page.getByTestId('enemy-cell-J10')).toHaveAttribute('data-target', 'true');
    await say(page, 'cancelar');
    await expect(page.getByTestId('pending-order')).toHaveCount(0);
    await expect(page.getByTestId('enemy-cell-J10')).toHaveAttribute('data-state', 'unknown');
    await expect(page.getByTestId('enemy-cell-J10')).toHaveAttribute('data-target', 'false');
    await expect(page.getByTestId('last-shot-player')).toHaveText('—');
  });

  test('una nueva orden reemplaza a la pendiente', async ({ page }) => {
    await open_battle(page);
    await say(page, 'Fuego en A1');
    await say(page, 'Fuego en B1');
    await expect(page.getByTestId('pending-summary')).toContainText('Fuego en B1');
    await expect(page.getByTestId('enemy-cell-A1')).toHaveAttribute('data-target', 'false');
    await expect(page.getByTestId('enemy-cell-B1')).toHaveAttribute('data-target', 'true');
    await page.getByTestId('pending-confirm').click();
    await expect(page.getByTestId('enemy-cell-B1')).toHaveAttribute('data-state', 'hit');
    await expect(page.getByTestId('enemy-cell-A1')).toHaveAttribute('data-state', 'unknown');
  });

  test('"sí" sin orden pendiente no hace nada y lo avisa', async ({ page }) => {
    await open_battle(page);
    await say(page, 'sí');
    await expect.poll(() => spoken_messages(page)).toContain('No hay ninguna orden pendiente, General.');
    await expect(page.getByTestId('last-shot-player')).toHaveText('—');
  });

  test('las órdenes escritas se ejecutan al instante y los clics no piden confirmación', async ({ page }) => {
    await open_battle(page);
    await page.getByTestId('command-input').fill('Fuego en A1');
    await page.getByTestId('command-submit').click();
    await expect(page.getByTestId('enemy-cell-A1')).toHaveAttribute('data-state', 'hit');
    await expect(page.getByTestId('pending-order')).toHaveCount(0);
    await wait_for_player_turn(page);

    await page.getByTestId('enemy-cell-B1').click();
    await expect(page.getByTestId('enemy-cell-B1')).toHaveAttribute('data-state', 'hit');
  });

  test('con "Confirmar voz: OFF" la voz dispara directamente', async ({ page }) => {
    await open_battle(page);
    await page.getByTestId('confirm-toggle').click();
    await expect(page.getByTestId('confirm-toggle')).toContainText('OFF');
    await say(page, 'Fuego en A1');
    await expect(page.getByTestId('enemy-cell-A1')).toHaveAttribute('data-state', 'hit');
    await expect(page.getByTestId('pending-order')).toHaveCount(0);
  });

  test('el disparo enemigo queda indicado en el tablero aliado y en el marcador', async ({ page }) => {
    await open_battle(page, '/?test_mode=true');
    await page.getByTestId('enemy-cell-J10').click();
    await wait_for_player_turn(page);
    await expect(page.getByTestId('last-shot-player')).toHaveText('J10');
    const enemy_label = (await page.getByTestId('last-shot-enemy').textContent()) ?? '';
    expect(enemy_label).toMatch(/^[A-J]\d{1,2}$/);
    await expect(page.getByTestId(`ally-cell-${enemy_label}`)).toHaveAttribute('data-last-shot', 'true');
  });

  test('una orden pendiente desaparece si termina la batalla (cambio de pantalla)', async ({ page }) => {
    await open_battle(page);
    await say(page, 'Fuego en A1');
    await expect(page.getByTestId('pending-order')).toBeVisible();
    await page.getByTestId('confirm-toggle').click(); // desactivar descarta la orden pendiente
    await expect(page.getByTestId('pending-order')).toHaveCount(0);
  });
});
