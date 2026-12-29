import { expect, test, type Page } from '@playwright/test';
import { crear_mock_artefactos_api } from '../../src/online/artefactos/mock_artefactos_api';
import { api_error } from '../../src/online/http';

/**
 * E2E de la pestaña «Artefactos» sobre su banco de pruebas (`src/online/artefactos/harness.html`, API simulada) y del
 * equipo de historia con la API de artefactos simulada vía `page.route`. Sin backend ni datos reales.
 */
const base = '/src/online/artefactos/harness.html';
const abrir = async (page: Page, query = 'saldo=500') => {
  await page.goto(`${base}?${query}`);
  await expect(page.getByTestId('artefactos-page')).toBeVisible();
};
const tarjeta = (page: Page, id: string) => page.locator(`[data-testid="item-card"][data-item="${id}"]`);
const saldo = (page: Page) => page.getByTestId('artefactos-saldo');
const estado = (page: Page) => page.evaluate(() => (window as any).__harness.api.state.balance as number);

async function comprar(page: Page, id: string) {
  await tarjeta(page, id).getByTestId('item-buy').click();
  await page.getByTestId('compra-confirmar').click();
}

test.describe('Artefactos: tienda', () => {
  test('muestra el saldo en Anclas y las 17 tarjetas con rareza en texto y precio', async ({ page }) => {
    await abrir(page);
    await expect(saldo(page)).toHaveText('500 ⚓ Anclas');
    await expect(page.getByTestId('item-card')).toHaveCount(17);
    const fantasma = tarjeta(page, 'estilo_fantasma');
    await expect(fantasma.getByTestId('item-rarity')).toContainText('Legendaria');
    await expect(fantasma.getByTestId('item-price')).toHaveText('4000 ⚓ Anclas');
    await expect(fantasma.getByTestId('item-estado')).toContainText('Te faltan 3500 Anclas');
    await expect(tarjeta(page, 'pint_carbon').getByTestId('item-buy')).toHaveAccessibleName('Comprar Pintura carbón, 150 ⚓ Anclas, rareza Común');
  });

  test('comprar con confirmación actualiza saldo, anuncia el resultado y bloquea el botón durante la petición', async ({ page }) => {
    await abrir(page, 'saldo=500&latencia=400');
    await tarjeta(page, 'pint_carbon').getByTestId('item-buy').click();
    await expect(page.getByTestId('compra-saldo-resultante')).toHaveText('350 Anclas');
    await page.getByTestId('compra-confirmar').click();
    await expect(page.getByTestId('compra-confirmar')).toBeDisabled();
    await expect(page.getByTestId('compra-confirmar')).toHaveText('Comprando…');
    await expect(page.getByTestId('compra-dialog')).toHaveCount(0);
    await expect(saldo(page)).toHaveText('350 ⚓ Anclas');
    await expect(page.getByTestId('artefactos-anuncio')).toHaveText('Compraste Pintura carbón. Saldo: 350 Anclas.');
    await expect(tarjeta(page, 'pint_carbon').getByTestId('item-buy')).toBeDisabled();
    await expect(tarjeta(page, 'pint_carbon').getByTestId('item-estado')).toContainText('Ya lo tienes');
  });

  test('saldo insuficiente: la confirmación explica cuántas Anclas faltan y no deja comprar', async ({ page }) => {
    await abrir(page, 'saldo=100');
    await tarjeta(page, 'pint_carbon').getByTestId('item-buy').click();
    await expect(page.getByTestId('compra-faltan')).toHaveText('Te faltan 50 Anclas para esta compra.');
    await expect(page.getByTestId('compra-confirmar')).toBeDisabled();
    expect(await estado(page)).toBe(100);
  });

  test('errores del servidor por código: saldo insuficiente (402), ya poseído (409) y límite (409)', async ({ page }) => {
    await abrir(page, 'saldo=500');
    // 402 aunque el cliente creyera que alcanzaba (saldo desactualizado)
    await page.evaluate(() => (window as any).__harness.api.fail_next('insufficient_funds', 402));
    await tarjeta(page, 'pint_coral').getByTestId('item-buy').click();
    await page.getByTestId('compra-confirmar').click();
    await expect(page.getByTestId('compra-error')).toHaveText('No tienes Anclas suficientes para esta compra.');
    await expect(page.getByTestId('compra-confirmar')).toBeEnabled();
    // 409 ya poseído (otro dispositivo compró lo mismo)
    await page.evaluate(() => {
      const h = (window as any).__harness;
      h.api.state.inventory.set('pint_coral', 1);
    });
    await page.getByTestId('compra-confirmar').click();
    await expect(page.getByTestId('compra-error')).toHaveText('Ya tienes este artículo.');
    await page.getByTestId('compra-cancelar').click();
    await expect(tarjeta(page, 'pint_coral').getByTestId('item-buy')).toBeDisabled(); // la tienda se recargó
    // límite de existencias
    await page.evaluate(() => (window as any).__harness.api.state.inventory.set('radio', 9));
    await tarjeta(page, 'radio').getByTestId('item-buy').click(); // el cliente aún creía poder comprar 1
    await page.getByTestId('compra-mas').click();
    await page.getByTestId('compra-confirmar').click();
    await expect(page.getByTestId('compra-error')).toHaveText('Alcanzaste el límite que puedes tener de este artículo.');
    expect(await estado(page)).toBe(500);
  });

  test('consumibles: cantidad con tope de existencias y total', async ({ page }) => {
    await abrir(page, 'saldo=1000&inv=reparacion:8');
    await tarjeta(page, 'reparacion').getByTestId('item-buy').click();
    await expect(page.getByTestId('compra-total')).toHaveText('120 ⚓ Anclas');
    await page.getByTestId('compra-mas').click();
    await expect(page.getByTestId('compra-total')).toHaveText('240 ⚓ Anclas');
    await expect(page.getByTestId('compra-mas')).toBeDisabled(); // 8 + 2 = límite de 10
    await page.getByTestId('compra-confirmar').click();
    await expect(page.getByTestId('compra-dialog')).toHaveCount(0);
    await expect(tarjeta(page, 'reparacion').getByTestId('item-estado')).toContainText('Tienes 10');
    await expect(tarjeta(page, 'reparacion').getByTestId('item-estado')).toContainText('Límite alcanzado');
    expect(await estado(page)).toBe(760);
  });

  test('sin conexión: el reintento reutiliza la idem_key y no cobra dos veces', async ({ page }) => {
    await abrir(page, 'saldo=500');
    await page.evaluate(() => (window as any).__harness.perder_respuesta());
    await tarjeta(page, 'pint_carbon').getByTestId('item-buy').click();
    await page.getByTestId('compra-confirmar').click();
    await expect(page.getByTestId('compra-error')).toContainText('Sin conexión');
    expect(await estado(page)).toBe(350); // el servidor sí cobró una vez
    await page.getByTestId('compra-confirmar').click();
    await expect(page.getByTestId('compra-dialog')).toHaveCount(0);
    expect(await estado(page)).toBe(350);
    await expect(page.getByTestId('artefactos-anuncio')).toContainText('no se cobró de nuevo');
    await expect(saldo(page)).toHaveText('350 ⚓ Anclas');
    const compras = await page.evaluate(() => (window as any).__harness.api.calls.filter((c: any) => c.path.endsWith('/comprar')).map((c: any) => c.body.idem_key));
    expect(compras).toHaveLength(2);
    expect(compras[0]).toBe(compras[1]);
  });

  test('filtros por categoría, modo, rareza y «los que puedo pagar»; estado vacío', async ({ page }) => {
    await abrir(page, 'saldo=200');
    await page.getByTestId('filtro-kind').selectOption('consumible');
    await expect(page.getByTestId('item-card')).toHaveCount(3); // Reparación, Radio y Escudo
    await page.getByTestId('filtro-kind').selectOption('');
    await page.getByTestId('filtro-modo').selectOption('historia');
    await expect(page.getByTestId('item-card')).toHaveCount(16);
    await page.getByTestId('filtro-modo').selectOption('');
    await page.getByTestId('filtro-rareza').selectOption('epica');
    await expect(page.getByTestId('item-card')).toHaveCount(3); // aurora, fuegos y Rayo
    await page.getByTestId('filtro-pagar').check();
    await expect(page.getByTestId('tienda-vacio')).toBeVisible();
    await page.getByTestId('filtro-rareza').selectOption('');
    await expect(page.getByTestId('item-card')).toHaveCount(4); // 150, 150, 120, 200
  });

  test('error de carga con «Reintentar» y sesión caducada sin reintento', async ({ page }) => {
    await page.goto(`${base}?saldo=500&falla=500`);
    await expect(page.getByTestId('artefactos-error')).toHaveAttribute('data-tipo', 'servidor');
    await page.getByTestId('artefactos-reintentar').click();
    await expect(page.getByTestId('tienda')).toBeVisible();
    await page.goto(`${base}?saldo=500&falla=401`);
    await expect(page.getByTestId('artefactos-error')).toContainText('Inicia sesión de nuevo');
    await expect(page.getByTestId('artefactos-reintentar')).toHaveCount(0);
  });
});

test.describe('Artefactos: inventario, bonificación y movimientos', () => {
  test('equipar y desequipar un cosmético; el estilo multirranura ocupa las tres ranuras', async ({ page }) => {
    await abrir(page, 'saldo=5000');
    await expect(page.getByTestId('artefactos-tab-inventario')).toBeVisible();
    await page.getByTestId('artefactos-tab-inventario').click();
    await expect(page.getByTestId('inventario-vacio')).toBeVisible();
    await page.getByTestId('artefactos-tab-tienda').click();
    await comprar(page, 'pint_carbon');
    await expect(page.getByTestId('compra-dialog')).toHaveCount(0);
    await comprar(page, 'estilo_fantasma');
    await expect(page.getByTestId('compra-dialog')).toHaveCount(0);
    await page.getByTestId('artefactos-tab-inventario').click();
    const carbon = page.locator('[data-testid="inv-item"][data-item="pint_carbon"]');
    await carbon.getByTestId('inv-equipar').click();
    await expect(page.getByTestId('slot-casco')).toContainText('Pintura carbón');
    await expect(carbon).toHaveAttribute('data-equipped', 'true');
    await expect(carbon.getByTestId('inv-equipar')).toHaveText('Quitar');
    await page.locator('[data-testid="inv-item"][data-item="estilo_fantasma"]').getByTestId('inv-equipar').click();
    for (const s of ['casco', 'estela', 'hundimiento']) await expect(page.getByTestId(`slot-${s}`)).toContainText('Estilo fantasma');
    await expect(carbon).toHaveAttribute('data-equipped', 'false');
    await page.locator('[data-testid="inv-item"][data-item="estilo_fantasma"]').getByTestId('inv-equipar').click();
    for (const s of ['casco', 'estela', 'hundimiento']) await expect(page.getByTestId(`slot-${s}`)).toContainText('Vacía');
    // persiste en el servidor simulado al cambiar de pestaña y volver
    await carbon.getByTestId('inv-equipar').click();
    await page.getByTestId('artefactos-tab-tienda').click();
    await page.getByTestId('artefactos-tab-inventario').click();
    await expect(page.getByTestId('slot-casco')).toContainText('Pintura carbón');
  });

  test('los consumibles aparecen con su cantidad y sin botón de equipar', async ({ page }) => {
    await abrir(page, 'saldo=0&inv=radio:2');
    await page.getByTestId('artefactos-tab-inventario').click();
    const radio = page.locator('[data-testid="inv-item"][data-item="radio"]');
    await expect(radio).toContainText('Cantidad: 2');
    await expect(radio.getByTestId('inv-equipar')).toHaveCount(0);
  });

  test('bonificación diaria: se reclama una vez, sube la racha y aparece en los movimientos', async ({ page }) => {
    await abrir(page, 'saldo=0');
    await expect(page.getByTestId('bono-racha')).toHaveText('Racha: 0 días');
    await page.getByTestId('bono-reclamar').click();
    await expect(saldo(page)).toHaveText('25 ⚓ Anclas');
    await expect(page.getByTestId('artefactos-anuncio')).toHaveText('Bonificación recibida: +25 Anclas. Racha de 1 día.');
    await expect(page.getByTestId('bono-ya')).toBeVisible();
    await expect(page.getByTestId('bono-reclamar')).toHaveCount(0);
    await page.getByTestId('artefactos-tab-historial').click();
    const mov = page.getByTestId('movimiento');
    await expect(mov).toHaveCount(1);
    await expect(mov.first()).toContainText('Bonificación diaria');
    await expect(mov.first()).toContainText('+25 Anclas');
  });

  test('movimientos: gastos con signo y paginación', async ({ page }) => {
    await abrir(page, 'saldo=100000');
    await page.evaluate(() => {
      const a = (window as any).__harness.api;
      for (let i = 0; i < 23; i++) a.acreditar(10);
    });
    await comprar(page, 'pint_carbon'); // el servidor registra el gasto más reciente
    await expect(page.getByTestId('compra-dialog')).toHaveCount(0);
    await page.getByTestId('artefactos-tab-historial').click();
    await expect(page.getByTestId('movimiento')).toHaveCount(20);
    await expect(page.getByTestId('movimiento').first()).toContainText('−150 Anclas');
    await expect(page.getByTestId('movimiento').first()).toContainText('Compra de artículo');
    await page.getByTestId('historial-mas').click();
    await expect(page.getByTestId('movimiento')).toHaveCount(24);
    await expect(page.getByTestId('historial-mas')).toHaveCount(0);
  });

  test('teclado: flechas entre pestañas, Esc cierra la confirmación y devuelve el foco', async ({ page }) => {
    await abrir(page);
    await page.getByTestId('artefactos-tab-tienda').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('artefactos-tab-inventario')).toBeFocused();
    await expect(page.getByTestId('artefactos-tab-inventario')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Home');
    await expect(page.getByTestId('artefactos-tab-tienda')).toHaveAttribute('aria-selected', 'true');
    const comprar_btn = tarjeta(page, 'pint_carbon').getByTestId('item-buy');
    await comprar_btn.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('compra-dialog')).toHaveCount(0);
    await expect(comprar_btn).toBeFocused();
  });
});

test.describe('Artefactos: móvil 390 px', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  const sin_desborde = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

  test('tienda, inventario, movimientos y confirmación sin desborde horizontal y con objetivos de 44 px', async ({ page }) => {
    await abrir(page, 'saldo=5000');
    expect(await sin_desborde(page)).toBe(true);
    const botones = page.getByTestId('item-buy');
    for (let i = 0; i < (await botones.count()); i++) expect((await botones.nth(i).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await tarjeta(page, 'estilo_fantasma').getByTestId('item-buy').click();
    expect(await sin_desborde(page)).toBe(true);
    await page.getByTestId('compra-confirmar').click();
    await expect(page.getByTestId('compra-dialog')).toHaveCount(0);
    await page.getByTestId('artefactos-tab-inventario').click();
    expect(await sin_desborde(page)).toBe(true);
    await page.getByTestId('artefactos-tab-historial').click();
    await expect(page.getByTestId('movimiento')).toHaveCount(1);
    expect(await sin_desborde(page)).toBe(true);
  });

  test('sin errores de consola al recorrer la pestaña', async ({ page }) => {
    const errores: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
    page.on('pageerror', (e) => errores.push(String(e)));
    await abrir(page, 'saldo=900');
    await comprar(page, 'pint_carbon');
    await page.getByTestId('artefactos-tab-inventario').click();
    await page.getByTestId('artefactos-tab-historial').click();
    await page.getByTestId('artefactos-volver').click();
    expect(errores).toEqual([]);
  });
});

test.describe('Mi equipo (selector)', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('sin existencias lo explica y «Sin artículos» está siempre', async ({ page }) => {
    await page.goto(`${base}?view=equipo`);
    await expect(page.getByTestId('mi-equipo-vacio')).toBeVisible();
    await expect(page.getByTestId('equipo-ninguno')).toBeVisible();
  });

  test('respeta el máximo de 2 por artículo y se vacía con «Sin artículos»', async ({ page }) => {
    await page.goto(`${base}?view=equipo&inv=radio:5,reparacion:1`);
    const radio = page.locator('[data-testid="mi-equipo-linea"][data-item="radio"]');
    const rep = page.locator('[data-testid="mi-equipo-linea"][data-item="reparacion"]');
    await radio.getByTestId('equipo-mas').click();
    await radio.getByTestId('equipo-mas').click();
    await expect(radio.getByTestId('equipo-qty')).toHaveText('2');
    await expect(radio.getByTestId('equipo-mas')).toBeDisabled();
    await rep.getByTestId('equipo-mas').click();
    await expect(rep.getByTestId('equipo-mas')).toBeDisabled(); // solo hay 1
    await expect(page.getByTestId('mi-equipo-resumen')).toContainText('Llevarás 3 artículos');
    expect(await page.evaluate(() => (window as any).__harness.equipo())).toEqual([{ item_id: 'radio', qty: 2 }, { item_id: 'reparacion', qty: 1 }]);
    await page.getByTestId('equipo-ninguno').click();
    await expect(page.getByTestId('mi-equipo-resumen')).toContainText('Zarparás sin artículos');
  });
});

// ── Historia con equipo ──────────────────────────────────────────────────────────────────────────────────────────────
const sesion = { access_token: 'token-de-prueba', refresh_token: 'refresco-de-prueba', usuario: 'Capitana' };
const json = (status: number, body: unknown) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function preparar_historia(page: Page, opciones: { inicio_error?: { status: number; code: string }; inv?: Record<string, number> } = {}) {
  const mock = crear_mock_artefactos_api({ saldo_inicial: 0 });
  for (const [id, n] of Object.entries(opciones.inv ?? { radio: 2, reparacion: 1 })) mock.state.inventory.set(id, n);
  const cuerpos: { inicio: any[]; fin: any[] } = { inicio: [], fin: [] };
  await page.addInitScript((ses) => localStorage.setItem('ba_online_session', JSON.stringify(ses)), sesion);
  await page.route('**/api/artefactos/**', async (r) => {
    const url = new URL(r.request().url());
    let body: unknown;
    try {
      body = r.request().postDataJSON();
    } catch {
      body = undefined;
    }
    try {
      return r.fulfill(json(200, await mock.request(r.request().method() as 'GET' | 'POST', url.pathname + url.search, body)));
    } catch (e) {
      const err = e as api_error;
      return r.fulfill(json(err.status, { error: { code: err.code, message: err.message } }));
    }
  });
  await page.route('**/api/historia/**', (r) => {
    const url = r.request().url();
    if (url.includes('/progreso')) return r.fulfill(json(200, { paises: [] }));
    if (url.includes('/inicio')) {
      cuerpos.inicio.push(r.request().postDataJSON());
      if (opciones.inicio_error) return r.fulfill(json(opciones.inicio_error.status, { error: { code: opciones.inicio_error.code, message: 'x' } }));
      return r.fulfill(json(200, { run_id: 'run-1', seed: 123456, level: 1, started_at: new Date().toISOString() }));
    }
    cuerpos.fin.push(r.request().postDataJSON());
    return r.fulfill(json(200, { status: 'derrota', score: 400, stars: 1, conquistado: false, anclas: { ganados: 130, tope_diario: true, balance: 130, devueltos: { radio: 1 } } }));
  });
  return { mock, cuerpos };
}

async function elegir_pais(page: Page) {
  await page.goto('/?test_mode=true&inicio=on&historia_rapida=1');
  await page.getByTestId('home-start-historia').click();
  await page.getByTestId('historia-select-pais').selectOption('Afghanistan');
  await expect(page.getByTestId('historia-pais')).toContainText('Nivel');
}

test.describe('Historia con equipo y Anclas', () => {
  test('elige el equipo, zarpa con él, usa la Reparación y ve las Anclas ganadas', async ({ page }) => {
    const { cuerpos } = await preparar_historia(page);
    await elegir_pais(page);
    const equipo = page.getByTestId('mi-equipo');
    await expect(equipo).toBeVisible();
    await equipo.locator('[data-item="radio"]').getByTestId('equipo-mas').click();
    await equipo.locator('[data-item="reparacion"]').getByTestId('equipo-mas').click();
    await page.getByTestId('historia-zarpar').click();
    await expect(page.getByTestId('historia-escena')).toBeVisible();
    expect(cuerpos.inicio[0]).toEqual({ country: 'Afghanistan', equipo: [{ item_id: 'radio', qty: 1 }, { item_id: 'reparacion', qty: 1 }] });
    await expect(page.getByTestId('historia-radio')).toHaveAttribute('data-bodega', '1');
    await expect(page.getByTestId('historia-reparacion')).toHaveAttribute('data-unidades', '1');
    await page.getByTestId('historia-reparacion').click();
    await expect(page.getByTestId('historia-reparacion')).toHaveAttribute('data-unidades', '0');
    await expect(page.getByTestId('historia-reparacion')).toBeDisabled();
    await expect(page.getByTestId('historia-fin')).toBeVisible({ timeout: 25_000 });
    expect(cuerpos.fin[0].usos).toEqual([expect.objectContaining({ item: 'reparacion' })]);
    const anclas = page.getByTestId('historia-fin-anclas');
    await expect(anclas).toContainText('Ganaste 130 Anclas'); // solo si el servidor paga (ANCLAS_POR_JUGAR=on); el cliente muestra lo que reporta
    await expect(page.getByTestId('historia-fin-anclas-tope')).toBeVisible();
    await expect(page.getByTestId('historia-fin-devueltos')).toContainText('Radio ×1');
  });

  test('sin elegir equipo el cuerpo de inicio es el de siempre', async ({ page }) => {
    const { cuerpos } = await preparar_historia(page);
    await elegir_pais(page);
    await page.getByTestId('historia-zarpar').click();
    await expect(page.getByTestId('historia-escena')).toBeVisible();
    expect(cuerpos.inicio[0]).toEqual({ country: 'Afghanistan' });
    await expect(page.getByTestId('historia-reparacion')).toHaveCount(0);
  });

  test('si el servidor rechaza el equipo (403) vuelve al mapa con el motivo', async ({ page }) => {
    await preparar_historia(page, { inicio_error: { status: 403, code: 'not_owned' } });
    await elegir_pais(page);
    await page.getByTestId('mi-equipo').locator('[data-item="radio"]').getByTestId('equipo-mas').click();
    await page.getByTestId('historia-zarpar').click();
    await expect(page.getByTestId('historia-aviso-mapa')).toContainText('No tienes existencias suficientes');
    await expect(page.getByTestId('screen-historia')).toBeVisible();
  });

  test('móvil 390 px: «Mi equipo» y el diálogo final sin desborde', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await preparar_historia(page);
    await elegir_pais(page);
    await page.getByTestId('mi-equipo').locator('[data-item="radio"]').getByTestId('equipo-mas').click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await page.getByTestId('historia-zarpar').click();
    await expect(page.getByTestId('historia-fin')).toBeVisible({ timeout: 25_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
});
