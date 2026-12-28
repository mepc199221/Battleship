/**
 * Stripe por REST con `fetch` (sin SDK): Checkout ALOJADO (los datos de tarjeta nunca tocan este dominio; Google Pay y Apple Pay
 * aparecen en esa página alojada cuando la cuenta de Stripe los tiene habilitados, sin integrar nada en el navegador).
 *  - Aviso: firma `Stripe-Signature` (HMAC-SHA-256 de `t.cuerpo_crudo`, tolerancia de tiempo, comparación en tiempo constante).
 *  - El aviso solo indica a qué pedido se refiere: el estado, el importe y la moneda se LEEN de la API con la clave del servidor.
 * Construido con la documentación pública de Stripe; no probado contra Stripe real (ver docs/artefactos/RECARGAS_ACTIVACION.md).
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ApiError } from '../errores.js';
import type { consulta_pago, esperado_pago, evento_pasarela, pasarela } from './tipos.js';

export const tolerancia_firma_s = 300;

/** Verifica la cabecera `Stripe-Signature` sobre el cuerpo crudo. */
export function verificar_firma_stripe(cuerpo: string, cabecera: string | undefined, secreto: string, ahora_ms: number, tolerancia_s = tolerancia_firma_s): boolean {
  if (!cabecera || !secreto) return false;
  let t: string | null = null;
  const firmas: string[] = [];
  for (const parte of cabecera.split(',')) {
    const i = parte.indexOf('=');
    if (i < 0) continue;
    const k = parte.slice(0, i).trim();
    const v = parte.slice(i + 1).trim();
    if (k === 't' && t === null) t = v;
    else if (k === 'v1') firmas.push(v);
  }
  if (!t || !/^\d{1,12}$/.test(t) || firmas.length === 0) return false;
  if (Math.abs(ahora_ms / 1000 - Number(t)) > tolerancia_s) return false;
  const esperada = createHmac('sha256', secreto).update(`${t}.${cuerpo}`, 'utf8').digest();
  return firmas.some((f) => {
    if (!/^[0-9a-f]{64}$/i.test(f)) return false;
    return timingSafeEqual(esperada, Buffer.from(f, 'hex'));
  });
}

export interface opciones_stripe {
  clave: string;
  secreto_webhook: string;
  fetch: typeof fetch;
  base?: string;
}

const tipos_sesion = new Set(['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'checkout.session.expired']);
const tipos_cargo = new Set(['charge.refunded', 'charge.dispute.created', 'charge.dispute.closed', 'charge.dispute.funds_withdrawn', 'charge.dispute.funds_reinstated']);

/** Parámetros anidados al estilo de Stripe: `a[b][0]=c`. */
function codificar(obj: Record<string, unknown>, prefijo = '', salida = new URLSearchParams()): URLSearchParams {
  for (const [k, v] of Object.entries(obj)) {
    const nombre = prefijo ? `${prefijo}[${k}]` : k;
    if (v === undefined || v === null) continue;
    if (Array.isArray(v)) v.forEach((x, i) => (typeof x === 'object' ? codificar(x as Record<string, unknown>, `${nombre}[${i}]`, salida) : salida.append(`${nombre}[${i}]`, String(x))));
    else if (typeof v === 'object') codificar(v as Record<string, unknown>, nombre, salida);
    else salida.append(nombre, String(v));
  }
  return salida;
}

type json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export function crear_pasarela_stripe(o: opciones_stripe): pasarela {
  const base = o.base ?? 'https://api.stripe.com';
  const falla = () => new ApiError('pasarela_error', 'La pasarela no respondió.');

  async function api(metodo: 'GET' | 'POST', ruta: string, cuerpo?: Record<string, unknown>, idem?: string): Promise<json> {
    let r: Response;
    try {
      r = await o.fetch(`${base}${ruta}`, {
        method: metodo,
        headers: {
          authorization: `Bearer ${o.clave}`,
          ...(cuerpo ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
          ...(idem ? { 'idempotency-key': idem } : {}),
        },
        body: cuerpo ? codificar(cuerpo).toString() : undefined,
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw falla();
    }
    if (!r.ok) throw falla(); // el cuerpo de error de la pasarela no se propaga (puede traer datos)
    return (await r.json()) as json;
  }

  return {
    id: 'stripe',

    async crear_checkout(a) {
      const s = await api('POST', '/v1/checkout/sessions', {
        mode: 'payment',
        client_reference_id: a.pedido_id,
        success_url: a.url_exito,
        cancel_url: a.url_cancelacion,
        expires_at: Math.floor(a.expira_ms / 1000),
        metadata: { pedido: a.pedido_id },
        payment_intent_data: { metadata: { pedido: a.pedido_id } },
        line_items: [{ quantity: 1, price_data: { currency: a.moneda.toLowerCase(), unit_amount: a.monto_minor, product_data: { name: `${a.anclas} Anclas` } } }],
      }, a.pedido_id);
      if (typeof s.id !== 'string' || typeof s.url !== 'string' || !s.url.startsWith('https://')) throw falla();
      return { ref_externa: s.id, url: s.url };
    },

    async verificar_webhook(cabeceras, cuerpo_crudo, ahora_ms): Promise<evento_pasarela | null> {
      const c = cabeceras['stripe-signature'];
      if (!verificar_firma_stripe(cuerpo_crudo, Array.isArray(c) ? c[0] : c, o.secreto_webhook, ahora_ms)) throw new ApiError('firma_invalida', 'Firma no válida.');
      let ev: json;
      try {
        ev = JSON.parse(cuerpo_crudo) as json;
      } catch {
        throw new ApiError('invalid_request', 'Cuerpo no válido.');
      }
      if (typeof ev.id !== 'string' || typeof ev.type !== 'string') throw new ApiError('invalid_request', 'Cuerpo no válido.');
      const obj = (ev.data?.object ?? {}) as json;
      if (tipos_sesion.has(ev.type)) {
        const ped = obj.client_reference_id ?? obj.metadata?.pedido ?? null;
        return { id: ev.id, tipo: ev.type, pedido_id: typeof ped === 'string' ? ped : null, ref_externa: typeof obj.id === 'string' ? obj.id : null };
      }
      if (tipos_cargo.has(ev.type)) {
        const pi = typeof obj.payment_intent === 'string' ? obj.payment_intent : null;
        const ped = obj.metadata?.pedido;
        return { id: ev.id, tipo: ev.type, pedido_id: typeof ped === 'string' ? ped : null, indirecto: pi };
      }
      return null; // otro tipo de evento: se confirma (200) sin hacer nada
    },

    async resolver_pedido(evento) {
      if (evento.pedido_id) return evento.pedido_id;
      if (typeof evento.indirecto !== 'string') return null;
      const pi = await api('GET', `/v1/payment_intents/${encodeURIComponent(evento.indirecto)}`);
      return typeof pi.metadata?.pedido === 'string' ? pi.metadata.pedido : null;
    },

    async consultar(ref_externa, esperado: esperado_pago): Promise<consulta_pago> {
      void esperado;
      const q = new URLSearchParams();
      q.append('expand[]', 'payment_intent.latest_charge.dispute');
      const s = await api('GET', `/v1/checkout/sessions/${encodeURIComponent(ref_externa)}?${q.toString()}`);
      const pi = (typeof s.payment_intent === 'object' && s.payment_intent) || null;
      const cargo = (pi && typeof pi.latest_charge === 'object' && pi.latest_charge) || null;
      const base_c = {
        monto_minor: typeof s.amount_total === 'number' ? s.amount_total : undefined,
        moneda: typeof s.currency === 'string' ? s.currency.toUpperCase() : undefined,
        pedido_id: typeof s.client_reference_id === 'string' ? s.client_reference_id : undefined,
        ref_pago: pi && typeof pi.id === 'string' ? pi.id : undefined,
      };
      if (s.payment_status === 'paid') {
        const disputa = cargo && typeof cargo.dispute === 'object' && cargo.dispute ? (cargo.dispute as json) : null;
        // Un aviso previo (`warning_*`) no retira fondos; una disputa ganada devuelve el dinero.
        if (disputa && typeof disputa.status === 'string' && disputa.status !== 'won' && !disputa.status.startsWith('warning')) return { ...base_c, estado: 'contracargo' };
        if (cargo?.refunded === true) return { ...base_c, estado: 'reembolsado' };
        if (cargo && typeof cargo.amount_refunded === 'number' && cargo.amount_refunded > 0) return { ...base_c, estado: 'pagado', parcial: true };
        return { ...base_c, estado: 'pagado' };
      }
      if (s.status === 'expired') return { ...base_c, estado: 'expirado' };
      if (s.status === 'complete' && pi?.status === 'requires_payment_method') return { ...base_c, estado: 'fallido' };
      return { ...base_c, estado: 'pendiente' };
    },

    async listar_recientes(desde_ms) {
      const r = await api('GET', `/v1/checkout/sessions?limit=100&created[gte]=${Math.floor(desde_ms / 1000)}`);
      const datos: json[] = Array.isArray(r.data) ? r.data : [];
      return datos.map((s) => ({
        pedido_id: typeof s.client_reference_id === 'string' ? s.client_reference_id : null,
        ref_externa: String(s.id),
        estado: (s.payment_status === 'paid' ? 'pagado' : s.status === 'expired' ? 'expirado' : 'pendiente') as consulta_pago['estado'],
      }));
    },
  };
}
