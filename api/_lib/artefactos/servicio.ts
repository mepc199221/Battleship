/**
 * Artefactos (Fase 1): catálogo, inventario, saldo, compra idempotente, equipar, bonificación diaria e historial.
 * Identidad solo del JWT. Precios y saldo siempre del servidor. El saldo vive CIFRADO en la base: aquí se descifra, se calcula y se
 * escribe con control optimista (versión): si otra operación cambió el monedero entre medias, la base responde `conflicto` y se
 * relee y reintenta; nunca hay doble gasto. Los registros no incluyen ids, saldos ni importes.
 */
import { calcular_bonificacion, calcular_premio_vigente, dia_utc, tope_diario_anclas, type entrada_premio } from '../../../src/engine/artefactos/catalogo.js';
import { ApiError } from '../errores.js';
import { crear_handler } from '../handler.js';
import type { cripto_artefactos, estado_monedero } from './cripto.js';
import { estado_vacio } from './cripto.js';
import type { almacen_artefactos, asiento_sql, pago_preparado } from './tipos.js';
import { leer_compra, leer_cursor, leer_cursor_partidas, leer_equipar, leer_filtros, leer_vacio } from './validar.js';

export const limite_compras_minuto = 20;
export const pagina_historial = 20;
export const max_reintentos_cas = 6;

export interface dependencias_artefactos {
  almacen: almacen_artefactos;
  cripto: cripto_artefactos;
  ahora(): number;
}

/** Lee y descifra el estado del monedero (vacío si no existe) y pasa a «hoy» los contadores diarios. */
export async function cargar_estado(deps: dependencias_artefactos, user_id: string): Promise<{ version: number; estado: estado_monedero }> {
  const hoy = dia_utc(deps.ahora());
  const m = await deps.almacen.leer_monedero(user_id);
  if (m.version === 0 || !m.saldo_cifrado) return { version: 0, estado: estado_vacio(hoy) };
  const e = deps.cripto.abrir_estado(user_id, m.saldo_cifrado);
  return { version: m.version, estado: e.d === hoy ? e : { ...e, d: hoy, g: 0, r: 0 } };
}

const reintentos_agotados = () => new ApiError('conflict', 'Inténtalo de nuevo.');

/** Premio de una partida de historia ya cifrado y listo para la transacción de cierre (`null` si no hay nada que pagar). */
export interface datos_premio extends Omit<entrada_premio, 'ganado_hoy' | 'repeticion_hoy'> {
  run_id: string;
  country: string;
}

export async function preparar_premio(deps: dependencias_artefactos, user_id: string, d: datos_premio): Promise<pago_preparado> {
  const { version, estado } = await cargar_estado(deps, user_id);
  const p = calcular_premio_vigente({ nivel: d.nivel, estrellas: d.estrellas, completada: d.completada, estrellas_previas: d.estrellas_previas, ganado_hoy: estado.g, repeticion_hoy: estado.r }, process.env.ANCLAS_POR_JUGAR === 'on');
  if (p.asientos.length === 0) return { version, saldo_cifrado: '', asientos: [], ganados: 0, tope_diario: p.tope_diario, balance: estado.s };
  let saldo = estado.s;
  const asientos: asiento_sql[] = [];
  let rep = 0;
  for (const a of p.asientos) {
    saldo += a.importe;
    if (a.reason === 'historia_repeticion') rep += a.importe;
    const ref = a.reason === 'historia_conquista' ? `hc:${d.country}` : a.reason === 'historia_estrella' ? `he:${d.run_id}` : `hr:${d.run_id}`;
    asientos.push({
      origen: 'ganada', reason: a.reason, ref_idx: deps.cripto.indice_ref(user_id, ref),
      importe_cifrado: deps.cripto.sellar_importe(user_id, a.importe), saldo_cifrado: deps.cripto.sellar_importe(user_id, saldo),
    });
  }
  const nuevo: estado_monedero = { ...estado, s: saldo, g: estado.g + p.total, r: estado.r + rep };
  return { version, saldo_cifrado: deps.cripto.sellar_estado(user_id, nuevo), asientos, ganados: p.total, tope_diario: p.tope_diario, balance: saldo };
}

export function crear_handlers_artefactos(deps: dependencias_artefactos) {
  const { almacen, cripto } = deps;
  const codigos_sql = new Set(['item_not_found', 'item_unavailable', 'max_stock_reached', 'already_owned', 'slot_mismatch', 'not_owned', 'invalid_request']);
  const error_sql = (code: string) => new ApiError(codigos_sql.has(code) ? code : 'internal_error', 'No se pudo completar.');

  return {
    /** GET catalogo → { items } */
    catalogo: crear_handler({
      metodos: ['GET'],
      async ejecutar(ctx) {
        const f = leer_filtros(ctx.query);
        const [filas, inv] = await Promise.all([almacen.leer_catalogo(), almacen.leer_inventario(ctx.user_id)]);
        const tengo = new Map(inv.items.map((i) => [i.item_id, i.qty]));
        const equipados = new Set(Object.values(inv.equipment));
        const items = filas
          .filter((i) => i.active && (!f.kind || i.kind === f.kind) && (!f.mode || i.modes.includes(f.mode as never)) && (!f.rarity || i.rarity === f.rarity))
          .map((i) => {
            const owned = tengo.get(i.id) ?? 0;
            return {
              id: i.id, kind: i.kind, rarity: i.rarity, price: i.price, modes: i.modes, permanent: i.permanent, max_stock: i.max_stock,
              slots: i.slots, owned, equipped: equipados.has(i.id), available: i.permanent ? owned < 1 : owned < i.max_stock,
            };
          });
        return { items };
      },
    }),

    /** GET inventario → { items, equipment } */
    inventario: crear_handler({
      metodos: ['GET'],
      async ejecutar(ctx) {
        leer_vacio(undefined);
        const inv = await almacen.leer_inventario(ctx.user_id);
        return {
          items: inv.items,
          equipment: { casco: inv.equipment.casco ?? null, estela: inv.equipment.estela ?? null, hundimiento: inv.equipment.hundimiento ?? null },
        };
      },
    }),

    /** GET saldo → { balance, earned_today, daily_cap, streak, can_claim } */
    saldo: crear_handler({
      metodos: ['GET'],
      async ejecutar(ctx) {
        const { estado } = await cargar_estado(deps, ctx.user_id);
        const hoy = dia_utc(deps.ahora());
        return { balance: estado.s, earned_today: estado.g, daily_cap: tope_diario_anclas, streak: estado.k, can_claim: calcular_bonificacion(estado.u, estado.k, hoy).puede };
      },
    }),

    /** POST comprar { item_id, qty, idem_key } → { ok, item_id, qty, total, balance, owned, replay } */
    comprar: crear_handler({
      metodos: ['POST'],
      async ejecutar(ctx) {
        const { item_id, qty, idem_key } = leer_compra(ctx.body);
        const ahora = deps.ahora();
        if ((await almacen.contar_compras(ctx.user_id, ahora - 60_000)) >= limite_compras_minuto) {
          const e = new ApiError('rate_limited', 'Demasiadas compras. Inténtalo en un momento.');
          e.retry_after_s = 30;
          throw e;
        }
        const idem_idx = cripto.indice_idem(ctx.user_id, idem_key);
        for (let i = 0; i < max_reintentos_cas; i++) {
          // Repetición de una compra ya hecha: se devuelve su resultado sin cobrar (aunque el saldo ya no alcance).
          const previa = await almacen.leer_compra(ctx.user_id, idem_idx);
          if (previa) {
            const { estado } = await cargar_estado(deps, ctx.user_id);
            const inv = await almacen.leer_inventario(ctx.user_id);
            const total = cripto.abrir_detalle<{ total: number }>(ctx.user_id, previa.detalle_cifrado).total;
            return { ok: true, item_id: previa.item_id, qty: previa.qty, total, balance: estado.s, owned: inv.items.find((x) => x.item_id === previa.item_id)?.qty ?? 0, replay: true };
          }
          const catalogo = await almacen.leer_catalogo();
          const def = catalogo.find((c) => c.id === item_id);
          if (!def) throw new ApiError('item_not_found', 'Artículo no encontrado.');
          if (!def.active) throw new ApiError('item_unavailable', 'Artículo no disponible.');
          if (def.permanent && qty !== 1) throw new ApiError('invalid_request', 'Petición no válida.');
          const { version, estado } = await cargar_estado(deps, ctx.user_id);
          const total = def.price * qty;
          if (estado.s < total) throw new ApiError('insufficient_funds', 'Anclas insuficientes.');
          const nuevo = { ...estado, s: estado.s - total };
          const r = await almacen.comprar({
            user_id: ctx.user_id, item_id, qty, version, saldo_cifrado: cripto.sellar_estado(ctx.user_id, nuevo),
            asiento: {
              origen: 'gasto', reason: 'gasto_articulo', ref_idx: cripto.indice_ref(ctx.user_id, `compra:${idem_key}`),
              importe_cifrado: cripto.sellar_importe(ctx.user_id, -total), saldo_cifrado: cripto.sellar_importe(ctx.user_id, nuevo.s),
            },
            idem_idx, detalle_cifrado: cripto.sellar_detalle(ctx.user_id, { total, precio: def.price }),
          });
          if ('conflicto' in r) continue;
          if ('error' in r) throw error_sql(r.error);
          if ('replay' in r) continue; // otra petición con la misma clave ganó entre medias: la rama de repetición la resuelve
          return { ok: true, item_id, qty, total, balance: nuevo.s, owned: r.owned, replay: false };
        }
        throw reintentos_agotados();
      },
    }),

    /** POST equipar { slot, item_id | null } → { equipment } */
    equipar: crear_handler({
      metodos: ['POST'],
      async ejecutar(ctx) {
        const { slot, item_id } = leer_equipar(ctx.body);
        const r = await almacen.equipar(ctx.user_id, slot, item_id);
        if ('error' in r) throw error_sql(r.error);
        const inv = await almacen.leer_inventario(ctx.user_id);
        return { equipment: { casco: inv.equipment.casco ?? null, estela: inv.equipment.estela ?? null, hundimiento: inv.equipment.hundimiento ?? null } };
      },
    }),

    /** POST bonificacion → { amount, streak, balance } | 409 already_claimed */
    bonificacion: crear_handler({
      metodos: ['POST'],
      async ejecutar(ctx) {
        leer_vacio(ctx.body);
        const hoy = dia_utc(deps.ahora());
        for (let i = 0; i < max_reintentos_cas; i++) {
          const { version, estado } = await cargar_estado(deps, ctx.user_id);
          const c = calcular_bonificacion(estado.u, estado.k, hoy);
          if (!c.puede) throw new ApiError('already_claimed', 'Ya reclamaste la bonificación de hoy.');
          const nuevo: estado_monedero = { ...estado, s: estado.s + c.importe, k: c.racha, u: hoy };
          const r = await almacen.acreditar({
            user_id: ctx.user_id, version, saldo_cifrado: cripto.sellar_estado(ctx.user_id, nuevo), dia: hoy,
            asientos: [{
              origen: 'ganada', reason: 'bonificacion_diaria', ref_idx: cripto.indice_ref(ctx.user_id, `bono:${hoy}`),
              importe_cifrado: cripto.sellar_importe(ctx.user_id, c.importe), saldo_cifrado: cripto.sellar_importe(ctx.user_id, nuevo.s),
            }],
          });
          if ('conflicto' in r) continue;
          if ('duplicado' in r) throw new ApiError('already_claimed', 'Ya reclamaste la bonificación de hoy.');
          return { amount: c.importe, streak: c.racha, balance: nuevo.s };
        }
        throw reintentos_agotados();
      },
    }),

    /**
     * GET partidas?cursor → { matches, next_cursor }: historial APARTE de las partidas de sala «artefactos» (no entran en el ranking ni en «Mi récord»).
     * Cada partida: { room_id, won, finished_at, shots, hits, opponent_shots, opponent_hits, opponent_nickname }.
     */
    partidas: crear_handler({
      metodos: ['GET'],
      async ejecutar(ctx) {
        const antes = leer_cursor_partidas(ctx.query);
        const { records, nicknames } = await almacen.leer_partidas_sala(ctx.user_id, antes, pagina_historial + 1);
        const pagina = records.slice(0, pagina_historial);
        return {
          matches: pagina.map((m) => {
            const gane = m.winner_id === ctx.user_id;
            const rival = gane ? m.loser_id : m.winner_id;
            return {
              room_id: m.room_id, won: gane, finished_at: m.finished_at,
              shots: gane ? m.winner_shots : m.loser_shots, hits: gane ? m.winner_hits : m.loser_hits,
              opponent_shots: gane ? m.loser_shots : m.winner_shots, opponent_hits: gane ? m.loser_hits : m.winner_hits,
              opponent_nickname: nicknames[rival] ?? null,
            };
          }),
          next_cursor: records.length > pagina_historial ? `${pagina[pagina.length - 1].finished_at}_${pagina[pagina.length - 1].room_id}` : null,
        };
      },
    }),

    /** GET historial?cursor → { movements, next_cursor } */
    historial: crear_handler({
      metodos: ['GET'],
      async ejecutar(ctx) {
        const antes = leer_cursor(ctx.query);
        const filas = await almacen.leer_historial(ctx.user_id, antes, pagina_historial + 1);
        const pagina = filas.slice(0, pagina_historial);
        return {
          movements: pagina.map((f) => ({
            delta: cripto.abrir_importe(ctx.user_id, f.importe_cifrado), origen: f.origen, reason: f.reason, created_at: f.created_at,
            balance_after: cripto.abrir_importe(ctx.user_id, f.saldo_cifrado),
          })),
          next_cursor: filas.length > pagina_historial ? String(pagina[pagina.length - 1].id) : null,
        };
      },
    }),
  };
}
