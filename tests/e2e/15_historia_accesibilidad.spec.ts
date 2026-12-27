import { expect, test, type Page } from '@playwright/test';

/**
 * QA funcional del modo historia (tareas 5.2 y 5.3 de openspec/changes/modo-historia).
 * La API de historia se simula con `page.route` (nunca se toca un servidor real); la sesión es una sesión falsa en
 * localStorage. Los defectos conocidos se anotan con `test.fail` (si se corrigen, la prueba avisará para quitarlo).
 */

const SESION = { access_token: 'tok_qa_falso', refresh_token: 'ref_qa_falso', usuario: 'qa_mock' };
const url = (extra = '') => `/?test_mode=true${extra}`;
const ERR_401 = { error: { code: 'unauthorized', message: 'Token caducado' } };

interface opciones_api {
  inicio?: { status: number; cuerpo?: unknown };
  fin?: { status: number; cuerpo?: unknown };
}

/** Registra errores de consola/página y simula `/api/historia/*`. */
async function preparar(page: Page, { con_sesion = false, api = {} as opciones_api, ignorar = /^$/ } = {}) {
  const errores: string[] = [];
  const llamadas: string[] = [];
  page.on('console', (m) => m.type() === 'error' && !ignorar.test(m.text()) && errores.push(m.text()));
  page.on('pageerror', (e) => errores.push(`pageerror: ${e.message}`));
  if (con_sesion) await page.addInitScript((s) => localStorage.setItem('ba_online_session', JSON.stringify(s)), SESION);
  await page.route('**/api/historia/**', (r) => {
    const accion = new URL(r.request().url()).pathname.split('/').pop() ?? '';
    llamadas.push(accion);
    const json = (status: number, cuerpo: unknown) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(cuerpo) });
    if (accion === 'progreso') return json(200, { paises: [] });
    if (accion === 'inicio') {
      const c = api.inicio;
      return c && c.status !== 200 ? json(c.status, c.cuerpo ?? { error: { code: 'x', message: 'x' } }) : json(200, { run_id: 'run-falso-1', seed: 4242, level: 1, started_at: new Date().toISOString() });
    }
    const f = api.fin;
    if (f && f.status !== 200) return json(f.status, f.cuerpo ?? { error: { code: 'x', message: 'x' } });
    return json(200, { status: 'completada', score: 777, stars: 3, conquistado: true, progreso: { country: 'Fiji', conquered_at: new Date().toISOString(), best_score: 777, best_time_ms: 60000, stars: 3 } });
  });
  return { errores, llamadas };
}

async function zarpar(page: Page, pais = 'Fiji', extra = '') {
  await page.goto(url(extra));
  await page.getByTestId('mode-historia').click();
  await expect(page.getByTestId('screen-historia')).toBeVisible();
  await page.getByTestId('historia-select-pais').selectOption(pais);
  await page.getByTestId('historia-zarpar').click();
  await expect(page.getByTestId('historia-escena')).toBeVisible();
}

const activo = (page: Page) =>
  page.evaluate(() => {
    const e = document.activeElement as HTMLElement | null;
    return e?.getAttribute('data-testid') ?? e?.tagName ?? '';
  });
const desborde = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const hay_objetos = (page: Page) => page.waitForFunction(() => (window.__historia__?.objetos().length ?? 0) > 0, undefined, { timeout: 15_000 });
/** ¿El elemento enfocado muestra un indicador de foco (contorno o sombra)? */
const foco_visible = (page: Page) =>
  page.evaluate(() => {
    const e = document.activeElement as HTMLElement;
    const s = getComputedStyle(e);
    return (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || (s.boxShadow !== 'none' && s.boxShadow !== '');
  });

async function terminar_ruta(page: Page) {
  await hay_objetos(page);
  await page.evaluate(() => window.__historia__!.autojugar(true));
  await expect(page.getByTestId('historia-fin')).toBeVisible({ timeout: 25_000 });
}

test.describe('modo historia · teclado y foco (5.2)', () => {
  test('selector: orden de tabulación, selección con teclado y foco visible', async ({ page }) => {
    const v = await preparar(page);
    await page.goto(url());
    await page.getByTestId('mode-historia').click();
    const select = page.getByTestId('historia-select-pais');
    await select.focus();
    expect(await foco_visible(page)).toBe(true);
    // Sin país elegido «Zarpar» está desactivado y se salta: select → Salir.
    await page.keyboard.press('Tab');
    expect(await activo(page)).toBe('historia-salir');
    await page.keyboard.press('Shift+Tab');
    expect(await activo(page)).toBe('historia-select-pais');
    await page.keyboard.type('Fiyi');
    await expect(select).toHaveValue('Fiji');
    await expect(page.getByTestId('historia-pais')).toContainText('Nivel');
    await page.keyboard.press('Tab');
    expect(await activo(page)).toBe('historia-zarpar');
    expect(await foco_visible(page)).toBe(true);
    await page.keyboard.press('Tab');
    expect(await activo(page)).toBe('historia-salir');
    expect(await foco_visible(page)).toBe(true);
    expect(v.errores).toEqual([]);
  });

  test('jugar con teclado: Espacio dispara, flechas y A/D mueven, P/Esc pausan; la página no se desplaza', async ({ page }) => {
    const v = await preparar(page);
    await page.goto(url());
    await page.getByTestId('mode-historia').click();
    await page.getByTestId('historia-select-pais').focus();
    await page.keyboard.type('Fiyi');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter'); // zarpar sin ratón
    await expect(page.getByTestId('historia-escena')).toBeVisible();
    await hay_objetos(page);
    const caja = (await page.getByTestId('historia-escena').boundingBox())!;
    const objetivo = await page.evaluate(() => window.__historia__!.objetos().sort((a, b) => b.y - a.y)[0]);
    // El cursor se queda sobre el objeto (spec: «mantener el cursor sobre él y pulsar Espacio»).
    await page.mouse.move(caja.x + objetivo.x * caja.width, caja.y + objetivo.y * caja.height);
    let vida = objetivo.vida;
    for (let i = 0; i < 8 && vida >= objetivo.vida; i++) {
      await page.keyboard.press('Space');
      await page.waitForTimeout(450);
      const o = await page.evaluate((id) => window.__historia__!.objetos().find((x) => x.id === id) ?? null, objetivo.id);
      if (!o) break;
      vida = o.vida;
      if (Math.abs(o.x - objetivo.x) > 0.01 || Math.abs(o.y - objetivo.y) > 0.01) await page.mouse.move(caja.x + o.x * caja.width, caja.y + o.y * caja.height);
    }
    expect(vida).toBeLessThan(objetivo.vida);
    const scroll_antes = await page.evaluate(() => window.scrollY);
    for (const t of ['ArrowLeft', 'ArrowRight', 'a', 'd', 'ArrowLeft', 'Space']) await page.keyboard.press(t);
    expect(await page.evaluate(() => window.scrollY)).toBe(scroll_antes);
    await page.keyboard.press('p');
    await expect(page.getByTestId('historia-pausa')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('historia-pausa')).toHaveAttribute('aria-pressed', 'false');
    expect(v.errores).toEqual([]);
  });

  test('foco visible en los controles de la ruta y orden izquierda → pausa → derecha', async ({ page }) => {
    await preparar(page);
    await zarpar(page);
    await page.getByTestId('historia-izq').focus();
    await page.keyboard.press('Shift+Tab'); // la escena (role=application, tabindex=0) es el elemento anterior
    expect(await activo(page)).toBe('historia-escena');
    expect(await foco_visible(page)).toBe(true);
    await page.keyboard.press('Tab');
    expect(await activo(page)).toBe('historia-izq');
    expect(await foco_visible(page)).toBe(true);
    await page.keyboard.press('Tab');
    expect(await activo(page)).toBe('historia-pausa');
    await page.keyboard.press('Tab');
    expect(await activo(page)).toBe('historia-der');
  });

  test('pantalla final: el foco va al título, luego Reintentar y Volver, con foco visible', async ({ page }) => {
    const v = await preparar(page);
    await zarpar(page, 'Fiji', '&historia_rapida=1');
    await terminar_ruta(page);
    await expect(page.getByTestId('historia-fin-titulo')).toBeFocused();
    await page.keyboard.press('Tab');
    expect(await activo(page)).toBe('historia-reintentar');
    expect(await foco_visible(page)).toBe(true);
    await page.keyboard.press('Tab');
    expect(await activo(page)).toBe('historia-volver');
    expect(await foco_visible(page)).toBe(true);
    expect(v.errores).toEqual([]);
  });

  test('pantalla final: Enter activa Reintentar y Volver', async ({ page }) => {
    await preparar(page);
    await zarpar(page, 'Fiji', '&historia_rapida=1');
    await terminar_ruta(page);
    await page.getByTestId('historia-volver').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('screen-historia')).toBeVisible();
  });

  test('DEFECTO: la tecla Espacio activa el botón enfocado (Reintentar/Pausa) en vez de disparar', async ({ page }) => {
    test.fail(true, 'Defecto conocido: el manejador global de Espacio hace preventDefault y anula el clic del botón enfocado');
    await preparar(page);
    await zarpar(page, 'Fiji', '&historia_rapida=1');
    await page.getByTestId('historia-pausa').focus();
    await page.keyboard.press('Space');
    await expect(page.getByTestId('historia-pausa')).toHaveAttribute('aria-pressed', 'true');
  });

  test('DEFECTO: al zarpar el foco pasa a la escena de juego', async ({ page }) => {
    test.fail(true, 'Defecto conocido: tras «Zarpar» el botón desaparece y el foco queda en <body>');
    await preparar(page);
    await zarpar(page, 'Fiji', '&historia_rapida=1');
    expect(await activo(page)).toBe('historia-escena');
  });

  test('DEFECTO: el diálogo final (aria-modal) atrapa el foco', async ({ page }) => {
    test.fail(true, 'Defecto conocido: Tab desde «Volver al mapa» sale del diálogo');
    await preparar(page);
    await zarpar(page, 'Fiji', '&historia_rapida=1');
    await terminar_ruta(page);
    for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
    const dentro = await page.evaluate(() => !!document.activeElement?.closest('[data-testid="historia-fin"]'));
    expect(dentro).toBe(true);
  });
});

test.describe('modo historia · movimiento reducido, sonido y pantallas pequeñas (5.2)', () => {
  for (const pref of ['reduce', 'no-preference'] as const) {
    test(`prefers-reduced-motion: ${pref}: la ruta corre sin errores ni animaciones CSS en marcha cuando se pide reducir`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: pref });
      const v = await preparar(page);
      await zarpar(page);
      await hay_objetos(page);
      const t0 = await page.getByTestId('historia-tiempo').innerText();
      await expect(page.getByTestId('historia-tiempo')).not.toHaveText(t0, { timeout: 5_000 });
      expect(await page.locator('[data-testid="historia-escena"] canvas').count()).toBeGreaterThanOrEqual(1);
      if (pref === 'reduce') expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0);
      expect(v.errores).toEqual([]);
    });
  }

  test('sonido silenciado: disparar no crea ningún nodo de audio; con sonido sí', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __audio: { n: number } };
      w.__audio = { n: 0 };
      for (const C of [window.AudioContext, (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext]) {
        if (!C) continue;
        for (const m of ['createOscillator', 'createBufferSource'] as const) {
          const orig = C.prototype[m] as (...a: unknown[]) => unknown;
          (C.prototype as unknown as Record<string, unknown>)[m] = function (this: unknown, ...a: unknown[]) {
            w.__audio.n++;
            return orig.apply(this, a);
          };
        }
      }
    });
    const v = await preparar(page);
    const disparar_varias = async () => {
      const caja = (await page.getByTestId('historia-escena').boundingBox())!;
      for (let i = 0; i < 4; i++) {
        await page.mouse.click(caja.x + caja.width * (0.3 + 0.1 * i), caja.y + caja.height * 0.5);
        await page.waitForTimeout(420);
      }
    };
    const nodos = () => page.evaluate(() => (window as unknown as { __audio: { n: number } }).__audio.n);
    await page.goto(url());
    await expect(page.getByTestId('sound-toggle')).toContainText('ON');
    await page.getByTestId('sound-toggle').click();
    await expect(page.getByTestId('sound-toggle')).toContainText('OFF');
    await page.getByTestId('mode-historia').click();
    await page.getByTestId('historia-select-pais').selectOption('Fiji');
    await page.getByTestId('historia-zarpar').click();
    await hay_objetos(page);
    await disparar_varias();
    expect(await nodos()).toBe(0);
    // Reactivar el sonido (la cabecera sigue visible en el modo historia) y repetir.
    await page.getByTestId('sound-toggle').click();
    await expect(page.getByTestId('sound-toggle')).toContainText('ON');
    await disparar_varias();
    expect(await nodos()).toBeGreaterThan(0);
    expect(v.errores).toEqual([]);
  });

  for (const ancho of [390, 320]) {
    test(`móvil ${ancho} px: selector, ruta y pantalla final sin desborde horizontal`, async ({ page }) => {
      await page.setViewportSize({ width: ancho, height: 800 });
      const v = await preparar(page);
      await page.goto(url('&historia_rapida=1'));
      await page.getByTestId('mode-historia').click();
      await page.getByTestId('historia-select-pais').selectOption('Fiji');
      expect(await desborde(page)).toBeLessThanOrEqual(0);
      await page.getByTestId('historia-zarpar').click();
      await expect(page.getByTestId('historia-escena')).toBeVisible();
      expect(await desborde(page)).toBeLessThanOrEqual(0);
      const caja = (await page.getByTestId('historia-escena').boundingBox())!;
      expect(caja.x).toBeGreaterThanOrEqual(0);
      expect(caja.x + caja.width).toBeLessThanOrEqual(ancho);
      await terminar_ruta(page);
      expect(await desborde(page)).toBeLessThanOrEqual(0);
      for (const id of ['historia-reintentar', 'historia-volver']) {
        const b = (await page.getByTestId(id).boundingBox())!;
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width).toBeLessThanOrEqual(ancho);
        expect(b.height).toBeGreaterThanOrEqual(40);
      }
      expect(v.errores).toEqual([]);
    });
  }

  test('móvil horizontal 844x390: sin desborde horizontal, escena y controles utilizables', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    const v = await preparar(page);
    await zarpar(page, 'Fiji', '&historia_rapida=1');
    expect(await desborde(page)).toBeLessThanOrEqual(0);
    const caja = (await page.getByTestId('historia-escena').boundingBox())!;
    expect(caja.height).toBeGreaterThanOrEqual(150);
    await page.getByTestId('historia-izq').scrollIntoViewIfNeeded();
    await expect(page.getByTestId('historia-der')).toBeVisible();
    await terminar_ruta(page);
    await expect(page.getByTestId('historia-reintentar')).toBeVisible();
    await page.getByTestId('historia-reintentar').click();
    await expect(page.getByTestId('historia-fin')).toBeHidden();
    expect(await desborde(page)).toBeLessThanOrEqual(0);
    expect(v.errores).toEqual([]);
  });
});

test.describe('modo historia · sesión caducada y fallos del servidor (5.3)', () => {
  const recurso = /Failed to load resource/;

  test('401 en inicio: la ruta sigue en local, con aviso visible y sin errores no controlados', async ({ page }) => {
    const v = await preparar(page, { con_sesion: true, api: { inicio: { status: 401, cuerpo: ERR_401 } }, ignorar: recurso });
    await zarpar(page, 'Fiji', '&historia_rapida=1');
    await expect(page.getByTestId('historia-aviso')).toBeVisible();
    await expect(page.getByTestId('historia-aviso')).toContainText(/sin guardar/i);
    expect(await page.locator('[data-testid="historia-escena"] canvas').count()).toBeGreaterThanOrEqual(1);
    await terminar_ruta(page);
    await expect(page.getByTestId('historia-fin-guardado')).toContainText(/sin guardar/i);
    expect(v.llamadas).toContain('inicio');
    expect(v.llamadas).not.toContain('fin');
    expect(v.errores).toEqual([]);
  });

  test('401 en inicio: el aviso pide iniciar sesión de nuevo (tarea 6.4)', async ({ page }) => {
    test.fail(true, 'Pendiente (tarea 6.4): hoy el aviso es el genérico «No se pudo conectar con el servidor»');
    await preparar(page, { con_sesion: true, api: { inicio: { status: 401, cuerpo: ERR_401 } }, ignorar: recurso });
    await zarpar(page);
    await expect(page.getByTestId('historia-aviso')).toContainText(/inicia sesi[oó]n de nuevo/i);
  });

  for (const [status, cuerpo] of [
    [422, { error: { code: 'invalid_run', message: 'Partida no válida' } }],
    [500, { error: { code: 'internal_error', message: 'Error del servidor' } }],
    [401, ERR_401],
    [429, { error: { code: 'rate_limited', message: 'Demasiadas', retry_after_s: 30 } }],
  ] as const) {
    test(`fin devuelve ${status}: la pantalla final no se rompe y explica que no se guardó`, async ({ page }) => {
      const v = await preparar(page, { con_sesion: true, api: { fin: { status, cuerpo } }, ignorar: recurso });
      await zarpar(page, 'Fiji', '&historia_rapida=1');
      await terminar_ruta(page);
      await expect(page.getByTestId('historia-fin-guardado')).toContainText(/no se pudo guardar/i);
      await expect(page.getByTestId('historia-fin-titulo')).toBeFocused();
      await expect(page.getByTestId('historia-fin-estrellas')).toBeVisible();
      await expect(page.getByTestId('historia-fin-puntos')).toBeVisible();
      expect(v.llamadas.filter((x) => x === 'fin')).toHaveLength(1);
      // Se puede reintentar y volver al mapa tras el fallo.
      await page.getByTestId('historia-reintentar').click();
      await expect(page.getByTestId('historia-fin')).toBeHidden();
      await expect(page.getByTestId('historia-escena')).toBeVisible();
      expect(v.llamadas.filter((x) => x === 'inicio')).toHaveLength(2);
      expect(v.errores).toEqual([]);
    });
  }

  test('fin sin red (conexión abortada): no se rompe y avisa', async ({ page }) => {
    const v = await preparar(page, { con_sesion: true, ignorar: /Failed to load resource|net::ERR/ });
    await page.route('**/api/historia/fin', (r) => r.abort('failed'));
    await zarpar(page, 'Fiji', '&historia_rapida=1');
    await terminar_ruta(page);
    await expect(page.getByTestId('historia-fin-guardado')).toContainText(/no se pudo guardar/i);
    await page.getByTestId('historia-volver').click();
    await expect(page.getByTestId('screen-historia')).toBeVisible();
    expect(v.errores).toEqual([]);
  });
});
