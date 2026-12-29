/**
 * Pasarela SIMULADA para pruebas (nunca se enlaza en `deps_reales.ts`): guarda los pagos en memoria, firma sus avisos con HMAC y
 * deja a la prueba provocar cada escenario de seguridad (pago, importe o moneda alterados, reembolso, contracargo, expiración,
 * fallo, avisos duplicados o fuera de orden). La firma usa un secreto que la prueba genera al vuelo.
 */
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { ApiError } from '../errores.js';
import type { consulta_pago, esperado_pago, evento_pasarela, pasarela } from './tipos.js';

interface pago_sim {
  ref: string;
  pedido_id: string;
  monto_minor: number;
  moneda: string;
  estado: consulta_pago['estado'];
  parcial: boolean;
  /** Lo que la pasarela «cobró» de verdad; puede diferir de lo pedido para simular un importe alterado. */
  cobrado_minor: number;
  cobrado_moneda: string;
  pedido_en_pasarela: string;
}

export function crear_pasarela_simulada(secreto: string) {
  const pagos = new Map<string, pago_sim>();
  const control = { consultas: 0, creados: 0, falla_crear: false, falla_consulta: false };

  const firmar = (cuerpo: string) => createHmac('sha256', secreto).update(cuerpo).digest('hex');

  const pasarela_sim: pasarela = {
    id: 'simulada',
    async crear_checkout(a) {
      if (control.falla_crear) throw new ApiError('pasarela_error', 'La pasarela no respondió.');
      control.creados++;
      const ref = `sim_${randomUUID()}`;
      pagos.set(ref, {
        ref, pedido_id: a.pedido_id, monto_minor: a.monto_minor, moneda: a.moneda, estado: 'pendiente', parcial: false,
        cobrado_minor: a.monto_minor, cobrado_moneda: a.moneda, pedido_en_pasarela: a.pedido_id,
      });
      return { ref_externa: ref, url: `https://pasarela.invalid/pagar/${ref}` };
    },
    async verificar_webhook(cabeceras, cuerpo_crudo) {
      const f = cabeceras['x-sim-firma'];
      const firma = Array.isArray(f) ? f[0] : f;
      const esperada = Buffer.from(firmar(cuerpo_crudo), 'hex');
      const recibida = typeof firma === 'string' && /^[0-9a-f]{64}$/.test(firma) ? Buffer.from(firma, 'hex') : null;
      if (!recibida || !timingSafeEqual(esperada, recibida)) throw new ApiError('firma_invalida', 'Firma no válida.');
      const ev = JSON.parse(cuerpo_crudo) as { id: string; tipo: string; ref: string | null; pedido?: string | null };
      if (ev.tipo === 'ignorado') return null;
      return { id: ev.id, tipo: ev.tipo, pedido_id: ev.pedido ?? null, ref_externa: ev.ref } satisfies evento_pasarela;
    },
    async resolver_pedido(evento) {
      if (evento.pedido_id) return evento.pedido_id;
      return evento.ref_externa ? pagos.get(evento.ref_externa)?.pedido_en_pasarela ?? null : null;
    },
    async consultar(ref, esperado: esperado_pago) {
      control.consultas++;
      if (control.falla_consulta) throw new ApiError('pasarela_error', 'La pasarela no respondió.');
      const p = pagos.get(ref);
      if (!p) throw new ApiError('pasarela_error', 'La pasarela no respondió.');
      void esperado;
      return { estado: p.estado, monto_minor: p.cobrado_minor, moneda: p.cobrado_moneda, pedido_id: p.pedido_en_pasarela, ref_pago: `pago_${p.ref}`, parcial: p.parcial || undefined };
    },
    async listar_recientes() {
      return [...pagos.values()].map((p) => ({ pedido_id: p.pedido_en_pasarela, ref_externa: p.ref, estado: p.estado }));
    },
  };

  const cambiar = (ref: string, f: (p: pago_sim) => void) => {
    const p = pagos.get(ref);
    if (!p) throw new Error('pago_inexistente');
    f(p);
  };

  return {
    pasarela: pasarela_sim,
    control,
    pagos,
    // Escenarios.
    pagar: (ref: string, alterar: { monto_minor?: number; moneda?: string; pedido?: string } = {}) =>
      cambiar(ref, (p) => {
        p.estado = 'pagado';
        if (alterar.monto_minor !== undefined) p.cobrado_minor = alterar.monto_minor;
        if (alterar.moneda !== undefined) p.cobrado_moneda = alterar.moneda;
        if (alterar.pedido !== undefined) p.pedido_en_pasarela = alterar.pedido;
      }),
    reembolsar: (ref: string) => cambiar(ref, (p) => (p.estado = 'reembolsado')),
    reembolso_parcial: (ref: string) => cambiar(ref, (p) => { p.estado = 'pagado'; p.parcial = true; }),
    contracargo: (ref: string) => cambiar(ref, (p) => (p.estado = 'contracargo')),
    expirar: (ref: string) => cambiar(ref, (p) => (p.estado = 'expirado')),
    fallar: (ref: string) => cambiar(ref, (p) => (p.estado = 'fallido')),
    /** Aviso firmado listo para enviar al webhook. */
    evento(tipo: string, ref: string | null, opciones: { id?: string; pedido?: string | null; firma?: string } = {}): { cabeceras: Record<string, string>; cuerpo: string } {
      const cuerpo = JSON.stringify({ id: opciones.id ?? `evt_${randomUUID()}`, tipo, ref, pedido: opciones.pedido === undefined ? (ref ? pagos.get(ref)?.pedido_id ?? null : null) : opciones.pedido });
      return { cabeceras: { 'x-sim-firma': opciones.firma ?? firmar(cuerpo) }, cuerpo };
    },
  };
}

export type pasarela_simulada = ReturnType<typeof crear_pasarela_simulada>;
