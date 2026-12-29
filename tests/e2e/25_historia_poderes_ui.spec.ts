import { expect, test, type Page } from '@playwright/test';
import { Simulacion } from '../../src/engine/historia';
import { bot_jugar } from '../../src/engine/historia/bot';

/**
 * Tareas 2.4 y 2.7: UI del Escudo y de los poderes elementales (selector con límites, HUD, teclas, apuntado de Rayo y
 * Corrosión, efectos, `usos` en fin y diálogo final). La API se simula con page.route; las semillas se eligen con el mismo
 * motor (en Node) para que el resultado sea reproducible.
 */

const SESION = { access_token: 'tok_falso', refresh_token: 'ref_falso', usuario: 'qa_mock' };
type id_equipo = 'escudo' | 'poder_fuego' | 'poder_hielo' | 'poder_rayo' | 'poder_corrosion' | 'radio' | 'reparacion';

/** Semilla en la que, con el Escudo usado al zarpar y el barco quieto, un obstáculo golpea el casco antes de 25 s. */
function semilla_escudo(): number {
  for (let s = 11; s < 900; s += 13) {
    const sim = new Simulacion(s, 3, { escudo: 1 });
    sim.usar_escudo();
    let n = 0;
    while (!sim.terminada && n++ < 60 * 25) {
      sim.paso();
      if (sim.eventos.some((e) => e.tipo === 'escudo_absorbe')) return s;
    }
  }
  throw new Error('sin semilla de escudo');
}
/** Semilla en la que el Fuego usado al zarpar y el piloto automático producen al menos 2 quemaduras. */
function semilla_fuego(): number {
  for (let s = 11; s < 900; s += 13) {
    const sim = new Simulacion(s, 3, { fuego: 1 });
    sim.usar_fuego();
    let quemaduras = 0;
    let n = 0;
    while (!sim.terminada && n++ < 60 * 25) {
      bot_jugar(sim);
      sim.paso();
      quemaduras += sim.eventos.filter((e) => e.tipo === 'quemadura').length;
    }
    if (quemaduras >= 2) return s;
  }
  throw new Error('sin semilla de fuego');
}
/** Semilla con la pantalla vacía durante más tiempo (para probar «un uso sin objetivos no se consume»). */
function semilla_vacia(): number {
  let mejor = 4242;
  let t = 0;
  for (let s = 11; s < 900; s += 13) {
    const a = new Simulacion(s, 3).ruta.apariciones[0]?.t_ms ?? 0;
    if (a > t) {
      t = a;
      mejor = s;
    }
  }
  return mejor;
}

interface opciones {
  semilla?: number;
  inventario?: Partial<Record<id_equipo, number>>;
  fin_cuerpos?: unknown[];
  inicio_cuerpos?: unknown[];
  devueltos?: Record<string, number>;
}

async function preparar(page: Page, { semilla = 4242, inventario = {}, fin_cuerpos, inicio_cuerpos, devueltos = {} }: opciones = {}) {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  await page.addInitScript((s) => localStorage.setItem('ba_online_session', JSON.stringify(s)), SESION);
  await page.route('**/api/artefactos/inventario', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: Object.entries(inventario).map(([item_id, qty]) => ({ item_id, qty })), equipment: { casco: null, estela: null, hundimiento: null } }) }),
  );
  await page.route('**/api/historia/**', async (r) => {
    const accion = new URL(r.request().url()).pathname.split('/').pop();
    const json = (cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) });
    if (accion === 'progreso') return json({ paises: [] });
    if (accion === 'inicio') {
      inicio_cuerpos?.push(r.request().postDataJSON());
      return json({ run_id: 'run-1', seed: semilla, level: 3, started_at: new Date().toISOString() });
    }
    fin_cuerpos?.push(r.request().postDataJSON());
    return json({ status: 'derrota', score: 500, stars: 1, conquistado: false, anclas: { ganados: 0, tope_diario: false, balance: 0, devueltos } });
  });
  return errores;
}

/** Elige el país, el equipo (`id → unidades`, con los botones «+») y zarpa. */
async function zarpar(page: Page, equipo: Partial<Record<id_equipo, number>>, extra = '') {
  await page.goto(`/?test_mode=true&inicio=on&historia_desbloquear=todos${extra}`);
  await page.getByTestId('home-start-historia').click();
  await page.getByTestId('historia-select-pais').selectOption('Japan');
  await expect(page.getByTestId('mi-equipo').locator('[data-testid="mi-equipo-linea"],[data-testid="mi-equipo-vacio"]').first()).toBeVisible();
  for (const [id, n] of Object.entries(equipo)) for (let i = 0; i < (n ?? 0); i++) await page.locator(`[data-testid="mi-equipo-linea"][data-item="${id}"]`).getByTestId('equipo-mas').click();
  await page.getByTestId('historia-zarpar').click();
  await expect(page.getByTestId('historia-escena')).toBeVisible();
  await page.waitForFunction(() => window.__historia__ !== undefined);
}

const poderes = (page: Page) => page.evaluate(() => window.__historia__!.poderes());
const vistos = (page: Page) => page.evaluate(() => window.__historia__!.eventos_vistos());
const usos = (page: Page) => page.evaluate(() => window.__historia__!.usos_detalle());
const hay_objetos = (page: Page, n = 1) => page.waitForFunction((n) => window.__historia__!.objetos().length >= n, n, { timeout: 30_000 });

test.describe('selector «Mi equipo» con Escudo y poderes', () => {
  test('1 unidad por poder, máximo 2 entre Escudo y poderes y 4 en total, con el motivo en texto', async ({ page }) => {
    test.slow(); // primera prueba del archivo: el arranque en frío del servidor de desarrollo puede pasar de 30 s
    const inicio_cuerpos: unknown[] = [];
    await preparar(page, { inventario: { escudo: 3, poder_fuego: 3, poder_hielo: 2, poder_rayo: 1, poder_corrosion: 1, radio: 3, reparacion: 3 }, inicio_cuerpos });
    await page.goto('/?test_mode=true&inicio=on&historia_desbloquear=todos');
    await page.getByTestId('home-start-historia').click();
    await expect(page.getByTestId('mi-equipo-poderes')).toBeVisible({ timeout: 20_000 });
    const linea = (id: string) => page.locator(`[data-testid="mi-equipo-linea"][data-item="${id}"]`);
    await linea('escudo').getByTestId('equipo-mas').click();
    await expect(linea('escudo').getByTestId('equipo-mas')).toBeDisabled();
    await expect(linea('escudo').getByTestId('equipo-motivo')).toContainText('Solo 1 unidad');
    await linea('poder_fuego').getByTestId('equipo-mas').click();
    // Ya hay 2 especiales: el resto de poderes se bloquea y lo explica.
    for (const id of ['poder_hielo', 'poder_rayo', 'poder_corrosion']) {
      await expect(linea(id).getByTestId('equipo-mas')).toBeDisabled();
      await expect(linea(id).getByTestId('equipo-motivo')).toContainText('2 entre Escudo y poderes');
    }
    await expect(page.getByTestId('mi-equipo-resumen')).toContainText('Escudo y poderes: 2 de 2');
    // Radio 2 completa 4 unidades: Reparación se bloquea por el total.
    await linea('radio').getByTestId('equipo-mas').click();
    await linea('radio').getByTestId('equipo-mas').click();
    await expect(linea('radio').getByTestId('equipo-motivo')).toContainText('Máximo 2 unidades');
    await expect(linea('reparacion').getByTestId('equipo-mas')).toBeDisabled();
    await expect(linea('reparacion').getByTestId('equipo-motivo')).toContainText('4 unidades');
    // Quitar un poder libera un hueco (total 3 y 1 especial): otro poder vuelve a poder elegirse.
    await linea('poder_fuego').getByTestId('equipo-menos').click();
    await expect(linea('poder_fuego').getByTestId('equipo-qty')).toHaveText('0');
    await expect(linea('poder_hielo').getByTestId('equipo-mas')).toBeEnabled();
    await page.getByTestId('historia-select-pais').selectOption('Japan');
    await page.getByTestId('historia-zarpar').click();
    await expect(page.getByTestId('historia-escena')).toBeVisible();
    expect((inicio_cuerpos[0] as { equipo: { item_id: string; qty: number }[] }).equipo).toEqual([
      { item_id: 'escudo', qty: 1 },
      { item_id: 'radio', qty: 2 },
    ]);
  });
});

test.describe('Escudo', () => {
  test('tecla 1: se activa, absorbe el impacto sin perder casco y se anuncia (aria-live)', async ({ page }) => {
    test.setTimeout(90_000);
    const errores = await preparar(page, { semilla: semilla_escudo(), inventario: { escudo: 1 } });
    await zarpar(page, { escudo: 1 }, '&historia_rapida=1');
    const boton = page.getByTestId('historia-poder-escudo');
    await expect(boton).toHaveAttribute('data-estado', 'listo');
    await expect(boton).toHaveAttribute('aria-keyshortcuts', '1');
    await expect(boton).toHaveAttribute('aria-label', /Usar Escudo/);
    await expect(page.getByTestId('historia-poderes-enfriamiento')).toHaveCount(0); // el Escudo no usa el enfriamiento común
    await page.keyboard.press('1');
    await expect(boton).toHaveAttribute('data-activo', 'true');
    await expect(page.getByTestId('historia-poder-escudo-estado')).toContainText('2 impactos');
    await expect(page.getByTestId('historia-mensaje')).toContainText('Escudo activado');
    expect((await poderes(page)).escudo_restante).toBe(2);
    await page.waitForFunction(() => window.__historia__!.poderes().absorbidos >= 1, undefined, { timeout: 40_000 });
    const p = await poderes(page);
    expect(p.casco).toBe(5); // el golpe absorbido no quita casco
    expect((await vistos(page)).escudo_absorbe).toBeGreaterThanOrEqual(1);
    await expect(boton).toHaveAttribute('aria-label', /Escudo activo: quedan \d impacto/);
    await expect(boton).toHaveAttribute('aria-disabled', 'true');
    expect(errores).toEqual([]);
  });

  test('táctil: tocar el botón activa el Escudo; un segundo toque no lo gasta dos veces', async ({ browser }) => {
    const ctx = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    const errores = await preparar(page, { inventario: { escudo: 1 } });
    await zarpar(page, { escudo: 1 });
    await page.getByTestId('historia-poder-escudo').tap();
    await expect(page.getByTestId('historia-poder-escudo')).toHaveAttribute('data-activo', 'true');
    await page.getByTestId('historia-poder-escudo').tap({ force: true }); // aria-disabled: Playwright lo trata como inactivo
    expect((await usos(page)).filter((u) => u.item === 'escudo')).toHaveLength(1);
    expect((await poderes(page)).reservas.escudo).toBe(0);
    expect(errores).toEqual([]);
    await ctx.close();
  });
});

test.describe('Hielo, Fuego y enfriamiento común', () => {
  test('Hielo (tecla 3): duración visible, velo de hielo con texto, enfriamiento común bloquea al Rayo y se exporta el uso', async ({ page }) => {
    test.setTimeout(90_000);
    const errores = await preparar(page, { inventario: { poder_hielo: 1, poder_rayo: 1 } });
    await zarpar(page, { poder_hielo: 1, poder_rayo: 1 });
    const hielo = page.getByTestId('historia-poder-hielo');
    await expect(hielo).toHaveAttribute('data-estado', 'listo');
    await expect(page.getByTestId('historia-poderes-enfriamiento-texto')).toHaveText('Poderes listos');
    await page.keyboard.press('3');
    await page.keyboard.press('4'); // dentro del enfriamiento común: no hace nada
    expect((await usos(page)).map((u) => u.item)).toEqual(['hielo']);
    expect((await poderes(page)).reservas.rayo).toBe(1);
    await expect(page.getByTestId('historia-mensaje')).toContainText('enfriamiento');
    await expect(hielo).toHaveAttribute('data-activo', 'true');
    await expect(page.getByTestId('historia-poder-hielo-estado')).toContainText(/activo \d,\d s/);
    await expect(page.getByTestId('historia-hielo-velo')).toContainText('Hielo');
    await page.keyboard.press('p'); // congela la ruta con el enfriamiento a la vista
    const meter = page.getByTestId('historia-poderes-enfriamiento');
    await expect(meter).toHaveAttribute('data-enfriando', 'true');
    await expect(meter).toHaveAttribute('aria-label', /faltan \d,\d segundos/);
    await expect(page.getByTestId('historia-poderes-enfriamiento-texto')).toContainText(/enfría \d,\d s/);
    expect(await page.getByTestId('historia-poderes-barra').evaluate((e) => parseFloat((e as HTMLElement).style.width))).toBeGreaterThan(0);
    await expect(page.getByTestId('historia-poder-rayo')).toHaveAttribute('aria-label', /enfriamiento común/);
    expect(errores).toEqual([]);
  });

  test('Fuego (tecla 2): activo con cuenta atrás y los disparos que aciertan queman', async ({ page }) => {
    test.setTimeout(90_000);
    const errores = await preparar(page, { semilla: semilla_fuego(), inventario: { poder_fuego: 1 } });
    await zarpar(page, { poder_fuego: 1 }, '&historia_rapida=1');
    await page.keyboard.press('2');
    await page.evaluate(() => window.__historia__!.autojugar(true));
    await expect(page.getByTestId('historia-poder-fuego')).toHaveAttribute('data-activo', 'true');
    await page.waitForFunction(() => (window.__historia__!.eventos_vistos().quemadura ?? 0) >= 1, undefined, { timeout: 40_000 });
    expect((await poderes(page)).reservas.fuego).toBe(0);
    expect(errores).toEqual([]);
  });
});

test.describe('Rayo y Corrosión: apuntado', () => {
  test('sin objetivos no se consume (tecla 4)', async ({ page }) => {
    const errores = await preparar(page, { semilla: semilla_vacia(), inventario: { poder_rayo: 1 } });
    await zarpar(page, { poder_rayo: 1 });
    if ((await page.evaluate(() => window.__historia__!.objetos().length)) === 0) {
      await page.keyboard.press('4');
      await expect(page.getByTestId('historia-mensaje')).toContainText('Sin objetivos: Rayo no se gastó');
      expect((await poderes(page)).reservas.rayo).toBe(1);
      expect(await usos(page)).toHaveLength(0);
      expect(await page.evaluate(() => window.__historia__!.apuntando())).toBeNull();
    }
    expect(errores).toEqual([]);
  });

  test('teclado: 4 abre la mira, las flechas eligen objetivo, Enter lanza el Rayo con coordenadas normalizadas y Esc cancela', async ({ page }) => {
    test.setTimeout(90_000);
    const errores = await preparar(page, { inventario: { poder_rayo: 1 } });
    await zarpar(page, { poder_rayo: 1 });
    await hay_objetos(page, 2);
    await page.keyboard.press('4');
    await expect(page.getByTestId('historia-apuntado')).toContainText('Apuntando Rayo');
    await expect(page.getByTestId('historia-mira')).toBeVisible();
    await expect(page.getByTestId('historia-poder-rayo')).toHaveAttribute('data-apuntando', 'true');
    const carril = await page.evaluate(() => window.__historia__!.barco().carril);
    await page.keyboard.press('ArrowRight'); // elige otro objetivo, no cambia de carril
    expect(await page.evaluate(() => window.__historia__!.barco().carril)).toBe(carril);
    await page.keyboard.press('Escape'); // cancela sin pausar
    await expect(page.getByTestId('historia-mira')).toHaveCount(0);
    await expect(page.getByTestId('historia-pausa')).toHaveAttribute('aria-pressed', 'false');
    expect(await usos(page)).toHaveLength(0);
    await page.keyboard.press('4');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('historia-mensaje')).toContainText(/Rayo: golpeó [1-3] objetivo/);
    const u = (await usos(page))[0];
    expect(u.item).toBe('rayo');
    for (const v of [u.x!, u.y!]) {
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
    }
    expect((await vistos(page)).rayo).toBe(1);
    expect((await poderes(page)).reservas.rayo).toBe(0);
    expect(errores).toEqual([]);
  });

  test('ratón: 5 abre la mira, el clic en la escena aplica la Corrosión y se ven los daños periódicos', async ({ page }) => {
    test.setTimeout(90_000);
    const errores = await preparar(page, { inventario: { poder_corrosion: 1 } });
    await zarpar(page, { poder_corrosion: 1 }, '&historia_rapida=1');
    await hay_objetos(page);
    await page.getByTestId('historia-poder-corrosion').click(); // botón: abre el apuntado
    await expect(page.getByTestId('historia-apuntado')).toContainText('Corrosión');
    const o = (await page.evaluate(() => window.__historia__!.objetos()))[0];
    const caja = (await page.getByTestId('historia-escena').boundingBox())!;
    await page.mouse.click(caja.x + o.x * caja.width, caja.y + o.y * caja.height);
    await expect.poll(async () => (await usos(page)).map((u) => u.item)).toEqual(['corrosion']);
    expect(await page.evaluate(() => window.__historia__!.disparos())).toBe(0); // el clic apuntó, no disparó
    await page.waitForFunction(() => (window.__historia__!.eventos_vistos().corrosion_dano ?? 0) >= 1, undefined, { timeout: 40_000 });
    expect(errores).toEqual([]);
  });

  test('táctil: el botón abre la mira y el toque en la escena lanza el Rayo', async ({ browser }) => {
    test.setTimeout(90_000);
    const ctx = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    const errores = await preparar(page, { inventario: { poder_rayo: 1 } });
    await zarpar(page, { poder_rayo: 1 });
    await hay_objetos(page);
    await page.getByTestId('historia-poder-rayo').tap();
    await expect(page.getByTestId('historia-mira')).toBeVisible();
    const o = (await page.evaluate(() => window.__historia__!.objetos()))[0];
    const caja = (await page.getByTestId('historia-escena').boundingBox())!;
    await page.touchscreen.tap(caja.x + o.x * caja.width, caja.y + o.y * caja.height);
    await expect.poll(async () => (await usos(page)).map((u) => u.item)).toEqual(['rayo']);
    expect(await page.evaluate(() => window.__historia__!.disparos())).toBe(0);
    expect(errores).toEqual([]);
    await ctx.close();
  });
});

test.describe('fin de ruta', () => {
  test('envía registro_usos completo (con x e y) y el diálogo muestra el equipo usado y lo devuelto', async ({ page }) => {
    test.setTimeout(120_000);
    const fin_cuerpos: unknown[] = [];
    const errores = await preparar(page, { inventario: { escudo: 1, poder_rayo: 1 }, fin_cuerpos, devueltos: { poder_rayo: 1 } });
    await zarpar(page, { escudo: 1, poder_rayo: 1 }, '&historia_rapida=1');
    await page.keyboard.press('1');
    await page.evaluate(() => window.__historia__!.autojugar(true));
    await hay_objetos(page);
    await page.keyboard.press('4');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('historia-fin')).toBeVisible({ timeout: 60_000 });
    await expect.poll(() => fin_cuerpos.length).toBeGreaterThan(0);
    const cuerpo = fin_cuerpos[0] as { usos: { t: number; item?: string; x?: number; y?: number }[] };
    expect(cuerpo.usos.map((u) => u.item)).toEqual(['escudo', 'rayo']);
    expect(typeof cuerpo.usos[1].x).toBe('number');
    expect(typeof cuerpo.usos[1].y).toBe('number');
    expect(cuerpo.usos[0].x).toBeUndefined();
    await expect(page.getByTestId('historia-fin-usos')).toContainText('Escudo');
    await expect(page.getByTestId('historia-fin-usos')).toContainText('Rayo');
    await expect(page.getByTestId('historia-fin-devueltos')).toContainText('Rayo ×1');
    expect(errores).toEqual([]);
  });

  test('sin equipo nuevo no hay HUD de poderes ni teclas 1 a 5 (el modo historia no cambia)', async ({ page }) => {
    const errores = await preparar(page, { inventario: {} });
    await zarpar(page, {});
    await expect(page.getByTestId('historia-poderes')).toHaveCount(0);
    await page.keyboard.press('1');
    await page.keyboard.press('4');
    expect(await usos(page)).toHaveLength(0);
    expect(errores).toEqual([]);
  });
});

test.describe('móvil y pantalla completa', () => {
  for (const vp of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
    test(`${vp.width}x${vp.height}: los botones caben, no desbordan y el Rayo se apunta con el dedo`, async ({ browser }) => {
      test.setTimeout(90_000);
      const ctx = await browser.newContext({ hasTouch: true, isMobile: true, viewport: vp });
      const page = await ctx.newPage();
      const errores = await preparar(page, { inventario: { escudo: 1, poder_rayo: 1 } });
      await zarpar(page, { escudo: 1, poder_rayo: 1 });
      await page.getByTestId('historia-pantalla-completa').click();
      await expect(page.getByTestId('historia-raiz')).not.toHaveAttribute('data-modo-pantalla', 'normal');
      for (const id of ['historia-poder-escudo', 'historia-poder-rayo', 'historia-poderes-enfriamiento']) {
        const b = (await page.getByTestId(id).boundingBox())!;
        expect(b, id).not.toBeNull();
        expect(b.x, id).toBeGreaterThanOrEqual(0);
        expect(b.y, id).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width, id).toBeLessThanOrEqual(vp.width + 1);
        expect(b.y + b.height, id).toBeLessThanOrEqual(vp.height + 1);
      }
      for (const id of ['historia-poder-escudo', 'historia-poder-rayo']) expect((await page.getByTestId(id).boundingBox())!.height).toBeGreaterThanOrEqual(40);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
      await hay_objetos(page);
      await page.getByTestId('historia-poder-rayo').tap();
      const o = (await page.evaluate(() => window.__historia__!.objetos()))[0];
      const caja = (await page.getByTestId('historia-escena').boundingBox())!;
      await page.touchscreen.tap(caja.x + o.x * caja.width, caja.y + o.y * caja.height);
      await expect.poll(async () => (await usos(page)).map((u) => u.item)).toEqual(['rayo']);
      expect(errores).toEqual([]);
      await ctx.close();
    });
  }
});

test.describe('efectos y movimiento reducido', () => {
  for (const modo of ['3d', '2d'] as const) {
    test(`escena ${modo}: Escudo y Hielo se dibujan sin errores (calidad alta y reducida)`, async ({ browser }) => {
      test.setTimeout(90_000);
      const ctx = await browser.newContext({ reducedMotion: 'reduce' });
      const page = await ctx.newPage();
      if (modo === '2d')
        await page.addInitScript(() => {
          const original = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, tipo: string, ...r: unknown[]) {
            if (tipo.startsWith('webgl') || tipo === 'experimental-webgl') return null;
            return (original as (...a: unknown[]) => unknown).call(this, tipo, ...r);
          } as typeof original;
        });
      const errores = await preparar(page, { inventario: { escudo: 1, poder_hielo: 1 } });
      await zarpar(page, { escudo: 1, poder_hielo: 1 }, '&historia_rapida=1');
      await expect(page.getByTestId('historia-escena')).toHaveAttribute('data-render', modo);
      await expect(page.getByTestId('historia-escena')).toHaveAttribute('data-calidad', 'reducida');
      await page.keyboard.press('1');
      await page.keyboard.press('3');
      await page.waitForTimeout(1500);
      expect((await vistos(page)).escudo_activado).toBe(1);
      expect((await vistos(page)).hielo_activado).toBe(1);
      expect(errores).toEqual([]);
      await ctx.close();
    });
  }
});
