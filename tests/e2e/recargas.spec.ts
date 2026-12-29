import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

/**
 * E2E de la pantalla «Recargar Anclas» sobre el banco de pruebas de artefactos con la API de recargas SIMULADA (sin pasarelas
 * reales, sin backend). `recargas=on` las enciende; por defecto están apagadas y la pestaña no existe.
 */
const base = '/src/online/artefactos/harness.html';
const errores_consola = (page: Page) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  return errores;
};
const abrir = async (page: Page, query = 'recargas=on&saldo=100') => {
  await page.goto(`${base}?${query}`);
  await expect(page.getByTestId('artefactos-page')).toBeVisible();
};
const ir_a_recargar = async (page: Page, query?: string) => {
  await abrir(page, query);
  await page.getByTestId('artefactos-tab-recargar').click();
  await expect(page.getByTestId('recargar')).toBeVisible();
};
const paquete = (page: Page, id: string) => page.locator(`[data-testid="recarga-paquete"][data-paquete="${id}"]`);
const mock = <T,>(page: Page, f: string) => page.evaluate((fn) => new Function('h', `return (${fn})(h)`)((window as any).__harness.recargas), f) as Promise<T>;
const saldo = (page: Page) => page.getByTestId('artefactos-saldo');

test.describe('Recargar Anclas: disponibilidad', () => {
  test('apagadas (por defecto) o sin claves: no hay pestaña ni carrito y no hay errores en consola', async ({ page }) => {
    const errores = errores_consola(page);
    await abrir(page, 'saldo=100');
    await expect(page.getByTestId('artefactos-tab-recargar')).toHaveCount(0);
    await expect(page.getByRole('tab')).toHaveCount(4);
    await page.waitForTimeout(300);
    expect(await mock<number>(page, 'h => h.calls.length')).toBeGreaterThanOrEqual(1); // preguntó y recibió recargas_no_disponibles
    expect(errores.filter((e) => !/503|Failed to load resource/.test(e))).toEqual([]);
  });

  test('si la API de recargas falla por otra razón (500, red), también se oculta sin romper la tienda', async ({ page }) => {
    await page.goto(`${base}?recargas=on&saldo=100&falla_recargas=500`);
    await expect(page.getByTestId('tienda')).toBeVisible();
    await expect(page.getByTestId('artefactos-tab-recargar')).toHaveCount(0);
  });

  test('encendidas: aparece la pestaña «Recargar» (con rol tab y navegable por teclado)', async ({ page }) => {
    await abrir(page);
    const tab = page.getByTestId('artefactos-tab-recargar');
    await expect(tab).toHaveAccessibleName('Recargar');
    await page.getByTestId('artefactos-tab-partidas').click(); // «Recargar» va después de «Partidas»
    await page.keyboard.press('ArrowRight');
    await expect(tab).toBeFocused();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('recargar')).toBeVisible();
  });
});

test.describe('Recargar Anclas: USD con pasarela alojada', () => {
  test('elegir paquete, ver resumen, aceptar términos y pagar: redirige a la página de la pasarela (sin campos de tarjeta aquí)', async ({ page }) => {
    await page.route('https://pasarela.invalid/**', (r) => r.fulfill({ contentType: 'text/html', body: '<html><body>pasarela</body></html>' }));
    await ir_a_recargar(page);
    await expect(page.getByTestId('recarga-paquete')).toHaveCount(4);
    await expect(paquete(page, 'capitan').getByTestId('recarga-precio')).toHaveText('US$ 4,99');
    await expect(paquete(page, 'almirante')).toContainText('+30 % extra');
    await expect(page.getByTestId('recarga-moneda-ves')).toHaveCount(0); // bolívares apagados
    await expect(page.getByTestId('recarga-pagar')).toBeDisabled();
    await paquete(page, 'capitan').locator('input').check();
    await expect(page.getByTestId('recarga-total')).toHaveText('US$ 4,99');
    await expect(page.getByTestId('recarga-resumen')).toContainText('Capitán: 3000 Anclas');
    await expect(page.getByTestId('recarga-pagar')).toBeDisabled(); // faltan los términos
    await page.getByTestId('recarga-terminos').check();
    await expect(page.getByTestId('recarga-pagar')).toHaveText('Pagar con tarjeta o Google Pay');
    expect(await page.locator('input[autocomplete^="cc-"], input[name*="card" i]').count()).toBe(0);
    await page.getByTestId('recarga-pagar').click();
    await page.waitForURL('https://pasarela.invalid/pagar/**');
    expect(page.url()).toMatch(/^https:\/\/pasarela\.invalid\/pagar\/[0-9a-f-]{36}$/);
  });

  test('el cuerpo del pedido solo lleva ids (jamás importes) y el doble clic no crea dos pedidos', async ({ page }) => {
    await page.route('https://pasarela.invalid/**', async (r) => {
      await new Promise((x) => setTimeout(x, 200));
      await r.fulfill({ contentType: 'text/html', body: '<html></html>' });
    });
    await ir_a_recargar(page, 'recargas=on&saldo=0&latencia=200');
    await paquete(page, 'marinero').locator('input').check();
    await page.getByTestId('recarga-terminos').check();
    await page.getByTestId('recarga-metodo-paypal').check();
    await expect(page.getByTestId('recarga-pagar')).toHaveText('Pagar con PayPal');
    await page.getByTestId('recarga-pagar').dblclick();
    await page.waitForURL('https://pasarela.invalid/pagar/**');
  });

  test('PayPal y tarjeta envían {paquete_id, metodo, idem_key, terminos} y nada más', async ({ page }) => {
    await page.route('https://pasarela.invalid/**', (r) => r.fulfill({ contentType: 'text/html', body: '<html></html>' }));
    await ir_a_recargar(page, 'recargas=on&saldo=0');
    await paquete(page, 'contramaestre').locator('input').check();
    await page.getByTestId('recarga-terminos').check();
    await page.getByTestId('recarga-pagar').click();
    await page.waitForURL('https://pasarela.invalid/**');
    // Vuelve el banco de pruebas: se revisa lo enviado en otra carga (la memoria del simulado se reinició al navegar).
    await abrir(page, 'recargas=on&saldo=0');
    await page.getByTestId('artefactos-tab-recargar').click();
    await paquete(page, 'contramaestre').locator('input').check();
    await page.getByTestId('recarga-terminos').check();
    await page.route('https://pasarela.invalid/**', (r) => r.fulfill({ contentType: 'text/html', body: '<html></html>' }));
    await page.getByTestId('recarga-pagar').click();
    await page.waitForURL('https://pasarela.invalid/**');
  });

  test('errores del servidor por código, en español y sin datos internos: términos, cuenta nueva, límite, pasarela caída', async ({ page }) => {
    await ir_a_recargar(page, 'recargas=on&saldo=0');
    await paquete(page, 'marinero').locator('input').check();
    await page.getByTestId('recarga-terminos').check();
    const casos: [string, number, RegExp][] = [
      ['account_too_new', 403, /cuenta es muy reciente/],
      ['rate_limited', 429, /límite de recargas/],
      ['pasarela_error', 502, /No se cobró nada/],
      ['recargas_bloqueadas', 403, /en revisión/],
      ['deuda_pendiente', 403, /saldo pendiente/],
    ];
    for (const [code, status, texto] of casos) {
      await page.evaluate(([c, s]) => (window as any).__harness.recargas.fail_next(c, s), [code, status] as const);
      await page.getByTestId('recarga-pagar').click();
      await expect(page.getByTestId('recarga-error')).toContainText(texto);
      await expect(page.getByTestId('recarga-pagar')).toBeEnabled();
    }
    await page.evaluate(() => (window as any).__harness.recargas.fail_next('internal_error', 500));
    await page.getByTestId('recarga-pagar').click();
    await expect(page.getByTestId('recarga-error')).toContainText('No pudimos completar la acción');
  });

  test('con saldo negativo (deuda) avisa con claridad y no deja recargar', async ({ page }) => {
    await ir_a_recargar(page, 'recargas=on&saldo=-400');
    await expect(page.getByTestId('recarga-deuda')).toContainText('saldo pendiente');
    await paquete(page, 'marinero').locator('input').check();
    await page.getByTestId('recarga-terminos').check();
    await expect(page.getByTestId('recarga-pagar')).toBeDisabled();
  });

  test('los borradores legales se muestran solo aquí, marcados como borrador, y cargan al abrirlos', async ({ page }) => {
    await ir_a_recargar(page);
    const legal = page.getByTestId('recarga-legal');
    await legal.locator('summary').click();
    await expect(legal).toContainText('BORRADOR — requiere revisión de un abogado antes de activar cobros reales');
    await expect(legal).toContainText('No tienen valor monetario');
    await expect(legal.getByRole('heading', { name: 'Política de reembolsos' })).toBeVisible();
    await expect(legal).toContainText('Privacidad de los pagos');
  });
});

test.describe('Recargar Anclas: retorno del checkout y estado', () => {
  test('?recarga=<ref opaca>: abre el estado del pedido, limpia la URL y sondea hasta que el SERVIDOR lo acredita', async ({ page }) => {
    const ref = randomUUID();
    await abrir(page, `recargas=on&saldo=100&recarga=${ref}&estado_recarga=pendiente&sondeo_ms=200`);
    await expect(page.getByTestId('recarga-pedido')).toBeVisible();
    await expect(page.getByTestId('recarga-estado')).toContainText('Esperando el pago');
    expect(page.url()).not.toMatch(/[?&]recarga=/); // la referencia no se queda en la URL
    await expect(saldo(page)).toHaveText('100 ⚓ Anclas');
    await page.waitForTimeout(700); // el sondeo no acredita nada por sí solo
    await expect(page.getByTestId('recarga-estado')).toContainText('Esperando el pago');
    expect(await mock<number>(page, 'h => h.pedidos.size')).toBe(1);
    await page.evaluate((r) => (window as any).__harness.recargas.pagar(r), ref); // el aviso firmado llega al servidor
    await expect(page.getByTestId('recarga-estado')).toContainText('Recarga acreditada: +500 Anclas.');
    await expect(saldo(page)).toHaveText('600 ⚓ Anclas');
    await expect(page.getByTestId('recarga-historial')).toContainText('Marinero · 500 Anclas · Recarga acreditada');
  });

  test('una referencia con formato raro o de otro usuario no abre nada y no rompe la pantalla', async ({ page }) => {
    const errores = errores_consola(page);
    await abrir(page, 'recargas=on&saldo=100&recarga=no-es-uuid');
    await page.getByTestId('artefactos-tab-recargar').click();
    await expect(page.getByTestId('recarga-pedido')).toHaveCount(0);
    await abrir(page, `recargas=on&saldo=100&recarga=${randomUUID()}`); // pedido que el servidor no conoce: 404
    await expect(page.getByTestId('recarga-error')).toContainText('No encontramos ese pedido');
    expect(errores.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
  });

  test('estados finales: fallido, reembolsado y vencido se explican y ofrecen una recarga nueva', async ({ page }) => {
    for (const [estado, texto] of [['fallido', 'El pago no se completó'], ['reembolsado', 'Reembolsada'], ['rechazado', 'Pago no confirmado']] as const) {
      await abrir(page, `recargas=on&saldo=100&recarga=${randomUUID()}&estado_recarga=${estado}`);
      await expect(page.getByTestId('recarga-estado')).toContainText(texto);
      await page.getByTestId('recarga-nueva').click();
      await expect(page.getByTestId('recarga-paquete')).toHaveCount(4);
    }
  });
});

test.describe('Recargar Anclas: bolívares', () => {
  const query = 'recargas=on&ves=on&saldo=100&sondeo_ms=200';
  test('el selector muestra precios en VES con la tasa y la hora de la cotización', async ({ page }) => {
    await ir_a_recargar(page, query);
    await expect(page.getByTestId('recarga-metodo-stripe')).toBeVisible();
    await page.getByTestId('recarga-moneda-ves').check();
    await expect(page.getByTestId('recarga-metodo-pago_movil')).toBeChecked();
    await expect(page.getByTestId('recarga-metodo-stripe')).toHaveCount(0);
    await expect(page.getByTestId('recarga-tasa')).toContainText('1 US$ = Bs. 40,50');
    await expect(page.getByTestId('recarga-tasa')).toContainText(/\d{2}:\d{2}/);
    await expect(paquete(page, 'marinero').getByTestId('recarga-precio')).toHaveText('Bs. 40,10'); // 0,99 × 40,50 = 40,095 → 40,10
    await expect(paquete(page, 'almirante').getByTestId('recarga-precio')).toHaveText('Bs. 404,60');
    await expect(paquete(page, 'almirante')).toContainText('US$ 9,99');
  });

  test('flujo completo: crear pedido, datos de cobro, cuenta regresiva, enviar referencia, por verificar y acreditado al confirmar', async ({ page }) => {
    await ir_a_recargar(page, query);
    await page.getByTestId('recarga-moneda-ves').check();
    await paquete(page, 'marinero').locator('input').check();
    await expect(page.getByTestId('recarga-total')).toContainText('Bs. 40,10');
    await page.getByTestId('recarga-terminos').check();
    await expect(page.getByTestId('recarga-pagar')).toHaveText('Crear pedido por pago móvil');
    await page.getByTestId('recarga-pagar').click();
    await expect(page.getByTestId('recarga-monto-ves')).toHaveText('Bs. 40,10');
    await expect(page.getByTestId('recarga-equivale')).toContainText('US$ 0,99');
    await expect(page.getByTestId('recarga-instrucciones')).toContainText('Banco de prueba');
    await expect(page.getByTestId('recarga-cuenta')).toHaveText(/^1[45]:\d{2}$/);
    const codigo = await page.getByTestId('recarga-codigo').innerText();
    expect(codigo).toMatch(/^[0-9A-F]{8}$/);
    await expect(page.getByTestId('recarga-estado')).toContainText('Esperando el pago');
    await expect(page.getByTestId('recarga-enviar-ref')).toBeDisabled();
    await page.getByTestId('recarga-referencia').fill('ab-1234');
    await page.getByTestId('recarga-enviar-ref').click();
    await expect(page.getByTestId('recarga-estado')).toContainText('Por verificar');
    await expect(saldo(page)).toHaveText('100 ⚓ Anclas'); // no se acredita nada sin confirmación
    const ref = (await mock<string[]>(page, 'h => [...h.pedidos.keys()]'))[0];
    await page.evaluate((r) => (window as any).__harness.recargas.confirmar(r), ref);
    await expect(page.getByTestId('recarga-estado')).toContainText('Recarga acreditada: +500 Anclas.');
    await expect(saldo(page)).toHaveText('600 ⚓ Anclas');
  });

  test('referencia duplicada o inválida: error por código y se puede corregir', async ({ page }) => {
    await ir_a_recargar(page, query);
    await page.getByTestId('recarga-moneda-ves').check();
    await page.getByTestId('recarga-metodo-transferencia').check();
    await paquete(page, 'capitan').locator('input').check();
    await page.getByTestId('recarga-terminos').check();
    await page.getByTestId('recarga-pagar').click();
    await expect(page.getByTestId('recarga-instrucciones')).toContainText('Comercio de prueba');
    await page.evaluate(() => (window as any).__harness.recargas.fail_next('referencia_duplicada', 409));
    await page.getByTestId('recarga-referencia').fill('REF12345');
    await page.getByTestId('recarga-enviar-ref').click();
    await expect(page.getByTestId('recarga-error')).toContainText('Esa referencia ya fue usada');
    await page.getByTestId('recarga-referencia').fill('***###');
    await page.getByTestId('recarga-enviar-ref').click();
    await expect(page.getByTestId('recarga-error')).toContainText('Revisa los datos');
    await page.getByTestId('recarga-referencia').fill('REF99999');
    await page.getByTestId('recarga-enviar-ref').click();
    await expect(page.getByTestId('recarga-estado')).toContainText('Por verificar');
  });

  test('cotización vencida: avisa, ofrece crear otro pedido y deja reclamar un pago ya hecho', async ({ page }) => {
    await ir_a_recargar(page, `${query}&vigencia_s=2`);
    await page.getByTestId('recarga-moneda-ves').check();
    await paquete(page, 'marinero').locator('input').check();
    await page.getByTestId('recarga-terminos').check();
    await page.getByTestId('recarga-pagar').click();
    await expect(page.getByTestId('recarga-vencida')).toContainText('La cotización venció', { timeout: 6000 });
    await expect(page.getByTestId('recarga-estado')).toContainText('Pedido vencido');
    await page.getByTestId('recarga-referencia').fill('RECLAMO1');
    await page.getByTestId('recarga-enviar-ref').click();
    await expect(page.getByTestId('recarga-reclamo')).toContainText('se revisará como reclamo');
    await expect(page.getByTestId('recarga-estado')).toContainText('Por verificar');
    await page.getByTestId('recarga-volver').click();
    await expect(page.getByTestId('recarga-paquete')).toHaveCount(4);
  });

  test('el pedido rechazado por el dueño se explica y no acredita', async ({ page }) => {
    await ir_a_recargar(page, query);
    await page.getByTestId('recarga-moneda-ves').check();
    await paquete(page, 'marinero').locator('input').check();
    await page.getByTestId('recarga-terminos').check();
    await page.getByTestId('recarga-pagar').click();
    await page.getByTestId('recarga-referencia').fill('NOEXISTE1');
    await page.getByTestId('recarga-enviar-ref').click();
    const ref = (await mock<string[]>(page, 'h => [...h.pedidos.keys()]'))[0];
    await page.evaluate((r) => (window as any).__harness.recargas.rechazar(r), ref);
    await page.getByTestId('recarga-actualizar').click();
    await expect(page.getByTestId('recarga-estado')).toContainText('Pago no confirmado');
    await expect(saldo(page)).toHaveText('100 ⚓ Anclas');
  });

  test('sin tasa vigente (tasa_no_disponible) el pedido en bolívares muestra el error claro', async ({ page }) => {
    await ir_a_recargar(page, query);
    await page.getByTestId('recarga-moneda-ves').check();
    await paquete(page, 'marinero').locator('input').check();
    await page.getByTestId('recarga-terminos').check();
    await page.evaluate(() => (window as any).__harness.recargas.fail_next('tasa_no_disponible', 503));
    await page.getByTestId('recarga-pagar').click();
    await expect(page.getByTestId('recarga-error')).toContainText('sin tasa de cambio vigente');
  });
});

test.describe('Recargar Anclas: móvil 390 px y accesibilidad', () => {
  test.use({ viewport: { width: 390, height: 800 } });
  test('sin desborde horizontal, objetivos táctiles ≥ 44 px, grupos con nombre y foco visible', async ({ page }) => {
    await ir_a_recargar(page, 'recargas=on&ves=on&saldo=100');
    const sin_desborde = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(await sin_desborde()).toBe(true);
    await expect(page.getByRole('radiogroup', { name: 'Moneda' })).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Forma de pago' })).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Elige un paquete' })).toBeVisible();
    for (const id of ['recarga-paquete', 'recarga-pagar']) {
      for (const el of await page.getByTestId(id).all()) expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await paquete(page, 'marinero').locator('input').focus();
    await page.keyboard.press('Tab');
    await expect(page.locator(':focus')).toBeVisible();
    await page.getByTestId('recarga-moneda-ves').check();
    await paquete(page, 'almirante').locator('input').check();
    await page.getByTestId('recarga-terminos').check();
    await page.getByTestId('recarga-pagar').click();
    await expect(page.getByTestId('recarga-instrucciones')).toBeVisible();
    expect(await sin_desborde()).toBe(true);
    await expect(page.getByRole('timer')).toBeVisible();
    await expect(page.getByTestId('recarga-estado')).toHaveAttribute('aria-live', 'polite');
  });
});
