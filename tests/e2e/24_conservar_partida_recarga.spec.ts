import { expect, test, type Page } from '@playwright/test';
import { all_enemy_ship_cells, fire_by_click, start_battle_by_clicks, test_mode_url } from './helpers';

/**
 * Anti-recarga: la partida en curso sobrevive a una recarga accidental (localStorage `battleship.partida_en_curso`)
 * y el navegador pregunta antes de recargar mientras hay partida (beforeunload).
 * `?sin_persistencia=1` desactiva guardar y restaurar.
 */
const clave = 'battleship.partida_en_curso';

const guardada = (page: Page) => page.evaluate((k) => localStorage.getItem(k), clave);

/** ¿Hay guarda `beforeunload`? Se lanza el evento y se mira si alguien lo canceló. */
const guarda_activa = (page: Page) =>
  page.evaluate(() => {
    const e = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  });

/** Estado visible del tablero enemigo y aliado: celda -> data-state (solo las ya disparadas). */
const estado_tableros = (page: Page) =>
  page.evaluate(() => {
    const salida: Record<string, string> = {};
    document.querySelectorAll('[data-testid^="enemy-cell-"],[data-testid^="ally-cell-"]').forEach((el) => {
      const s = el.getAttribute('data-state') ?? '';
      if (s === 'water' || s === 'hit' || s === 'sunk') salida[el.getAttribute('data-testid') as string] = s;
    });
    return salida;
  });

test.describe('Conservar la partida al recargar · computadora', () => {
  test('recargar en plena batalla vuelve al mismo tablero, turno, registro y disparos (sin pasar por la portada)', async ({ page }) => {
    await start_battle_by_clicks(page, 'country-brazil', test_mode_url);
    await fire_by_click(page, 'A1');
    await fire_by_click(page, 'J10');
    const antes = await estado_tableros(page);
    const registro = await page.getByTestId('battle-log').innerText();
    const ultimos = await page.getByTestId('last-shots').innerText();
    expect(Object.keys(antes).length).toBeGreaterThanOrEqual(4); // 2 disparos propios + 2 enemigos

    await page.reload();

    await expect(page.getByTestId('screen-battle')).toBeVisible();
    await expect(page.getByTestId('turn-indicator')).toHaveAttribute('data-turn', 'player');
    expect(await estado_tableros(page)).toEqual(antes);
    expect(await page.getByTestId('battle-log').innerText()).toBe(registro);
    expect(await page.getByTestId('last-shots').innerText()).toBe(ultimos);
    // Y se puede seguir jugando: el modo determinista mantiene la misma flota enemiga.
    await fire_by_click(page, 'B1');
    await expect(page.getByTestId('enemy-cell-B1')).toHaveAttribute('data-state', 'hit');
  });

  test('con la portada activa, una partida guardada se restaura SIN mostrar la portada', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    await page.getByTestId('home-start-cpu').click();
    await page.getByTestId('country-brazil').click();
    await page.getByTestId('deploy-fleet-button').click();
    await page.getByTestId('start-battle-button').click();
    await fire_by_click(page, 'A1');
    await page.reload();
    await expect(page.getByTestId('screen-battle')).toBeVisible();
    await expect(page.getByTestId('home-page')).toHaveCount(0);
    await expect(page.getByTestId('enemy-cell-A1')).toHaveAttribute('data-state', 'hit');
  });

  test('si se recarga mientras el enemigo iba a disparar, su turno se reanuda', async ({ page }) => {
    await start_battle_by_clicks(page);
    await fire_by_click(page, 'A1');
    const aliado = () => page.locator('[data-testid^="ally-cell-"]:is([data-state="water"],[data-state="hit"],[data-state="sunk"])').count();
    expect(await aliado()).toBe(1);
    // Se simula una recarga justo tras el disparo del jugador: lo guardado dice «turno del enemigo» y aún no ha disparado.
    await page.evaluate((k) => {
      const s = JSON.parse(localStorage.getItem(k) as string);
      s.partida.juego.turn = 'enemy';
      localStorage.setItem(k, JSON.stringify(s));
    }, clave);
    await page.reload();
    await expect(page.getByTestId('turn-indicator')).toHaveAttribute('data-turn', 'player');
    await expect.poll(aliado).toBe(2);
  });

  test('recargar en el despliegue y en el mapa con país elegido también conserva la pantalla', async ({ page }) => {
    await page.goto(test_mode_url);
    await page.getByTestId('country-brazil').click();
    await page.reload();
    await expect(page.getByTestId('screen-map')).toBeVisible();
    await expect(page.getByTestId('target-panel')).toContainText('Brasil');

    await page.getByTestId('deploy-fleet-button').click();
    await expect(page.getByTestId('screen-placement')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('screen-placement')).toBeVisible();
    await expect(page.getByTestId('start-battle-button')).toBeEnabled(); // la flota desplegada sigue ahí
  });

  test('salir a propósito (Inicio) y recargar deja la portada limpia', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    await page.getByTestId('home-start-cpu').click();
    await page.getByTestId('country-brazil').click();
    await page.getByTestId('deploy-fleet-button').click();
    await page.getByTestId('start-battle-button').click();
    await fire_by_click(page, 'A1');
    expect(await guardada(page)).not.toBeNull();
    await page.getByTestId('home-button').click();
    await expect(page.getByTestId('home-page')).toBeVisible();
    expect(await guardada(page)).toBeNull();
    await page.reload();
    await expect(page.getByTestId('home-page')).toBeVisible();
    await expect(page.getByTestId('home-continue')).toHaveCount(0);
  });

  test('al terminar la partida se borra lo guardado y se quita la guarda beforeunload', async ({ page }) => {
    await start_battle_by_clicks(page);
    expect(await guarda_activa(page)).toBe(true);
    expect(await guardada(page)).not.toBeNull();
    for (const celda of all_enemy_ship_cells) {
      if ((await page.getByTestId('turn-indicator').getAttribute('data-phase')) !== 'battle') break;
      await fire_by_click(page, celda, false);
      await expect.poll(async () => (await page.getByTestId('turn-indicator').getAttribute('data-turn') === 'player') || (await page.getByTestId('turn-indicator').getAttribute('data-phase')) !== 'battle').toBe(true);
    }
    await expect(page.getByTestId('victory-modal')).toBeVisible();
    expect(await guarda_activa(page)).toBe(false);
    expect(await guardada(page)).toBeNull();
    await page.reload();
    await expect(page.getByTestId('screen-map')).toBeVisible();
    await expect(page.getByTestId('screen-battle')).toHaveCount(0);
  });

  test('la guarda beforeunload está en batalla y ausente en el mapa y en el despliegue', async ({ page }) => {
    await page.goto(test_mode_url);
    expect(await guarda_activa(page)).toBe(false);
    await page.getByTestId('country-brazil').click();
    await page.getByTestId('deploy-fleet-button').click();
    expect(await guarda_activa(page)).toBe(false);
    await page.getByTestId('start-battle-button').click();
    await expect(page.getByTestId('screen-battle')).toBeVisible();
    expect(await guarda_activa(page)).toBe(true);
  });

  test('?sin_persistencia=1 desactiva guardar y restaurar', async ({ page }) => {
    await start_battle_by_clicks(page, 'country-brazil', '/?test_mode=true&sin_persistencia=1');
    await fire_by_click(page, 'A1');
    expect(await guardada(page)).toBeNull();
    await page.reload();
    await expect(page.getByTestId('screen-map')).toBeVisible();
  });

  const invalidos: Array<[string, string]> = [
    ['JSON corrupto', '{no es json'],
    ['otra versión', JSON.stringify({ version: 99, guardada_en: Date.now(), partida: {} })],
    ['caducado (13 h)', JSON.stringify({ version: 1, guardada_en: Date.now() - 13 * 3600_000, partida: { modo: 'cpu', pais: 'Brazil', pantalla: 'map' } })],
  ];
  for (const [nombre, valor] of invalidos) {
    test(`lo guardado inválido se ignora sin romper la app: ${nombre}`, async ({ page }) => {
      await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [clave, valor]);
      const errores: string[] = [];
      page.on('pageerror', (e) => errores.push(e.message));
      await page.goto(test_mode_url);
      await expect(page.getByTestId('screen-map')).toBeVisible();
      await expect(page.getByTestId('target-empty')).toBeVisible();
      expect(errores).toEqual([]);
    });
  }

  test('un país guardado que ya no existe se descarta', async ({ page }) => {
    await page.addInitScript((k) => localStorage.setItem(k, JSON.stringify({ version: 1, guardada_en: Date.now(), partida: { modo: 'cpu', pais: 'Atlantis', pantalla: 'map' } })), clave);
    await page.goto(test_mode_url);
    await expect(page.getByTestId('screen-map')).toBeVisible();
    await expect(page.getByTestId('target-empty')).toBeVisible();
  });
});

test.describe('Conservar la partida al recargar · versus', () => {
  test('recargar en una batalla versus vuelve a «Pase el dispositivo» con los mismos disparos y turno', async ({ page }) => {
    await page.goto(test_mode_url);
    await page.getByTestId('mode-versus').click();
    await page.getByTestId('versus-count-2').click();
    await page.getByTestId('versus-name-1').fill('Ana');
    await page.getByTestId('versus-name-2').fill('Beto');
    await page.getByTestId('versus-continue').click();
    for (let i = 0; i < 2; i++) {
      await page.getByTestId('versus-ready').click();
      await page.getByTestId('start-battle-button').click();
    }
    await page.getByTestId('versus-ready').click();
    await expect(page.getByTestId('versus-battle')).toBeVisible();
    expect(await guarda_activa(page)).toBe(true);
    await page.getByTestId('enemy-cell-J1').click(); // Ana dispara a Beto (flota fija de pruebas: impacto)
    await expect(page.getByTestId('versus-pass-name')).toHaveText('Beto');

    await page.reload();
    await expect(page.getByTestId('versus-pass-name')).toHaveText('Beto');
    await expect(page.getByTestId('versus-pass-detail')).toContainText('Ana disparó a Beto en J1');
    await page.getByTestId('versus-ready').click();
    await expect(page.getByTestId('versus-turn')).toContainText('Beto');
    await expect(page.getByTestId('ally-cell-J1')).toHaveAttribute('data-state', 'hit'); // la flota de Beto conserva el impacto
  });

  test('el despliegue versus no se guarda pero sí pide confirmación; salir al menú borra lo guardado', async ({ page }) => {
    await page.goto(test_mode_url);
    await page.getByTestId('mode-versus').click();
    expect(await guarda_activa(page)).toBe(false);
    await page.getByTestId('versus-continue').click();
    expect(await guarda_activa(page)).toBe(true);
    expect(await guardada(page)).toBeNull();
    await page.reload();
    await expect(page.getByTestId('screen-map')).toBeVisible();
  });
});

test.describe('Conservar la partida al recargar · modo historia', () => {
  test('recargar con la ruta corriendo vuelve al selector con el mismo país y avisa del reinicio', async ({ page }) => {
    await page.route('**/api/historia/**', (r) => r.fulfill({ status: 401, contentType: 'application/json', body: '{}' }));
    await page.goto('/?test_mode=true&inicio=on&historia_rapida=1');
    await page.getByTestId('home-start-historia').click();
    await page.getByTestId('historia-select-pais').selectOption('Afghanistan');
    expect(await guarda_activa(page)).toBe(false); // en el selector no hay ruta que perder
    await page.getByTestId('historia-zarpar').click();
    await expect(page.getByTestId('historia-escena')).toBeVisible();
    expect(await guarda_activa(page)).toBe(true);

    await page.reload();
    await expect(page.getByTestId('screen-historia')).toBeVisible();
    await expect(page.getByTestId('home-page')).toHaveCount(0);
    await expect(page.getByTestId('historia-select-pais')).toHaveValue('Afghanistan');
    await expect(page.getByTestId('historia-aviso-mapa')).toContainText('La ruta se reinició al recargar');
    expect(await guarda_activa(page)).toBe(false);
  });

  test('recargar solo con el país elegido (sin ruta) lo conserva sin aviso', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    await page.getByTestId('home-start-historia').click();
    await page.getByTestId('historia-select-pais').selectOption('Afghanistan');
    await expect.poll(() => guardada(page)).not.toBeNull();
    await page.reload();
    await expect(page.getByTestId('historia-select-pais')).toHaveValue('Afghanistan');
    await expect(page.getByTestId('historia-aviso-mapa')).toHaveCount(0);
  });
});
