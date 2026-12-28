/** Adaptador del puerto `almacen_artefactos` sobre las funciones SQL de `0012_artefactos.sql` (RPC con service_role). */
import type { almacen_artefactos, fila_catalogo, fila_libro, registro_partida_sala, resultado_compra } from './tipos.js';

export type rpc_artefactos = (funcion: string, args: Record<string, unknown>) => Promise<unknown>;

/** Un conflicto de versión dentro de una función SQL llega como excepción 40001: se trata como «relee y reintenta». */
const es_conflicto = (e: unknown): boolean => {
  const m = e as { code?: string; message?: string; details?: string } | null;
  return m?.code === '40001' || /conflicto de versi|40001/.test(`${m?.message ?? ''} ${m?.details ?? ''}`);
};

export function almacen_artefactos_por_rpc(rpc: rpc_artefactos): almacen_artefactos {
  return {
    async leer_monedero(user_id) {
      const r = (await rpc('art_leer_monedero', { p_user: user_id })) as { version: number; saldo_cifrado: string | null };
      return { version: r.version, saldo_cifrado: r.saldo_cifrado ?? null };
    },
    async leer_catalogo() {
      return ((await rpc('art_leer_catalogo', {})) ?? []) as fila_catalogo[];
    },
    async leer_inventario(user_id) {
      const r = (await rpc('art_leer_inventario', { p_user: user_id })) as { items?: { item_id: string; qty: number }[]; equipment?: Record<string, string> };
      return { items: r.items ?? [], equipment: r.equipment ?? {} };
    },
    async leer_historial(user_id, antes, limite) {
      return ((await rpc('art_leer_historial', { p_user: user_id, p_antes: antes, p_limit: limite })) ?? []) as fila_libro[];
    },
    async leer_compra(user_id, idem_idx) {
      return ((await rpc('art_leer_compra', { p_user: user_id, p_idem_idx: idem_idx })) ?? null) as { item_id: string; qty: number; detalle_cifrado: string } | null;
    },
    async contar_compras(user_id, desde_ms) {
      return Number(await rpc('art_contar_compras', { p_user: user_id, p_desde: new Date(desde_ms).toISOString() }));
    },
    async comprar(a) {
      try {
        return (await rpc('art_comprar', {
          p_user: a.user_id, p_item: a.item_id, p_qty: a.qty, p_version: a.version, p_saldo_cif: a.saldo_cifrado,
          p_asiento: a.asiento, p_idem_idx: a.idem_idx, p_detalle_cif: a.detalle_cifrado,
        })) as resultado_compra;
      } catch (e) {
        if (es_conflicto(e)) return { conflicto: true };
        throw e;
      }
    },
    async acreditar(a) {
      try {
        return (await rpc('art_acreditar', { p_user: a.user_id, p_version: a.version, p_saldo_cif: a.saldo_cifrado, p_asientos: a.asientos, p_dia: a.dia })) as
          { ok: true } | { conflicto: true } | { duplicado: true };
      } catch (e) {
        if (es_conflicto(e)) return { conflicto: true };
        throw e;
      }
    },
    async leer_partidas_sala(user_id, antes, limite) {
      const r = (await rpc('rooms_historial_artefactos', { p_user: user_id, p_before_ms: antes?.antes_ms ?? null, p_before_room: antes?.antes_sala ?? null, p_limit: limite })) as
        { records?: registro_partida_sala[]; nicknames?: Record<string, string> } | null;
      return { records: r?.records ?? [], nicknames: r?.nicknames ?? {} };
    },
    async equipar(user_id, slot, item_id) {
      return (await rpc('art_equipar', { p_user: user_id, p_slot: slot, p_item: item_id })) as { ok: true } | { error: string };
    },
  };
}
