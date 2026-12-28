/** Adaptador del puerto `almacen_recargas` sobre las funciones SQL de `0015_recargas.sql` (RPC con service_role). */
import type { rpc_artefactos } from '../artefactos/almacen_rpc.js';
import type { almacen_recargas, fila_pedido, fila_reciente, paquete_recarga, resultado_cas } from './tipos.js';

const iso = (ms: number) => new Date(ms).toISOString();

/** Un conflicto de versión dentro de una función SQL llega como excepción 40001: se trata como «relee y reintenta». */
const es_conflicto = (e: unknown): boolean => {
  const m = e as { code?: string; message?: string; details?: string } | null;
  return m?.code === '40001' || /conflicto de versi|40001/.test(`${m?.message ?? ''} ${m?.details ?? ''}`);
};

export function almacen_recargas_por_rpc(rpc: rpc_artefactos): almacen_recargas {
  const cas = async (f: () => Promise<unknown>): Promise<resultado_cas> => {
    try {
      return (await f()) as resultado_cas;
    } catch (e) {
      if (es_conflicto(e)) return { conflicto: true };
      throw e;
    }
  };
  return {
    async leer_paquetes() {
      return (((await rpc('rec_leer_paquetes', {})) ?? []) as paquete_recarga[]);
    },
    async leer_pedido(id) {
      return ((await rpc('rec_leer_pedido', { p_pedido: id })) ?? null) as fila_pedido | null;
    },
    async leer_recientes(user_id, desde_ms, limite) {
      return ((await rpc('rec_leer_recientes', { p_user: user_id, p_desde: iso(desde_ms), p_limit: limite })) ?? []) as fila_reciente[];
    },
    async leer_por_estado(estado, limite) {
      return ((await rpc('rec_pedidos_por_estado', { p_estado: estado, p_limit: limite })) ?? []) as (fila_reciente & { user_id: string })[];
    },
    async leer_para_conciliar(desde_ms, desde_pagados_ms, limite) {
      return ((await rpc('rec_pedidos_para_conciliar', { p_desde: iso(desde_ms), p_desde_pagados: iso(desde_pagados_ms), p_limit: limite })) ?? []) as never;
    },
    async tiene_terminos(user_id, version) {
      return (await rpc('rec_tiene_terminos', { p_user: user_id, p_terminos: version })) === true;
    },
    async aceptar_terminos(user_id, version) {
      await rpc('rec_aceptar_terminos', { p_user: user_id, p_terminos: version });
    },
    async antiguedad_h(user_id) {
      return Number(await rpc('rec_antiguedad_h', { p_user: user_id }));
    },
    async crear_pedido(a) {
      return (await rpc('rec_crear_pedido', {
        p_id: a.id, p_user: a.user_id, p_metodo: a.metodo, p_idem_idx: a.idem_idx, p_expira: iso(a.expira_ms), p_detalle_cif: a.detalle_cifrado, p_creado: iso(a.creado_ms),
      })) as { ok: true; id: string } | { replay: true; id: string };
    },
    async actualizar_detalle(a) {
      return (await rpc('rec_actualizar_detalle', { p_pedido: a.id, p_user: a.user_id, p_detalle_cif: a.detalle_cifrado, p_ref_idx: a.ref_idx })) === true;
    },
    async cambiar_estado(id, a, desde) {
      return (await rpc('rec_cambiar_estado', { p_pedido: id, p_a: a, p_estados: desde })) === true;
    },
    async marcar_revision(id, tipo) {
      await rpc('rec_marcar_revision', { p_pedido: id, p_tipo: tipo });
    },
    async alerta(tipo, id) {
      await rpc('rec_alerta', { p_tipo: tipo, p_pedido: id });
    },
    async expirar(ahora_ms) {
      return Number(await rpc('rec_expirar', { p_ahora: iso(ahora_ms) }));
    },
    async ves_enviar_ref(a) {
      return (await rpc('rec_ves_enviar_ref', {
        p_pedido: a.id, p_user: a.user_id, p_ref_idx: a.ref_idx, p_detalle_cif: a.detalle_cifrado, p_expira: iso(a.expira_ms), p_estados: a.desde,
      })) as { ok: true } | { error: string };
    },
    pagar: (a) =>
      cas(() => rpc('rec_pagar', { p_pedido: a.id, p_estados: a.desde, p_version: a.version, p_saldo_cif: a.saldo_cifrado, p_asiento: a.asiento, p_pago_idx: a.pago_idx, p_detalle_cif: a.detalle_cifrado })),
    revertir: (a) =>
      cas(() => rpc('rec_revertir', { p_pedido: a.id, p_nuevo_estado: a.nuevo, p_version: a.version, p_saldo_cif: a.saldo_cifrado, p_asiento: a.asiento, p_detalle_cif: a.detalle_cifrado })),
    async evento_existe(user_id, evento_idx) {
      return (await rpc('rec_evento_existe', { p_user: user_id, p_evento_idx: evento_idx })) === true;
    },
    async registrar_evento(a) {
      return (await rpc('rec_registrar_evento', { p_pedido: a.id, p_user: a.user_id, p_tipo: a.tipo, p_evento_idx: a.evento_idx })) === true;
    },
    async asiento_existe(user_id, reason, ref_idx) {
      return (await rpc('rec_asiento_existe', { p_user: user_id, p_reason: reason, p_ref_idx: ref_idx })) === true;
    },
    async tasa_ultima() {
      const r = (await rpc('rec_tasa_ultima', {})) as { tasa_micro: number; fuente: 'proveedor' | 'manual'; creada_at: string } | null;
      return r ? { tasa_micro: Number(r.tasa_micro), fuente: r.fuente, creada_ms: Date.parse(r.creada_at) } : null;
    },
    async tasa_guardar(tasa_micro, fuente) {
      await rpc('rec_tasa_guardar', { p_tasa_micro: tasa_micro, p_fuente: fuente });
    },
  };
}
