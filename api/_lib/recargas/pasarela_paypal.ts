/**
 * PayPal (Orders v2) por REST con `fetch` (sin SDK): el comprador paga en la página de PayPal (flujo `payer-action`); este dominio
 * nunca ve datos de pago.
 *  - Aviso: se verifica llamando a `POST /v1/notifications/verify-webhook-signature` (el cuerpo crudo se inserta tal cual en la
 *    petición para no alterar los bytes firmados).
 *  - Estado real: se consulta la orden; si está APROBADA y coincide con lo esperado (importe, moneda y `custom_id` = pedido), el
 *    servidor la CAPTURA (idempotente con `PayPal-Request-Id`) y solo entonces se considera pagada si la captura está COMPLETED.
 *  - Google Pay con PayPal exige su SDK de JavaScript en el navegador: no se integra (ver RECARGAS_ACTIVACION.md).
 * Construido con la documentación pública de PayPal; no probado contra PayPal real.
 */
import { ApiError } from '../errores.js';
import type { consulta_pago, esperado_pago, evento_pasarela, pasarela } from './tipos.js';

export interface opciones_paypal {
  id: string;
  secreto: string;
  webhook_id: string;
  sandbox: boolean;
  fetch: typeof fetch;
  ahora(): number;
}

type json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const eventos_orden = new Set(['CHECKOUT.ORDER.APPROVED']);
const eventos_captura = new Set(['PAYMENT.CAPTURE.COMPLETED', 'PAYMENT.CAPTURE.DENIED', 'PAYMENT.CAPTURE.PENDING', 'PAYMENT.CAPTURE.REFUNDED', 'PAYMENT.CAPTURE.REVERSED']);
const eventos_disputa = new Set(['CUSTOMER.DISPUTE.CREATED', 'CUSTOMER.DISPUTE.RESOLVED']);
const eventos_reversion = new Set(['PAYMENT.CAPTURE.REVERSED', 'CUSTOMER.DISPUTE.CREATED']);

/** `0.99` ↔ 99 sin coma flotante. */
export const a_decimal = (minor: number): string => `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, '0')}`;
export function de_decimal(v: unknown): number | undefined {
  const m = typeof v === 'string' ? /^(\d{1,9})\.(\d{2})$/.exec(v) : null;
  return m ? Number(m[1]) * 100 + Number(m[2]) : undefined;
}

export function crear_pasarela_paypal(o: opciones_paypal): pasarela {
  const base = o.sandbox ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com';
  const falla = () => new ApiError('pasarela_error', 'La pasarela no respondió.');
  let token: { valor: string; vence: number } | null = null;

  async function pedir(ruta: string, init: { metodo: string; cuerpo?: string; tipo?: string; auth?: string; extra?: Record<string, string> }): Promise<{ ok: boolean; estado: number; json: json }> {
    try {
      const r = await o.fetch(`${base}${ruta}`, {
        method: init.metodo,
        headers: { authorization: init.auth ?? `Bearer ${await obtener_token()}`, ...(init.tipo ? { 'content-type': init.tipo } : {}), ...(init.extra ?? {}) },
        body: init.cuerpo,
        signal: AbortSignal.timeout(8000),
      });
      let j: json = {};
      try {
        j = (await r.json()) as json;
      } catch { /* cuerpo vacío */ }
      return { ok: r.ok, estado: r.status, json: j };
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw falla();
    }
  }

  async function obtener_token(): Promise<string> {
    if (token && token.vence > o.ahora() + 30_000) return token.valor;
    const r = await pedir('/v1/oauth2/token', {
      metodo: 'POST', cuerpo: 'grant_type=client_credentials', tipo: 'application/x-www-form-urlencoded',
      auth: `Basic ${Buffer.from(`${o.id}:${o.secreto}`).toString('base64')}`,
    });
    if (!r.ok || typeof r.json.access_token !== 'string') throw falla();
    token = { valor: r.json.access_token, vence: o.ahora() + Number(r.json.expires_in ?? 300) * 1000 };
    return token.valor;
  }

  const unidad = (orden: json): json => (Array.isArray(orden.purchase_units) ? orden.purchase_units[0] : null) ?? {};
  const captura = (orden: json): json | null => (Array.isArray(unidad(orden).payments?.captures) ? unidad(orden).payments.captures[0] : null) ?? null;

  function normalizar(orden: json, evento?: evento_pasarela): consulta_pago {
    const u = unidad(orden);
    const c = captura(orden);
    const monto = de_decimal((c ?? u).amount?.value);
    const datos = {
      monto_minor: monto,
      moneda: typeof (c ?? u).amount?.currency_code === 'string' ? (c ?? u).amount.currency_code.toUpperCase() : undefined,
      pedido_id: typeof u.custom_id === 'string' ? u.custom_id : undefined,
      ref_pago: c && typeof c.id === 'string' ? c.id : undefined,
    };
    if (c) {
      switch (c.status) {
        case 'COMPLETED':
          // Una reversión avisada por PayPal (firmada y verificada) sobre una captura de este pedido cuenta como contracargo.
          return { ...datos, estado: evento && eventos_reversion.has(evento.tipo) ? 'contracargo' : 'pagado' };
        case 'REFUNDED': return { ...datos, estado: 'reembolsado' };
        case 'PARTIALLY_REFUNDED': return { ...datos, estado: 'pagado', parcial: true };
        case 'REVERSED': return { ...datos, estado: 'contracargo' };
        case 'DECLINED': case 'FAILED': return { ...datos, estado: 'fallido' };
        default: return { ...datos, estado: 'pendiente' };
      }
    }
    return { ...datos, estado: orden.status === 'VOIDED' ? 'expirado' : 'pendiente' };
  }

  return {
    id: 'paypal',

    async crear_checkout(a) {
      const cuerpo = {
        intent: 'CAPTURE',
        purchase_units: [{
          reference_id: a.pedido_id.slice(0, 8),
          custom_id: a.pedido_id,
          description: `${a.anclas} Anclas`,
          amount: { currency_code: a.moneda, value: a_decimal(a.monto_minor) },
        }],
        payment_source: {
          paypal: {
            experience_context: { return_url: a.url_exito, cancel_url: a.url_cancelacion, user_action: 'PAY_NOW', shipping_preference: 'NO_SHIPPING' },
          },
        },
      };
      const r = await pedir('/v2/checkout/orders', { metodo: 'POST', cuerpo: JSON.stringify(cuerpo), tipo: 'application/json', extra: { 'paypal-request-id': a.pedido_id } });
      const enlaces: json[] = Array.isArray(r.json.links) ? r.json.links : [];
      const url = enlaces.find((l) => l.rel === 'payer-action' || l.rel === 'approve')?.href;
      if (!r.ok || typeof r.json.id !== 'string' || typeof url !== 'string' || !url.startsWith('https://')) throw falla();
      return { ref_externa: r.json.id, url };
    },

    async verificar_webhook(cabeceras, cuerpo_crudo): Promise<evento_pasarela | null> {
      const h = (n: string) => {
        const v = cabeceras[n];
        return Array.isArray(v) ? v[0] : v;
      };
      const campos = {
        auth_algo: h('paypal-auth-algo'), cert_url: h('paypal-cert-url'), transmission_id: h('paypal-transmission-id'),
        transmission_sig: h('paypal-transmission-sig'), transmission_time: h('paypal-transmission-time'),
      };
      if (Object.values(campos).some((v) => !v)) throw new ApiError('firma_invalida', 'Firma no válida.');
      let ev: json;
      try {
        ev = JSON.parse(cuerpo_crudo) as json;
      } catch {
        throw new ApiError('invalid_request', 'Cuerpo no válido.');
      }
      // El cuerpo crudo va tal cual dentro de la petición de verificación (no se vuelve a serializar).
      const peticion = `{${Object.entries(campos).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',')},"webhook_id":${JSON.stringify(o.webhook_id)},"webhook_event":${cuerpo_crudo}}`;
      const r = await pedir('/v1/notifications/verify-webhook-signature', { metodo: 'POST', cuerpo: peticion, tipo: 'application/json' });
      if (!r.ok || r.json.verification_status !== 'SUCCESS') throw new ApiError('firma_invalida', 'Firma no válida.');
      if (typeof ev.id !== 'string' || typeof ev.event_type !== 'string') throw new ApiError('invalid_request', 'Cuerpo no válido.');
      const res = (ev.resource ?? {}) as json;
      if (eventos_orden.has(ev.event_type)) {
        const ped = unidad(res).custom_id;
        return { id: ev.id, tipo: ev.event_type, pedido_id: typeof ped === 'string' ? ped : null, ref_externa: typeof res.id === 'string' ? res.id : null };
      }
      if (eventos_captura.has(ev.event_type)) {
        const orden = res.supplementary_data?.related_ids?.order_id;
        return { id: ev.id, tipo: ev.event_type, pedido_id: typeof res.custom_id === 'string' ? res.custom_id : null, ref_externa: typeof orden === 'string' ? orden : null };
      }
      if (eventos_disputa.has(ev.event_type)) {
        const cap = res.disputed_transactions?.[0]?.seller_transaction_id;
        return { id: ev.id, tipo: ev.event_type, pedido_id: null, indirecto: typeof cap === 'string' ? cap : null };
      }
      return null;
    },

    async resolver_pedido(evento) {
      if (evento.pedido_id) return evento.pedido_id;
      if (evento.ref_externa) {
        const r = await pedir(`/v2/checkout/orders/${encodeURIComponent(evento.ref_externa)}`, { metodo: 'GET' });
        const ped = r.ok ? unidad(r.json).custom_id : null;
        if (typeof ped === 'string') return ped;
      }
      if (typeof evento.indirecto === 'string') {
        const r = await pedir(`/v2/payments/captures/${encodeURIComponent(evento.indirecto)}`, { metodo: 'GET' });
        const ped = r.ok ? r.json.custom_id : null;
        if (typeof ped === 'string') return ped;
      }
      return null;
    },

    async consultar(ref_externa, esperado: esperado_pago, evento): Promise<consulta_pago> {
      const ruta = `/v2/checkout/orders/${encodeURIComponent(ref_externa)}`;
      let r = await pedir(ruta, { metodo: 'GET' });
      if (!r.ok) throw falla();
      let orden = r.json;
      if (orden.status === 'APPROVED') {
        const u = unidad(orden);
        const coincide = u.custom_id === esperado.pedido_id && u.amount?.currency_code === esperado.moneda && de_decimal(u.amount?.value) === esperado.monto_minor;
        if (!coincide) return { estado: 'pendiente', inconsistente: true };
        r = await pedir(`${ruta}/capture`, { metodo: 'POST', cuerpo: '{}', tipo: 'application/json', extra: { 'paypal-request-id': `cap-${esperado.pedido_id}` } });
        if (r.ok) orden = r.json;
        else {
          // Ya capturada por otra llamada: se vuelve a leer la orden.
          const otra = await pedir(ruta, { metodo: 'GET' });
          if (!otra.ok) throw falla();
          orden = otra.json;
        }
      }
      return normalizar(orden, evento);
    },
  };
}
