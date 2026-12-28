import { expect, test, type Page } from '@playwright/test';
import { no_speech_support_script, say, speech_mock_script } from './helpers';

/** Tareas 7.1-7.4: origen del disparo, controles (botones, deslizar, teclado) y voz del modo historia. */

async function zarpar(page: Page, extra = '', pais = 'Afghanistan') {
  await page.goto(`/?test_mode=true&inicio=on${extra}`);
  await page.getByTestId('home-start-historia').click();
  await page.getByTestId('historia-select-pais').selectOption(pais);
  await page.getByTestId('historia-zarpar').click();
  await expect(page.getByTestId('historia-escena')).toBeVisible();
  await page.waitForFunction(() => window.__historia__ !== undefined);
}

const barco = (page: Page) => page.evaluate(() => window.__historia__!.barco());
const disparos = (page: Page) => page.evaluate(() => window.__historia__!.disparos());
const hay_objetos = (page: Page) => page.waitForFunction(() => (window.__historia__?.objetos().length ?? 0) > 0, undefined, { timeout: 15_000 });
const esperar_carril = (page: Page, c: number) => page.waitForFunction((c) => Math.abs(window.__historia__!.barco().x_barco - c) < 1e-6, c);

/** Gesto con eventos de puntero sintéticos (dedo): `pasos` son desplazamientos sucesivos desde el centro de la escena. */
async function gesto(page: Page, pasos: [number, number][], tipo: 'touch' | 'mouse' = 'touch') {
  await page.evaluate(
    ([pasos, tipo]) => {
      const el = document.querySelector('[data-testid="historia-escena"]')!;
      const r = el.getBoundingClientRect();
      const x0 = r.left + r.width / 2;
      const y0 = r.top + r.height / 2;
      const base = { pointerId: 7, pointerType: tipo, isPrimary: true, bubbles: true, cancelable: true, button: 0 };
      el.dispatchEvent(new PointerEvent('pointerdown', { ...base, clientX: x0, clientY: y0, buttons: 1 }));
      for (const [dx, dy] of pasos) el.dispatchEvent(new PointerEvent('pointermove', { ...base, clientX: x0 + dx, clientY: y0 + dy, buttons: 1 }));
      const [ux, uy] = pasos.length ? pasos[pasos.length - 1] : [0, 0];
      el.dispatchEvent(new PointerEvent('pointerup', { ...base, clientX: x0 + ux, clientY: y0 + uy, buttons: 0 }));
    },
    [pasos, tipo] as const,
  );
}

test.describe('7.1 origen del disparo', () => {
  test('el efecto nace en el cañón del barco en cada carril y viaja hasta el punto clicado', async ({ page }) => {
    await zarpar(page);
    await hay_objetos(page);
    const caja = (await page.getByTestId('historia-escena').boundingBox())!;
    for (const c of [-1, 1, 0]) {
      for (let i = 0; i < 3 && (await barco(page)).carril !== c; i++) await page.keyboard.press(c < (await barco(page)).carril ? 'ArrowLeft' : 'ArrowRight');
      await esperar_carril(page, c);
      await page.waitForTimeout(400); // recarga de 0,35 s
      const antes = await disparos(page);
      await page.mouse.click(caja.x + caja.width * 0.5, caja.y + caja.height * 0.6);
      expect(await disparos(page)).toBe(antes + 1);
      const d = (await page.evaluate(() => window.__historia__!.ultimo_disparo()))!;
      expect(d.x_barco).toBeCloseTo(c, 5);
      expect(d.origen.x).toBeCloseTo(0.5 + 0.3 * c, 1); // en el carril del barco, no fijo en el centro
      expect(Math.abs(d.origen.x - (0.5 + 0.3 * d.x_barco))).toBeLessThan(0.03);
      expect(d.origen.y).toBeGreaterThan(0.6); // sale del barco (parte baja de la escena)
      expect(Math.abs(d.destino.x - 0.5)).toBeLessThan(0.03);
      expect(Math.abs(d.destino.y - 0.6)).toBeLessThan(0.03);
    }
  });

  test('disparando durante la transición entre carriles el origen sigue al barco', async ({ page }) => {
    await zarpar(page);
    await page.waitForTimeout(500);
    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', bubbles: true }));
      setTimeout(() => {
        const el = document.querySelector('[data-testid="historia-escena"]')!;
        const r = el.getBoundingClientRect();
        const init = { pointerId: 1, pointerType: 'mouse', isPrimary: true, bubbles: true, button: 0, clientX: r.left + r.width * 0.5, clientY: r.top + r.height * 0.5 };
        el.dispatchEvent(new PointerEvent('pointerdown', { ...init, buttons: 1 }));
        el.dispatchEvent(new PointerEvent('pointerup', { ...init, buttons: 0 }));
      }, 70);
    });
    await page.waitForFunction(() => window.__historia__!.ultimo_disparo() !== null);
    const d = (await page.evaluate(() => window.__historia__!.ultimo_disparo()))!;
    expect(d.x_barco).toBeGreaterThan(0.02); // en pleno movimiento
    expect(d.x_barco).toBeLessThan(0.98);
    expect(Math.abs(d.origen.x - (0.5 + 0.3 * d.x_barco))).toBeLessThan(0.03);
    expect(d.origen.x).toBeGreaterThan(0.5);
  });
});

test.describe('7.2 mover el barco', () => {
  test('teclado: flechas y A/D cambian de carril; mantener pulsada no repite', async ({ page }) => {
    await zarpar(page);
    for (const [tecla, carril] of [['ArrowRight', 1], ['ArrowLeft', 0], ['a', -1], ['d', 0], ['ArrowLeft', -1]] as const) {
      await page.keyboard.press(tecla);
      expect((await barco(page)).carril).toBe(carril);
    }
    await page.keyboard.press('ArrowRight');
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', repeat: true, bubbles: true })));
    expect((await barco(page)).carril).toBe(0); // la repetición automática se ignora
  });

  test('botones Izquierda/Derecha grandes y con nombre accesible', async ({ page }) => {
    await zarpar(page);
    for (const [id, nombre, carril] of [['historia-der', /derecha/i, 1], ['historia-izq', /izquierda/i, 0]] as const) {
      const b = page.getByTestId(id);
      await expect(b).toHaveAttribute('aria-label', nombre);
      expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(52);
      await b.click();
      expect((await barco(page)).carril).toBe(carril);
    }
  });

  test('deslizar el dedo sobre la escena cambia de carril y NO dispara', async ({ page }) => {
    await zarpar(page);
    await expect(page.getByTestId('historia-escena')).toHaveCSS('touch-action', 'pan-y');
    await gesto(page, [[20, 0], [60, 3], [90, 4]]);
    expect((await barco(page)).carril).toBe(1);
    await gesto(page, [[-30, 0], [-50, 0]]);
    expect((await barco(page)).carril).toBe(0);
    await gesto(page, [[-45, 0]]);
    expect((await barco(page)).carril).toBe(-1);
    expect(await disparos(page)).toBe(0);
  });

  test('un deslizamiento corto (< 40 px) o vertical no mueve ni dispara; un toque corto dispara', async ({ page }) => {
    await zarpar(page);
    await hay_objetos(page);
    await gesto(page, [[25, 0]]);
    await gesto(page, [[3, 90]]);
    expect((await barco(page)).carril).toBe(0);
    expect(await disparos(page)).toBe(0);
    await gesto(page, [[2, 1]]); // toque
    expect(await disparos(page)).toBe(1);
    expect((await barco(page)).carril).toBe(0);
  });

  test('con el ratón: arrastrar mueve el barco sin disparar y un clic dispara', async ({ page }) => {
    await zarpar(page);
    const c = (await page.getByTestId('historia-escena').boundingBox())!;
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
    await page.mouse.down();
    await page.mouse.move(c.x + c.width / 2 + 60, c.y + c.height / 2, { steps: 6 });
    await page.mouse.move(c.x + c.width / 2 + 120, c.y + c.height / 2, { steps: 6 });
    await page.mouse.up();
    expect((await barco(page)).carril).toBe(1);
    expect(await disparos(page)).toBe(0);
    await page.mouse.click(c.x + c.width / 2, c.y + c.height / 2);
    expect(await disparos(page)).toBe(1);
  });

  test('Espacio y Enter disparan al más cercano cuando no hay nada bajo la mira', async ({ page }) => {
    await zarpar(page);
    await hay_objetos(page);
    await page.getByTestId('historia-escena').focus();
    await page.keyboard.press('Space');
    expect(await disparos(page)).toBe(1);
    const mas_cercano = await page.evaluate(() => window.__historia__!.objetos().sort((a, b) => b.y - a.y)[0]);
    const d = (await page.evaluate(() => window.__historia__!.ultimo_disparo()))!;
    expect(Math.abs(d.destino.x - mas_cercano.x)).toBeLessThan(0.05);
    expect(Math.abs(d.destino.y - mas_cercano.y)).toBeLessThan(0.05);
    await page.waitForTimeout(450);
    await page.keyboard.press('Enter');
    expect(await disparos(page)).toBe(2);
  });

  test('Enter con el foco en un botón no dispara (activa el botón)', async ({ page }) => {
    await zarpar(page);
    await page.getByTestId('historia-pausa').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('historia-pausa')).toHaveAttribute('aria-pressed', 'true');
    expect(await disparos(page)).toBe(0);
  });

  test('la ayuda «Desliza · ← → · Voz» se oculta tras la primera partida', async ({ page }) => {
    await zarpar(page, '&historia_rapida=1');
    await expect(page.getByTestId('historia-ayuda')).toContainText('Desliza');
    await hay_objetos(page);
    await page.evaluate(() => window.__historia__!.autojugar(true));
    await expect(page.getByTestId('historia-fin')).toBeVisible({ timeout: 25_000 });
    await page.getByTestId('historia-reintentar').click();
    await expect(page.getByTestId('historia-escena')).toBeVisible();
    await expect(page.getByTestId('historia-ayuda')).toHaveCount(0);
  });
});

test.describe('7.3 control por voz (SpeechRecognition simulado)', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(speech_mock_script);
  });
  const mic = (page: Page) => page.evaluate(() => (window as unknown as { __speech_mock__: { is_active: () => boolean; instances: unknown[] } }).__speech_mock__);
  const activa = (page: Page) => page.evaluate(() => (window as unknown as { __speech_mock__: { is_active: () => boolean } }).__speech_mock__.is_active());
  const encender = async (page: Page) => {
    await page.getByTestId('historia-voz').click();
    await expect(page.getByTestId('historia-voz')).toHaveAttribute('aria-pressed', 'true');
  };

  test('apagado por defecto: no se crea el micrófono hasta pulsar «Voz»', async ({ page }) => {
    await zarpar(page);
    await expect(page.getByTestId('historia-voz')).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => (window as unknown as { __speech_mock__: { instances: unknown[] } }).__speech_mock__.instances.length)).toBe(0);
    await encender(page);
    expect(await activa(page)).toBe(true);
    expect(await page.evaluate(() => (window as unknown as { __speech_mock__: { lang: () => string } }).__speech_mock__.lang())).toBe('es-419');
    await page.getByTestId('historia-voz').click();
    await expect(page.getByTestId('historia-voz')).toHaveAttribute('aria-pressed', 'false');
    expect(await activa(page)).toBe(false);
    void mic;
  });

  test('izquierda / derecha / centro y sus variantes mueven el barco', async ({ page }) => {
    await zarpar(page);
    await encender(page);
    for (const [frase, carril, texto] of [
      ['derecha', 1, 'Carril derecho'],
      ['a la izquierda', -1, 'Carril izquierdo'],
      ['al medio', 0, 'Carril central'],
      ['Mueve a la izquierda', -1, 'Carril izquierdo'],
      ['mueve a la derecha', 1, 'Carril derecho'],
      ['centro', 0, 'Carril central'],
      ['centro', 0, 'Ya está en el carril central'],
    ] as const) {
      await say(page, frase);
      expect((await barco(page)).carril).toBe(carril);
      await expect(page.getByTestId('historia-voz-estado')).toContainText(texto);
    }
    await expect(page.getByTestId('historia-voz-estado')).toHaveAttribute('role', 'status');
    await expect(page.getByTestId('historia-voz-estado')).toHaveAttribute('aria-live', 'polite');
  });

  test('«dispara» va al más cercano; por tipo al más cercano de ese tipo; sin objetivo avisa', async ({ page }) => {
    await zarpar(page);
    await encender(page);
    await say(page, 'fuego');
    await expect(page.getByTestId('historia-voz-estado')).toContainText('Sin objetivo');
    expect(await disparos(page)).toBe(0);
    await page.waitForFunction(() => window.__historia__!.objetos().some((o) => o.tipo === 'roca' || o.tipo === 'barco'), undefined, { timeout: 15_000 });
    await page.waitForTimeout(400);
    const objetos = () => page.evaluate(() => window.__historia__!.objetos());
    const lista = await objetos();
    const cercano = [...lista].sort((a, b) => b.y - a.y)[0];
    await say(page, 'Dispara');
    expect(await disparos(page)).toBe(1);
    await expect(page.getByTestId('historia-voz-estado')).toContainText('Dispara al más cercano');
    let d = (await page.evaluate(() => window.__historia__!.ultimo_disparo()))!;
    expect(Math.abs(d.destino.x - cercano.x)).toBeLessThan(0.05);
    expect(Math.abs(d.destino.y - cercano.y)).toBeLessThan(0.05);

    // Un tipo presente: va al más cercano de ese tipo. Un tipo ausente: «Sin objetivo» y no se gasta disparo.
    await page.waitForTimeout(400);
    const ahora = await objetos();
    const presente = (['roca', 'barco'] as const).find((t) => ahora.some((o) => o.tipo === t));
    const ausente = (['misil', 'jefe'] as const).find((t) => !ahora.some((o) => o.tipo === t));
    if (presente) {
      const objetivo = ahora.filter((o) => o.tipo === presente).sort((a, b) => b.y - a.y)[0];
      const n = await disparos(page);
      await say(page, presente === 'roca' ? 'dispara a la roca' : 'dispara al barco');
      expect(await disparos(page)).toBe(n + 1);
      d = (await page.evaluate(() => window.__historia__!.ultimo_disparo()))!;
      expect(Math.abs(d.destino.x - objetivo.x)).toBeLessThan(0.05);
      expect(Math.abs(d.destino.y - objetivo.y)).toBeLessThan(0.05);
    }
    if (ausente) {
      const n = await disparos(page);
      await say(page, ausente === 'misil' ? 'derriba el misil' : 'dispara al jefe');
      await expect(page.getByTestId('historia-voz-estado')).toContainText('Sin objetivo');
      expect(await disparos(page)).toBe(n);
    }
  });

  test('respeta la recarga, entiende «pausa»/«continuar» y avisa de lo que no entiende', async ({ page }) => {
    await zarpar(page);
    await hay_objetos(page);
    await encender(page);
    await page.waitForTimeout(400);
    await page.evaluate(() => {
      const m = (window as unknown as { __speech_mock__: { emit: (t: string) => void } }).__speech_mock__;
      m.emit('dispara');
      m.emit('dispara'); // inmediato: dentro de la recarga de 0,35 s
    });
    expect(await disparos(page)).toBe(1);
    await expect(page.getByTestId('historia-voz-estado')).toContainText('Recargando');
    await say(page, 'pausa');
    await expect(page.getByTestId('historia-pausa')).toHaveAttribute('aria-pressed', 'true');
    await say(page, 'dispara');
    await expect(page.getByTestId('historia-voz-estado')).toContainText('En pausa');
    await say(page, 'continuar');
    await expect(page.getByTestId('historia-pausa')).toHaveAttribute('aria-pressed', 'false');
    await say(page, 'buenos días mi general');
    await expect(page.getByTestId('historia-voz-estado')).toContainText('No entendí: «buenos días mi general»');
  });

  test('la ayuda plegable lista las órdenes', async ({ page }) => {
    await zarpar(page);
    const ayuda = page.getByTestId('historia-voz-ayuda');
    await expect(ayuda).not.toHaveAttribute('open', '');
    await ayuda.locator('summary').click();
    await expect(ayuda).toContainText('dispara al misil');
    await expect(ayuda).toContainText('pausa');
  });

  test('el micrófono se apaga al terminar la ruta y al salir del modo', async ({ page }) => {
    await zarpar(page, '&historia_rapida=1');
    await hay_objetos(page);
    await encender(page);
    await page.evaluate(() => window.__historia__!.autojugar(true));
    await expect(page.getByTestId('historia-fin')).toBeVisible({ timeout: 25_000 });
    expect(await activa(page)).toBe(false);
    await expect(page.getByTestId('historia-voz')).toHaveAttribute('aria-pressed', 'false');

    await page.getByTestId('historia-reintentar').click();
    await expect(page.getByTestId('historia-escena')).toBeVisible();
    await encender(page);
    expect(await activa(page)).toBe(true);
    await page.getByTestId('title-home').click(); // sale del modo con la ruta en curso
    await expect(page.getByTestId('historia-escena')).toHaveCount(0);
    expect(await activa(page)).toBe(false);
  });
});

test.describe('7.3 sin soporte de voz', () => {
  test('avisa sin romper el juego', async ({ page }) => {
    await page.addInitScript(no_speech_support_script);
    await zarpar(page);
    await expect(page.getByTestId('historia-voz')).toBeDisabled();
    await expect(page.getByTestId('historia-voz-estado')).toContainText('no soporta voz');
    await page.keyboard.press('ArrowRight');
    expect((await barco(page)).carril).toBe(1);
  });
});

test.describe('7.4 móvil', () => {
  test('390 px: sin desborde y controles dentro de la pantalla', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(speech_mock_script);
    await zarpar(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    for (const id of ['historia-voz', 'historia-escena', 'historia-izq', 'historia-pausa', 'historia-der']) {
      const b = (await page.getByTestId(id).boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(390);
      expect(b.y + b.height).toBeLessThanOrEqual(844);
    }
    await page.screenshot({ path: 'test-results/historia_controles_movil.png' });
  });
});
