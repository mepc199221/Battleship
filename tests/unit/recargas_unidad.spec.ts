import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { expect, test } from '@playwright/test';
import { leer_config, paypal_configurado, stripe_configurado } from '../../api/_lib/recargas/config';
import { con_cuerpo_crudo } from '../../api/_lib/recargas/cuerpo_crudo';
import { a_decimal, crear_pasarela_paypal, de_decimal } from '../../api/_lib/recargas/pasarela_paypal';
import { crear_pasarela_stripe, verificar_firma_stripe } from '../../api/_lib/recargas/pasarela_stripe';
import { secreto_valido } from '../../api/_lib/recargas/servicio';
import { crear_servicio_tasa, leer_campo } from '../../api/_lib/recargas/tasa';
import {
  convertir_usd_a_ves_minor, fecha_de_pago_valida, monto_cubre_cotizacion, normalizar_referencia, parsear_monto_ves, parsear_tasa, texto_tasa,
} from '../../api/_lib/recargas/ves';
import type { peticion_api } from '../../api/_lib/handler';

const falso = () => randomBytes(16).toString('hex');
type llamada = { url: string; metodo: string; cabeceras: Record<string, string>; cuerpo: string | undefined };

/** fetch simulado: responde según `ruta` (método + ruta sin dominio) y registra lo enviado. */
function fetch_falso(rutas: Record<string, (c: llamada) => unknown | Response>) {
  const llamadas: llamada[] = [];
  const f = (async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    const c: llamada = { url, metodo: init.method ?? 'GET', cabeceras: Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v])), cuerpo: init.body as string | undefined };
    llamadas.push(c);
    const h = rutas[`${c.metodo} ${u.pathname}`];
    if (!h) return new Response('{}', { status: 404 });
    const r = h(c);
    return r instanceof Response ? r : new Response(JSON.stringify(r), { status: 200 });
  }) as unknown as typeof fetch;
  return { f, llamadas };
}

test.describe('conversión USD → VES', () => {
  test('redondea SIEMPRE hacia arriba a 2 decimales, sin errores de coma flotante', () => {
    expect(convertir_usd_a_ves_minor(99, 40_500_000)).toBe(4010); // 40,095 → 40,10
    expect(convertir_usd_a_ves_minor(100, 40_000_000)).toBe(4000); // exacto: no sube
    expect(convertir_usd_a_ves_minor(1, 36_123_456)).toBe(37); // 0,3612… → 0,37
    expect(convertir_usd_a_ves_minor(249, 36_500_000)).toBe(9089); // 90,885 → 90,89
    expect(convertir_usd_a_ves_minor(999, 999_999_999_999)).toBe(Number((999n * 999_999_999_999n + 999_999n) / 1_000_000n)); // grande: sin perder precisión
  });
  test('aplica el margen en puntos básicos y rechaza entradas inválidas', () => {
    expect(convertir_usd_a_ves_minor(99, 40_500_000, 200)).toBe(4090); // +2 %: 40,8969 → 40,90
    expect(convertir_usd_a_ves_minor(99, 40_500_000, 0)).toBe(4010);
    for (const [usd, tasa, bps] of [[0, 1, 0], [-1, 1, 0], [1.5, 1, 0], [1, 0, 0], [1, -5, 0], [1, 1.5, 0], [1, 1, -1]]) expect(() => convertir_usd_a_ves_minor(usd, tasa, bps)).toThrow();
  });
  test('lee tasas con punto o coma decimal y rechaza lo absurdo', () => {
    expect(parsear_tasa('36,5')).toBe(36_500_000);
    expect(parsear_tasa('36.5')).toBe(36_500_000);
    expect(parsear_tasa('1.234,56')).toBe(1_234_560_000);
    expect(parsear_tasa(40.123456)).toBe(40_123_456);
    for (const mala of [0, -1, NaN, Infinity, 1e7, '', 'abc', '-3', '1e3', null, undefined, {}, '0', '0,0000001']) expect(parsear_tasa(mala), String(mala)).toBeNull();
    expect(texto_tasa(40_500_000)).toBe('40.50');
    expect(texto_tasa(40_123_456)).toBe('40.123456');
  });
  test('montos, referencias, fechas y tolerancia', () => {
    expect(parsear_monto_ves('1234.56')).toBe(123_456);
    expect(parsear_monto_ves('1234,5')).toBe(123_450);
    expect(parsear_monto_ves('7')).toBe(700);
    for (const malo of ['', '0', '-1', '1e3', '12.345', 'a', null, undefined, '1'.repeat(14)]) expect(parsear_monto_ves(malo), String(malo)).toBeNull();
    expect(normalizar_referencia(' ab-12 34 ')).toBe('AB1234');
    for (const mala of ['abc', '***1234', 'x'.repeat(30), 5, null]) expect(normalizar_referencia(mala)).toBeNull();
    const ahora = Date.UTC(2027, 0, 5, 12);
    const creado = Date.UTC(2027, 0, 4, 22);
    expect(fecha_de_pago_valida('2027-01-05', ahora, creado)).toBe(true);
    expect(fecha_de_pago_valida('2027-01-03', ahora, creado)).toBe(true); // un día antes del pedido por la zona horaria
    expect(fecha_de_pago_valida('2027-01-02', ahora, creado)).toBe(false);
    expect(fecha_de_pago_valida('2027-01-07', ahora, creado)).toBe(false);
    expect(fecha_de_pago_valida('2027-02-30', ahora, creado)).toBe(false);
    expect(fecha_de_pago_valida('05/01/2027', ahora, creado)).toBe(false);
    expect(monto_cubre_cotizacion(4010, 4010, 0)).toBe(true);
    expect(monto_cubre_cotizacion(4009, 4010, 0)).toBe(false);
    expect(monto_cubre_cotizacion(3930, 4010, 2)).toBe(true);
    expect(monto_cubre_cotizacion(3929, 4010, 2)).toBe(false);
  });
});

test.describe('tasa de cambio con proveedor enchufable', () => {
  const h = 3_600_000;
  function montar(env: Record<string, string>, respuestas: () => unknown | Response) {
    let ahora = Date.UTC(2027, 0, 5, 12);
    const guardadas: { tasa_micro: number; fuente: 'proveedor' | 'manual'; creada_ms: number }[] = [];
    const eventos: string[] = [];
    const llamadas = { n: 0 };
    const servicio = crear_servicio_tasa({
      almacen: {
        async tasa_ultima() { return guardadas.length ? guardadas[guardadas.length - 1] : null; },
        async tasa_guardar(t, f) { guardadas.push({ tasa_micro: t, fuente: f, creada_ms: ahora }); },
      },
      fetch: (async () => { llamadas.n++; const r = respuestas(); return r instanceof Response ? r : new Response(JSON.stringify(r)); }) as unknown as typeof fetch,
      ahora: () => ahora, env: () => env, registrar: (e) => eventos.push(e),
    });
    return { servicio, avanzar: (ms: number) => (ahora += ms), guardadas, eventos, llamadas, ahora: () => ahora };
  }
  const base = { TASA_VES_URL: 'https://proveedor.invalid/t', TASA_VES_CAMPO: 'datos.usd' };

  test('lee el campo configurado, cachea dentro del TTL y guarda la tasa aceptada', async () => {
    const m = montar(base, () => ({ datos: { usd: '41,25' } }));
    expect((await m.servicio.obtener()).tasa_micro).toBe(41_250_000);
    await m.servicio.obtener();
    expect(m.llamadas.n).toBe(1);
    expect(m.guardadas).toHaveLength(1);
    m.avanzar(31 * 60_000);
    await m.servicio.obtener();
    expect(m.llamadas.n).toBe(2);
    expect(leer_campo({ a: { b: 3 } }, 'a.b')).toBe(3);
    expect(leer_campo({ a: 1 }, 'a.b.c')).toBeUndefined();
    expect(leer_campo({}, '__proto__')).toBeUndefined();
  });

  test('sin proveedor ni tasa manual: tasa_no_disponible (no se adivina)', async () => {
    const m = montar({}, () => ({}));
    await expect(m.servicio.obtener()).rejects.toMatchObject({ code: 'tasa_no_disponible' });
    expect(await m.servicio.disponible()).toBeNull();
    expect(m.llamadas.n).toBe(0);
  });

  test('proveedor caído, respuesta absurda o ambigua: no se acepta ninguna tasa', async () => {
    for (const r of [new Response('x', { status: 500 }), { datos: { usd: 0 } }, { datos: { usd: -3 } }, { datos: { usd: 'abc' } }, { datos: { otro: 1 } }, { datos: { usd: 1e9 } }]) {
      const m = montar(base, () => r);
      expect(await m.servicio.disponible()).toBeNull();
    }
    const sin_campo = montar({ TASA_VES_URL: 'https://p.invalid/t' }, () => ({ usd: 40 })); // objeto sin campo indicado: ambiguo
    expect(await sin_campo.servicio.disponible()).toBeNull();
    const numero = montar({ TASA_VES_URL: 'https://p.invalid/t' }, () => 40); // número suelto: sí
    expect((await numero.servicio.obtener()).tasa_micro).toBe(40_000_000);
  });

  test('si el proveedor cae, sirve la última tasa hasta la edad máxima; pasada esa edad, queda no disponible', async () => {
    let caido = false;
    const m = montar({ ...base, TASA_VES_MAX_EDAD_H: '24' }, () => (caido ? new Response('x', { status: 503 }) : { datos: { usd: 40 } }));
    await m.servicio.obtener();
    caido = true;
    m.avanzar(23 * h);
    expect((await m.servicio.obtener()).tasa_micro).toBe(40_000_000);
    m.avanzar(2 * h);
    await expect(m.servicio.obtener()).rejects.toMatchObject({ code: 'tasa_no_disponible' });
  });

  test('un salto mayor al máximo se rechaza y se registra; la tasa manual del dueño lo confirma', async () => {
    let valor = 40;
    const env: Record<string, string> = { ...base, TASA_VES_SALTO_MAX_PCT: '25' };
    const m = montar(env, () => ({ datos: { usd: valor } }));
    await m.servicio.obtener();
    valor = 80; // +100 %
    m.avanzar(31 * 60_000);
    expect((await m.servicio.obtener()).tasa_micro).toBe(40_000_000); // se queda con la anterior
    expect(m.eventos).toContain('tasa_salto_rechazado');
    valor = 45; // +12,5 %: razonable
    m.avanzar(31 * 60_000);
    expect((await m.servicio.obtener()).tasa_micro).toBe(45_000_000);
    // El dueño confirma un salto real poniendo la tasa manual con su fecha.
    valor = 90;
    env.TASA_VES_MANUAL = '88,5';
    env.TASA_VES_MANUAL_AT = new Date(m.ahora() + 1000).toISOString();
    m.avanzar(31 * 60_000);
    const t = await m.servicio.obtener();
    expect(t).toMatchObject({ tasa_micro: 88_500_000, fuente: 'manual' });
  });

  test('la tasa manual exige fecha, caduca con la edad máxima y puede forzarse con TASA_VES_MODO=manual', async () => {
    const m = montar({ TASA_VES_MANUAL: '50' }, () => ({}));
    expect(await m.servicio.disponible()).toBeNull(); // sin fecha no hay forma de saber si vale
    const ahora = Date.UTC(2027, 0, 5, 12);
    const ok = montar({ TASA_VES_MANUAL: '50', TASA_VES_MANUAL_AT: new Date(ahora - h).toISOString() }, () => ({}));
    expect((await ok.servicio.obtener()).tasa_micro).toBe(50_000_000);
    const vieja = montar({ TASA_VES_MANUAL: '50', TASA_VES_MANUAL_AT: new Date(ahora - 25 * h).toISOString() }, () => ({}));
    expect(await vieja.servicio.disponible()).toBeNull();
    const futura = montar({ TASA_VES_MANUAL: '50', TASA_VES_MANUAL_AT: new Date(ahora + 48 * h).toISOString() }, () => ({}));
    expect(await futura.servicio.disponible()).toBeNull();
    const forzada = montar({ ...base, TASA_VES_MODO: 'manual', TASA_VES_MANUAL: '60', TASA_VES_MANUAL_AT: new Date(ahora).toISOString() }, () => ({ datos: { usd: 10 } }));
    expect((await forzada.servicio.obtener()).tasa_micro).toBe(60_000_000);
    expect(forzada.llamadas.n).toBe(0);
  });
});

test.describe('firma de Stripe', () => {
  const cuerpo = JSON.stringify({ id: `evt_${falso()}`, type: 'checkout.session.completed', data: { object: {} } });
  const secreto = `whsec_${falso()}`;
  const ahora = 1_800_000_000_000;
  const firma = (t: number, c = cuerpo, s = secreto) => createHmac('sha256', s).update(`${t}.${c}`).digest('hex');
  const cabecera = (t: number, ...v1: string[]) => `t=${t},${v1.map((x) => `v1=${x}`).join(',')}`;
  const t0 = Math.floor(ahora / 1000);

  test('acepta una firma válida y varias v1 (rotación de secretos)', () => {
    expect(verificar_firma_stripe(cuerpo, cabecera(t0, firma(t0)), secreto, ahora)).toBe(true);
    expect(verificar_firma_stripe(cuerpo, cabecera(t0, 'a'.repeat(64), firma(t0)), secreto, ahora)).toBe(true);
    expect(verificar_firma_stripe(cuerpo, `t=${t0}, v1=${firma(t0)}, v0=ignorada`, secreto, ahora)).toBe(true);
  });
  test('rechaza cuerpo alterado, secreto ajeno, cabecera mal formada o ausente', () => {
    expect(verificar_firma_stripe(`${cuerpo} `, cabecera(t0, firma(t0)), secreto, ahora)).toBe(false);
    expect(verificar_firma_stripe(cuerpo, cabecera(t0, firma(t0, cuerpo, 'otro')), secreto, ahora)).toBe(false);
    expect(verificar_firma_stripe(cuerpo, cabecera(t0, firma(t0 + 1)), secreto, ahora)).toBe(false);
    for (const mala of [undefined, '', 'basura', `t=${t0}`, `v1=${firma(t0)}`, `t=abc,v1=${firma(t0)}`, `t=${t0},v1=corta`, `t=${t0},v1=${'z'.repeat(64)}`]) {
      expect(verificar_firma_stripe(cuerpo, mala, secreto, ahora), String(mala)).toBe(false);
    }
    expect(verificar_firma_stripe(cuerpo, cabecera(t0, firma(t0)), '', ahora)).toBe(false);
  });
  test('tolerancia de tiempo: un aviso viejo o del futuro no vale (anti-repetición)', () => {
    const viejo = t0 - 301;
    expect(verificar_firma_stripe(cuerpo, cabecera(viejo, firma(viejo)), secreto, ahora)).toBe(false);
    const casi = t0 - 299;
    expect(verificar_firma_stripe(cuerpo, cabecera(casi, firma(casi)), secreto, ahora)).toBe(true);
    const futuro = t0 + 400;
    expect(verificar_firma_stripe(cuerpo, cabecera(futuro, firma(futuro)), secreto, ahora)).toBe(false);
  });
});

test.describe('adaptador de Stripe (REST con fetch, sin SDK)', () => {
  const clave = `sk_test_${falso()}`;
  const secreto_webhook = `whsec_${falso()}`;
  const pedido = randomUUID();
  const ahora = Date.UTC(2027, 0, 5, 12);
  const sesion = (extra: object = {}) => ({ id: 'cs_x', status: 'complete', payment_status: 'paid', amount_total: 99, currency: 'usd', client_reference_id: pedido, payment_intent: { id: 'pi_x', status: 'succeeded', latest_charge: { refunded: false, amount_refunded: 0, dispute: null } }, ...extra });
  const montar = (rutas: Parameters<typeof fetch_falso>[0]) => {
    const f = fetch_falso(rutas);
    return { ...f, p: crear_pasarela_stripe({ clave, secreto_webhook, fetch: f.f }) };
  };

  test('crea un Checkout ALOJADO con el importe del servidor, referencia del pedido y sin datos de tarjeta', async () => {
    const m = montar({ 'POST /v1/checkout/sessions': () => ({ id: 'cs_123', url: 'https://checkout.stripe.com/c/pay/cs_123' }) });
    const r = await m.p.crear_checkout({ pedido_id: pedido, anclas: 500, monto_minor: 99, moneda: 'USD', expira_ms: ahora + 3_600_000, url_exito: `https://app.invalid/?recarga=${pedido}`, url_cancelacion: `https://app.invalid/?recarga=${pedido}` });
    expect(r).toEqual({ ref_externa: 'cs_123', url: 'https://checkout.stripe.com/c/pay/cs_123' });
    const c = m.llamadas[0];
    expect(c.cabeceras.authorization).toBe(`Bearer ${clave}`);
    expect(c.cabeceras['idempotency-key']).toBe(pedido);
    const q = new URLSearchParams(c.cuerpo);
    expect(q.get('mode')).toBe('payment');
    expect(q.get('client_reference_id')).toBe(pedido);
    expect(q.get('line_items[0][price_data][unit_amount]')).toBe('99');
    expect(q.get('line_items[0][price_data][currency]')).toBe('usd');
    expect(q.get('payment_intent_data[metadata][pedido]')).toBe(pedido);
    expect(q.get('expires_at')).toBe(String(Math.floor((ahora + 3_600_000) / 1000)));
    expect([...q.keys()].some((k) => /card|number|cvc/i.test(k))).toBe(false);
  });

  test('un error de la pasarela se vuelve pasarela_error genérico (sin propagar su cuerpo)', async () => {
    const m = montar({ 'POST /v1/checkout/sessions': () => new Response(JSON.stringify({ error: { message: 'detalle interno' } }), { status: 400 }) });
    const e = await m.p.crear_checkout({ pedido_id: pedido, anclas: 1, monto_minor: 99, moneda: 'USD', expira_ms: ahora, url_exito: 'https://a.invalid', url_cancelacion: 'https://a.invalid' }).catch((x) => x);
    expect(e.code).toBe('pasarela_error');
    expect(e.message).not.toContain('detalle');
    const sin_url = montar({ 'POST /v1/checkout/sessions': () => ({ id: 'cs', url: 'http://inseguro.invalid' }) });
    await expect(sin_url.p.crear_checkout({ pedido_id: pedido, anclas: 1, monto_minor: 99, moneda: 'USD', expira_ms: ahora, url_exito: 'https://a.invalid', url_cancelacion: 'https://a.invalid' })).rejects.toMatchObject({ code: 'pasarela_error' });
  });

  test('verifica la firma del aviso y entiende los tipos que usa; ignora el resto', async () => {
    const m = montar({});
    const t = Math.floor(ahora / 1000);
    const evento = (type: string, objeto: object) => {
      const cuerpo = JSON.stringify({ id: `evt_${falso()}`, type, data: { object: objeto } });
      return { cuerpo, cab: { 'stripe-signature': `t=${t},v1=${createHmac('sha256', secreto_webhook).update(`${t}.${cuerpo}`).digest('hex')}` } };
    };
    const a = evento('checkout.session.completed', { id: 'cs_1', client_reference_id: pedido });
    expect(await m.p.verificar_webhook(a.cab, a.cuerpo, ahora)).toMatchObject({ tipo: 'checkout.session.completed', pedido_id: pedido, ref_externa: 'cs_1' });
    const c = evento('charge.dispute.created', { payment_intent: 'pi_9' });
    expect(await m.p.verificar_webhook(c.cab, c.cuerpo, ahora)).toMatchObject({ tipo: 'charge.dispute.created', pedido_id: null, indirecto: 'pi_9' });
    const otro = evento('customer.created', {});
    expect(await m.p.verificar_webhook(otro.cab, otro.cuerpo, ahora)).toBeNull();
    await expect(m.p.verificar_webhook({ 'stripe-signature': a.cab['stripe-signature'] }, `${a.cuerpo}x`, ahora)).rejects.toMatchObject({ code: 'firma_invalida' });
    await expect(m.p.verificar_webhook({}, a.cuerpo, ahora)).rejects.toMatchObject({ code: 'firma_invalida' });
    await expect(m.p.verificar_webhook(a.cab, a.cuerpo, ahora + 10 * 60_000)).rejects.toMatchObject({ code: 'firma_invalida' });
  });

  test('resuelve el pedido de un evento de contracargo consultando el PaymentIntent', async () => {
    const m = montar({ 'GET /v1/payment_intents/pi_9': () => ({ id: 'pi_9', metadata: { pedido } }) });
    expect(await m.p.resolver_pedido({ id: 'e', tipo: 'charge.dispute.created', indirecto: 'pi_9' })).toBe(pedido);
    expect(await m.p.resolver_pedido({ id: 'e', tipo: 'x', pedido_id: pedido })).toBe(pedido);
    expect(await m.p.resolver_pedido({ id: 'e', tipo: 'x' })).toBeNull();
  });

  test('el estado REAL sale de la sesión: pagado, pendiente, fallido, expirado, reembolso total o parcial y disputa', async () => {
    const consulta = async (s: object) => {
      const m = montar({ 'GET /v1/checkout/sessions/cs_x': () => s });
      return m.p.consultar('cs_x', { pedido_id: pedido, monto_minor: 99, moneda: 'USD' });
    };
    expect(await consulta(sesion())).toMatchObject({ estado: 'pagado', monto_minor: 99, moneda: 'USD', pedido_id: pedido, ref_pago: 'pi_x' });
    expect((await consulta(sesion({ status: 'open', payment_status: 'unpaid', payment_intent: null }))).estado).toBe('pendiente');
    expect((await consulta(sesion({ status: 'expired', payment_status: 'unpaid', payment_intent: null }))).estado).toBe('expirado');
    expect((await consulta(sesion({ payment_status: 'unpaid', payment_intent: { id: 'pi', status: 'requires_payment_method', latest_charge: null } }))).estado).toBe('fallido');
    const con_cargo = (c: object) => sesion({ payment_intent: { id: 'pi_x', latest_charge: c } });
    expect((await consulta(con_cargo({ refunded: true, amount_refunded: 99, dispute: null }))).estado).toBe('reembolsado');
    expect(await consulta(con_cargo({ refunded: false, amount_refunded: 50, dispute: null }))).toMatchObject({ estado: 'pagado', parcial: true });
    expect((await consulta(con_cargo({ dispute: { status: 'needs_response' } }))).estado).toBe('contracargo');
    expect((await consulta(con_cargo({ dispute: { status: 'lost' } }))).estado).toBe('contracargo');
    expect((await consulta(con_cargo({ dispute: { status: 'won' } }))).estado).toBe('pagado'); // ganada: el dinero volvió
    expect((await consulta(con_cargo({ dispute: { status: 'warning_needs_response' } }))).estado).toBe('pagado'); // consulta previa: no retira fondos
    const m = montar({ 'GET /v1/checkout/sessions/cs_x': () => new Response('x', { status: 500 }) });
    await expect(m.p.consultar('cs_x', { pedido_id: pedido, monto_minor: 99, moneda: 'USD' })).rejects.toMatchObject({ code: 'pasarela_error' });
  });
});

test.describe('adaptador de PayPal (REST con fetch, sin SDK)', () => {
  const id = falso();
  const secreto = falso();
  const webhook_id = falso();
  const pedido = randomUUID();
  const ahora = Date.UTC(2027, 0, 5, 12);
  const orden = (extra: object = {}, captura?: object) => ({
    id: 'ORD1', status: 'COMPLETED',
    purchase_units: [{ custom_id: pedido, amount: { currency_code: 'USD', value: '0.99' }, payments: captura === undefined ? { captures: [{ id: 'CAP1', status: 'COMPLETED', amount: { currency_code: 'USD', value: '0.99' } }] } : captura }],
    ...extra,
  });
  const token = () => ({ access_token: 'tok', expires_in: 3000 });
  const montar = (rutas: Parameters<typeof fetch_falso>[0]) => {
    const f = fetch_falso({ 'POST /v1/oauth2/token': token, ...rutas });
    return { ...f, p: crear_pasarela_paypal({ id, secreto, webhook_id, sandbox: true, fetch: f.f, ahora: () => ahora }) };
  };

  test('crea la orden con el importe del servidor (decimal exacto), custom_id del pedido y devuelve el enlace de aprobación', async () => {
    const m = montar({ 'POST /v2/checkout/orders': () => ({ id: 'ORD1', links: [{ rel: 'self', href: 'https://x' }, { rel: 'payer-action', href: 'https://www.sandbox.paypal.com/checkoutnow?token=ORD1' }] }) });
    const r = await m.p.crear_checkout({ pedido_id: pedido, anclas: 500, monto_minor: 99, moneda: 'USD', expira_ms: ahora, url_exito: `https://app.invalid/?recarga=${pedido}`, url_cancelacion: `https://app.invalid/?recarga=${pedido}` });
    expect(r).toEqual({ ref_externa: 'ORD1', url: 'https://www.sandbox.paypal.com/checkoutnow?token=ORD1' });
    const login = m.llamadas[0];
    expect(login.cabeceras.authorization).toBe(`Basic ${Buffer.from(`${id}:${secreto}`).toString('base64')}`);
    const c = m.llamadas[1];
    expect(c.cabeceras.authorization).toBe('Bearer tok');
    expect(c.cabeceras['paypal-request-id']).toBe(pedido);
    const j = JSON.parse(c.cuerpo as string);
    expect(j.intent).toBe('CAPTURE');
    expect(j.purchase_units[0]).toMatchObject({ custom_id: pedido, amount: { currency_code: 'USD', value: '0.99' } });
    expect(j.payment_source.paypal.experience_context.return_url).toBe(`https://app.invalid/?recarga=${pedido}`);
    expect(a_decimal(5)).toBe('0.05');
    expect(a_decimal(1999)).toBe('19.99');
    expect(de_decimal('19.99')).toBe(1999);
    expect(de_decimal('19.9')).toBeUndefined();
  });

  test('verifica el aviso llamando a la API de PayPal con el cuerpo crudo intacto; sin cabeceras o con FAILURE: firma_invalida', async () => {
    let veredicto = 'SUCCESS';
    const m = montar({ 'POST /v1/notifications/verify-webhook-signature': () => ({ verification_status: veredicto }) });
    const crudo = `{ "id" : "WH-1",  "event_type":"CHECKOUT.ORDER.APPROVED","resource":{"id":"ORD1","purchase_units":[{"custom_id":"${pedido}"}]} }`;
    const cab = { 'paypal-auth-algo': 'SHA256withRSA', 'paypal-cert-url': 'https://api.paypal.com/cert', 'paypal-transmission-id': 't1', 'paypal-transmission-sig': 's', 'paypal-transmission-time': '2027-01-05T12:00:00Z' };
    const ev = await m.p.verificar_webhook(cab, crudo, ahora);
    expect(ev).toMatchObject({ id: 'WH-1', tipo: 'CHECKOUT.ORDER.APPROVED', pedido_id: pedido, ref_externa: 'ORD1' });
    const enviado = m.llamadas.find((c) => c.url.includes('verify-webhook-signature'))!.cuerpo as string;
    expect(enviado).toContain(`"webhook_event":${crudo}`); // los bytes firmados no se reserializan
    expect(JSON.parse(enviado)).toMatchObject({ webhook_id, transmission_id: 't1' });
    veredicto = 'FAILURE';
    await expect(m.p.verificar_webhook(cab, crudo, ahora)).rejects.toMatchObject({ code: 'firma_invalida' });
    await expect(m.p.verificar_webhook({ ...cab, 'paypal-transmission-sig': undefined }, crudo, ahora)).rejects.toMatchObject({ code: 'firma_invalida' });
    veredicto = 'SUCCESS';
    const otro = await m.p.verificar_webhook(cab, JSON.stringify({ id: 'WH-2', event_type: 'BILLING.PLAN.CREATED', resource: {} }), ahora);
    expect(otro).toBeNull();
    const disputa = await m.p.verificar_webhook(cab, JSON.stringify({ id: 'WH-3', event_type: 'CUSTOMER.DISPUTE.CREATED', resource: { disputed_transactions: [{ seller_transaction_id: 'CAP1' }] } }), ahora);
    expect(disputa).toMatchObject({ indirecto: 'CAP1', pedido_id: null });
  });

  test('consultar: la orden APROBADA que coincide se captura (idempotente) y se informa pagada; una que no coincide NO se captura', async () => {
    let capturas = 0;
    const m = montar({
      'GET /v2/checkout/orders/ORD1': () => ({ ...orden({ status: 'APPROVED' }, {}) }),
      'POST /v2/checkout/orders/ORD1/capture': () => { capturas++; return orden(); },
    });
    const r = await m.p.consultar('ORD1', { pedido_id: pedido, monto_minor: 99, moneda: 'USD' });
    expect(r).toMatchObject({ estado: 'pagado', monto_minor: 99, moneda: 'USD', pedido_id: pedido, ref_pago: 'CAP1' });
    expect(capturas).toBe(1);
    expect(m.llamadas.find((c) => c.url.endsWith('/capture'))!.cabeceras['paypal-request-id']).toBe(`cap-${pedido}`);
    for (const esperado of [{ pedido_id: randomUUID(), monto_minor: 99, moneda: 'USD' }, { pedido_id: pedido, monto_minor: 100, moneda: 'USD' }, { pedido_id: pedido, monto_minor: 99, moneda: 'EUR' }]) {
      const n = montar({ 'GET /v2/checkout/orders/ORD1': () => orden({ status: 'APPROVED' }, {}), 'POST /v2/checkout/orders/ORD1/capture': () => { capturas++; return orden(); } });
      const antes = capturas;
      expect(await n.p.consultar('ORD1', esperado)).toMatchObject({ estado: 'pendiente', inconsistente: true });
      expect(capturas).toBe(antes);
    }
  });

  test('consultar: estados de la captura (completada, pendiente, rechazada, reembolsada, parcial) y reversión avisada', async () => {
    const con = async (status: string, ev?: { id: string; tipo: string }) => {
      const m = montar({ 'GET /v2/checkout/orders/ORD1': () => orden({}, { captures: [{ id: 'CAP1', status, amount: { currency_code: 'USD', value: '0.99' } }] }) });
      return m.p.consultar('ORD1', { pedido_id: pedido, monto_minor: 99, moneda: 'USD' }, ev);
    };
    expect((await con('COMPLETED')).estado).toBe('pagado');
    expect((await con('PENDING')).estado).toBe('pendiente');
    expect((await con('DECLINED')).estado).toBe('fallido');
    expect((await con('REFUNDED')).estado).toBe('reembolsado');
    expect(await con('PARTIALLY_REFUNDED')).toMatchObject({ estado: 'pagado', parcial: true });
    expect((await con('COMPLETED', { id: 'e', tipo: 'PAYMENT.CAPTURE.REVERSED' })).estado).toBe('contracargo');
    expect((await con('COMPLETED', { id: 'e', tipo: 'PAYMENT.CAPTURE.COMPLETED' })).estado).toBe('pagado');
    const sin_captura = montar({ 'GET /v2/checkout/orders/ORD1': () => orden({ status: 'CREATED' }, {}) });
    expect((await sin_captura.p.consultar('ORD1', { pedido_id: pedido, monto_minor: 99, moneda: 'USD' })).estado).toBe('pendiente');
  });

  test('resolver_pedido: por custom_id, por la orden o por la captura de una disputa', async () => {
    const m = montar({ 'GET /v2/checkout/orders/ORD1': () => orden(), 'GET /v2/payments/captures/CAP1': () => ({ id: 'CAP1', custom_id: pedido }) });
    expect(await m.p.resolver_pedido({ id: 'e', tipo: 'x', pedido_id: pedido })).toBe(pedido);
    expect(await m.p.resolver_pedido({ id: 'e', tipo: 'x', ref_externa: 'ORD1' })).toBe(pedido);
    expect(await m.p.resolver_pedido({ id: 'e', tipo: 'x', indirecto: 'CAP1' })).toBe(pedido);
    expect(await m.p.resolver_pedido({ id: 'e', tipo: 'x' })).toBeNull();
  });
});

test.describe('configuración, secretos y cuerpo crudo', () => {
  test('todo apagado por defecto y sin claves no hay pasarelas configuradas', () => {
    const c = leer_config({});
    expect(c.activas).toBe(false);
    expect(c.ves.activo).toBe(false);
    expect(stripe_configurado(c)).toBe(false);
    expect(paypal_configurado(c)).toBe(false);
    expect(c.tasa.margen_pct).toBe(0);
    expect(c.tasa.max_edad_h).toBe(24);
    expect(c.ves.vigencia_min).toBe(15);
    expect(c.limites).toMatchObject({ dia_n: 3, dia_usd_cents: 5000, mes_usd_cents: 20_000, antiguedad_h: 24 });
    const falsas = { RECARGAS: 'on', STRIPE_ENABLED: 'on', STRIPE_SECRET_KEY: falso(), STRIPE_WEBHOOK_SECRET: falso(), PAYPAL_ENABLED: 'on', PAYPAL_CLIENT_ID: falso() };
    const d = leer_config(falsas);
    expect(stripe_configurado(d)).toBe(true);
    expect(paypal_configurado(d)).toBe(false); // faltan el secreto y el webhook
    expect(stripe_configurado(leer_config({ ...falsas, STRIPE_ENABLED: 'off' }))).toBe(false);
    expect(leer_config({ VES_COTIZACION_MIN: '9999' }).ves.vigencia_min).toBe(15); // valores absurdos vuelven al defecto
  });

  test('el secreto del dueño y del cron se comparan sin filtrar longitud y nunca sin secreto configurado', () => {
    const s = falso();
    expect(secreto_valido(`Bearer ${s}`, s)).toBe(true);
    expect(secreto_valido([`Bearer ${s}`], s)).toBe(true);
    for (const c of [undefined, '', s, `Bearer ${s}x`, `Bearer ${s.slice(1)}`, 'Bearer ', 'bearer', `Basic ${s}`]) expect(secreto_valido(c, s), String(c)).toBe(false);
    expect(secreto_valido(`Bearer ${s}`, null)).toBe(false);
    expect(secreto_valido('Bearer ', '')).toBe(false);
  });

  test('el cuerpo crudo se conserva tal cual y req.body se rehace; un JSON malo hace fallar body (400 en el handler)', async () => {
    const crudo = '{ "a" : 1,"b":"é" }';
    const req = Object.assign(new EventEmitter(), { method: 'POST', headers: {} }) as unknown as peticion_api;
    const listo = con_cuerpo_crudo(req);
    (req as unknown as EventEmitter).emit('data', Buffer.from(crudo.slice(0, 5)));
    (req as unknown as EventEmitter).emit('data', Buffer.from(crudo.slice(5)));
    (req as unknown as EventEmitter).emit('end');
    await listo;
    expect(req.rawBody).toBe(crudo);
    expect(req.body).toEqual({ a: 1, b: 'é' });
    const mala = Object.assign(new EventEmitter(), { method: 'POST', headers: {} }) as unknown as peticion_api;
    const l2 = con_cuerpo_crudo(mala);
    (mala as unknown as EventEmitter).emit('data', Buffer.from('{no json'));
    (mala as unknown as EventEmitter).emit('end');
    await l2;
    expect(mala.rawBody).toBe('{no json');
    expect(() => mala.body).toThrow();
    const get = { method: 'GET', headers: {} } as peticion_api;
    await con_cuerpo_crudo(get);
    expect(get.rawBody).toBeUndefined();
    const sin_flujo = { method: 'POST', headers: {}, body: { x: 1 } } as peticion_api;
    await con_cuerpo_crudo(sin_flujo);
    expect(sin_flujo.rawBody).toBeUndefined(); // ya interpretado: los webhooks fallan cerrado
  });
});

test.describe('función de Vercel', () => {
  test('recargas viven en api/artefactos/[accion].ts: bodyParser desactivado y acciones nuevas sin sesión = 401', async () => {
    process.env.SUPABASE_JWT_SECRET ??= falso();
    const modulo = await import('../../api/artefactos/[accion]');
    expect(modulo.config).toEqual({ api: { bodyParser: false } });
    const llamar = async (accion: string, metodo = 'GET') => {
      let estado = 0;
      const res = { status(c: number) { estado = c; return res; }, json: () => undefined, setHeader: () => undefined };
      await modulo.default({ method: metodo, headers: {}, query: { accion } }, res);
      return estado;
    };
    for (const a of ['recarga_paquetes', 'recarga_estado', 'recarga_recibos']) expect(await llamar(a), a).toBe(401);
    for (const a of ['recarga_crear', 'recarga_ves_referencia']) expect(await llamar(a, 'POST'), a).toBe(401);
    expect(await llamar('recarga_conciliar')).toBe(401); // sin CRON_SECRET
    expect(await llamar('recarga_ves_resolver', 'POST')).toBe(401);
    expect(await llamar('recarga_inexistente')).toBe(404);
  });
});
