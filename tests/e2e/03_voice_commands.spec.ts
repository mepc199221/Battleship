import { expect, test } from '@playwright/test';
import { no_speech_support_script, say, speech_mock_script, spoken_messages, start_battle_by_clicks, test_mode_url, wait_for_player_turn } from './helpers';

test.describe('Control por voz (Web Speech API simulada)', () => {
  test.describe('con micrófono simulado', () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript(speech_mock_script);
    });

    test('procesa "Fuego en A1" y "Lanzar misil a B cinco" durante la batalla', async ({ page }) => {
      await start_battle_by_clicks(page);

      await page.getByTestId('mic-button').click();
      await expect(page.getByTestId('mic-button')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('voice-status')).toHaveAttribute('data-listening', 'true');
      await expect(page.getByTestId('control-mode')).toHaveCount(0); // la etiqueta «Control» ya no existe
      await expect(page.getByTestId('mic-button')).toHaveAttribute('aria-pressed', 'true');

      await say(page, 'Fuego en A1');
      await expect(page.getByTestId('enemy-cell-A1')).toHaveAttribute('data-state', 'hit');
      await expect(page.getByTestId('voice-transcript')).toContainText('Fuego en A1');
      const voice_entries = page.getByTestId('battle-log').locator('[data-kind="voice"]');
      await expect(voice_entries.first()).toContainText('Fuego en A1');
      await expect.poll(() => spoken_messages(page)).toContain('Impacto confirmado en A1');
      await wait_for_player_turn(page);

      await say(page, 'Lanzar misil a B cinco');
      await expect(page.getByTestId('enemy-cell-B5')).toHaveAttribute('data-state', 'hit');
      await expect(voice_entries.nth(1)).toContainText('B5');
      await expect.poll(() => spoken_messages(page)).toContain('Impacto confirmado en B5');
      await wait_for_player_turn(page);

      await say(page, 'Disparar en J diez');
      await expect(page.getByTestId('enemy-cell-J10')).toHaveAttribute('data-state', 'water');
      await expect.poll(() => spoken_messages(page)).toContain('Negativo, agua en J10');
    });

    test('un disparo repetido y una orden ininteligible no gastan turno', async ({ page }) => {
      await start_battle_by_clicks(page);
      await page.getByTestId('mic-button').click();

      await say(page, 'Fuego en A1');
      await wait_for_player_turn(page);

      await say(page, 'Atacar Alfa 1'); // alfabeto fonético → A1, ya disparado
      await expect(page.getByTestId('battle-log')).toContainText('Ya disparamos en A1');
      await expect(page.getByTestId('turn-indicator')).toHaveAttribute('data-turn', 'player');

      await say(page, 'buenos días mi general');
      await expect(page.getByTestId('battle-log')).toContainText('Orden no reconocida');
      await expect.poll(() => spoken_messages(page)).toContain('Orden no entendida. Repita, por favor.');
    });

    test('flujo completo por voz: elegir país, desplegar, iniciar y disparar', async ({ page }) => {
      await page.goto(test_mode_url);
      await page.getByTestId('mic-button').click();

      await say(page, 'Atacar Japón');
      await expect(page.getByTestId('target-country-name')).toHaveText('Japón');
      await expect(page.getByTestId('country-japan')).toHaveAttribute('data-selected', 'true');

      await say(page, 'Seleccionar Brasil');
      await expect(page.getByTestId('target-country-name')).toHaveText('Brasil');

      await say(page, 'Desplegar flota');
      await expect(page.getByTestId('placement-panel')).toBeVisible();

      await say(page, 'Iniciar batalla');
      await expect(page.getByTestId('screen-battle')).toBeVisible();

      await say(page, 'Atacar Alfa 3');
      await expect(page.getByTestId('enemy-cell-A3')).toHaveAttribute('data-state', 'hit');
    });

    test('se puede alternar entre voz y clic en cualquier momento', async ({ page }) => {
      await start_battle_by_clicks(page);
      await page.getByTestId('mic-button').click();
      await say(page, 'Fuego en C1');
      await wait_for_player_turn(page);

      await page.getByTestId('mic-button').click(); // apagar micrófono
      await expect(page.getByTestId('voice-status')).toHaveAttribute('data-listening', 'false');
      await expect(page.getByTestId('mic-button')).toHaveAttribute('aria-pressed', 'false');

      await page.getByTestId('enemy-cell-D1').click();
      await expect(page.getByTestId('enemy-cell-D1')).toHaveAttribute('data-state', 'hit');
      await expect(page.getByTestId('enemy-cell-C1')).toHaveAttribute('data-state', 'hit');
    });

    test('un error de permiso del micrófono se muestra y apaga la escucha', async ({ page }) => {
      await page.goto(test_mode_url);
      await page.getByTestId('mic-button').click();
      await page.evaluate(() => (window as unknown as { __speech_mock__: { emit_error: (e: string) => void } }).__speech_mock__.emit_error('not-allowed'));

      await expect(page.getByTestId('voice-error')).toContainText('Permiso de micrófono denegado');
      await expect(page.getByTestId('mic-button')).toHaveAttribute('aria-pressed', 'false');
    });
  });

  test('sin soporte de voz: aviso visible y las órdenes escritas siguen funcionando', async ({ page }) => {
    await page.addInitScript(no_speech_support_script);
    await start_battle_by_clicks(page);

    await expect(page.getByTestId('voice-unsupported')).toBeVisible();
    await expect(page.getByTestId('mic-button')).toBeDisabled();

    await page.getByTestId('command-input').fill('Fuego en A1');
    await page.getByTestId('command-submit').click();
    await expect(page.getByTestId('enemy-cell-A1')).toHaveAttribute('data-state', 'hit');
  });
});
