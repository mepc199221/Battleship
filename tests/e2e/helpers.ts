import { expect, type Page } from '@playwright/test';

/** Despliegue fijo del enemigo en modo determinista (ver src/engine/fleet.ts → create_fixed_fleet). */
export const enemy_ships = {
  carrier: ['A1', 'B1', 'C1', 'D1', 'E1'],
  battleship: ['A3', 'B3', 'C3', 'D3'],
  cruiser: ['A5', 'B5', 'C5'],
  submarine: ['A7', 'B7', 'C7'],
  destroyer: ['A9', 'B9'],
};

export const all_enemy_ship_cells = Object.values(enemy_ships).flat();

/** Celdas que sabemos que son agua en el despliegue fijo. */
export const enemy_water_cells = ['J10', 'E5', 'F1', 'H8'];

export const test_mode_url = '/?test_mode=true';

/**
 * Mock de la Web Speech API. Se inyecta como texto para evitar helpers del transpilador.
 * `window.__speech_mock__.emit("Fuego en A1")` simula una frase final reconocida.
 */
export const speech_mock_script = `
(() => {
  const instances = [];
  function MockSpeechRecognition() {
    this.lang = '';
    this.continuous = false;
    this.interimResults = false;
    this.maxAlternatives = 1;
    this.onstart = null;
    this.onresult = null;
    this.onerror = null;
    this.onend = null;
    this.started = false;
    instances.push(this);
  }
  MockSpeechRecognition.prototype.start = function () {
    if (this.started) throw new Error('InvalidStateError: already started');
    this.started = true;
    if (this.onstart) this.onstart();
  };
  MockSpeechRecognition.prototype.stop = function () {
    if (!this.started) return;
    this.started = false;
    if (this.onend) this.onend();
  };
  MockSpeechRecognition.prototype.abort = MockSpeechRecognition.prototype.stop;

  window.SpeechRecognition = MockSpeechRecognition;
  window.webkitSpeechRecognition = MockSpeechRecognition;
  window.__speech_mock__ = {
    instances,
    is_active: () => instances.some((i) => i.started),
    lang: () => (instances.length ? instances[instances.length - 1].lang : null),
    emit: (transcript) => {
      const active = instances.filter((i) => i.started).pop();
      if (!active) throw new Error('El micrófono simulado no está activo');
      const result = [{ transcript, confidence: 0.95 }];
      result.isFinal = true;
      active.onresult && active.onresult({ resultIndex: 0, results: [result] });
    },
    emit_error: (error) => {
      const active = instances.filter((i) => i.started).pop();
      if (active && active.onerror) active.onerror({ error });
    },
  };
})();
`;

export const no_speech_support_script = `
delete window.SpeechRecognition;
delete window.webkitSpeechRecognition;
`;

export async function say(page: Page, transcript: string): Promise<void> {
  await page.evaluate((text) => (window as unknown as { __speech_mock__: { emit: (t: string) => void } }).__speech_mock__.emit(text), transcript);
}

export async function spoken_messages(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __battleship_spoken__?: string[] }).__battleship_spoken__ ?? []);
}

export async function wait_for_player_turn(page: Page): Promise<void> {
  await expect(page.getByTestId('turn-indicator')).toHaveAttribute('data-turn', 'player');
}

/** Mapa → país → desplegar → (flota fija) → iniciar batalla. */
export async function start_battle_by_clicks(page: Page, country_test_id = 'country-brazil', url = test_mode_url): Promise<void> {
  await page.goto(url);
  await page.getByTestId(country_test_id).click();
  await page.getByTestId('deploy-fleet-button').click();
  await page.getByTestId('start-battle-button').click();
  await expect(page.getByTestId('screen-battle')).toBeVisible();
}

/** Dispara por clic y espera a que termine el turno del enemigo (si la partida sigue). */
export async function fire_by_click(page: Page, label: string, wait_for_enemy = true): Promise<void> {
  await page.getByTestId(`enemy-cell-${label}`).click();
  if (wait_for_enemy) await wait_for_player_turn(page);
}

/** Abre el menú lateral «Opciones de juego» (ayuda, idioma, artefactos, aplicación). */
export async function abrir_menu_opciones(page: Page) {
  await page.getByTestId('menu-opciones-boton').click();
  await expect(page.getByTestId('menu-opciones')).toBeVisible();
}

/** Abre el menú, pulsa un elemento de él y lo deja cerrado si el elemento no lo cierra solo. */
export async function en_menu_opciones(page: Page, testid: string) {
  await abrir_menu_opciones(page);
  await page.getByTestId(testid).click();
}
