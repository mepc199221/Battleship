/**
 * Simulado en memoria de `/api/artefactos/*` (mismo contrato que el servidor real; ver docs/artefactos/CONTRATO.md).
 * Es un `http_transport`: sirve igual en pruebas, E2E (`page.route`) y desarrollo sin backend. Mismas reglas visibles que el
 * servidor: precio del catálogo, idempotencia por `idem_key`, `max_stock`, permanentes de una unidad, tope diario y racha.
 * Aquí el saldo es un número en memoria (en el servidor real va cifrado en la base).
 */
import { calcular_bonificacion, catalogo_fase1, dia_utc, item_por_id, max_qty_compra, tope_diario_anclas } from '../../engine/artefactos/catalogo';
import { api_error, type http_method, type http_transport } from '../http';
import type {
  bonificacion_respuesta, catalogo_respuesta, comprar_respuesta, equipamiento, equipar_respuesta, historial_respuesta,
  inventario_respuesta, movimiento, partida_artefactos, partidas_respuesta, ranura, saldo_respuesta,
} from './types';
import { errores_artefactos, type codigo_error_artefactos } from './types';

export interface mock_artefactos_opciones {
  saldo_inicial?: number;
  /** Reloj inyectable (ms Unix) para probar la bonificación diaria. */
  ahora?: () => number;
  latency_ms?: number;
}

export interface mock_artefactos_api extends http_transport {
  calls: Array<{ method: http_method; path: string; body?: unknown }>;
  latency_ms: number;
  /** Hace fallar la próxima petición con el código indicado (por defecto `internal_error`, 500). */
  fail_next(code?: string, status?: number): void;
  /** Estado para aserciones y para simular premios ganados jugando. */
  state: { balance: number; inventory: Map<string, number>; equipment: equipamiento; streak: number; ultimo_bono: string | null; ganado_hoy: number; partidas: partida_artefactos[] };
  /** Simula que el servidor acredita Anclas por jugar (historia). */
  acreditar(anclas: number): void;
}

const pagina = 20;

export function crear_mock_artefactos_api(opciones: mock_artefactos_opciones = {}): mock_artefactos_api {
  const ahora = opciones.ahora ?? Date.now;
  const state: mock_artefactos_api['state'] = {
    balance: opciones.saldo_inicial ?? 0,
    inventory: new Map(),
    equipment: { casco: null, estela: null, hundimiento: null },
    streak: 0,
    ultimo_bono: null,
    ganado_hoy: 0,
    partidas: [],
  };
  const compras = new Map<string, comprar_respuesta>();
  const libro: movimiento[] = [];
  let fallo: { code: string; status: number } | null = null;
  let dia_ganado = dia_utc(ahora());

  const err = (code: codigo_error_artefactos | 'invalid_request' | 'method_not_allowed' | 'not_found', mensaje = code) =>
    new api_error(code, mensaje, code in errores_artefactos ? errores_artefactos[code as codigo_error_artefactos] : code === 'not_found' ? 404 : code === 'method_not_allowed' ? 405 : 400);
  const asiento = (delta: number, origen: movimiento['origen'], reason: string) =>
    libro.unshift({ delta, origen, reason, created_at: new Date(ahora()).toISOString(), balance_after: state.balance });

  const poseido = (id: string) => state.inventory.get(id) ?? 0;
  const disponible = (id: string) => {
    const d = item_por_id(id);
    return !!d && (d.permanent ? poseido(id) < 1 : poseido(id) < d.max_stock);
  };

  const api: mock_artefactos_api = {
    calls: [],
    latency_ms: opciones.latency_ms ?? 0,
    state,
    fail_next(code = 'internal_error', status = 500) {
      fallo = { code, status };
    },
    acreditar(n) {
      const hoy = dia_utc(ahora());
      if (dia_ganado !== hoy) {
        dia_ganado = hoy;
        state.ganado_hoy = 0;
      }
      state.balance += n;
      state.ganado_hoy += n;
      asiento(n, 'ganada', 'historia_conquista');
    },
    async request<T>(method: http_method, path: string, body?: unknown): Promise<T> {
      api.calls.push({ method, path, body });
      if (api.latency_ms > 0) await new Promise((r) => setTimeout(r, api.latency_ms));
      if (fallo) {
        const f = fallo;
        fallo = null;
        throw new api_error(f.code, f.code, f.status);
      }
      const url = new URL(path, 'http://mock.local');
      const accion = url.pathname.replace(/^\/api\/artefactos\/?/, '');
      const hoy = dia_utc(ahora());
      const necesita = (m: http_method) => {
        if (method !== m) throw err('method_not_allowed');
      };
      switch (accion) {
        case 'catalogo': {
          necesita('GET');
          const kind = url.searchParams.get('kind');
          const mode = url.searchParams.get('mode');
          const rarity = url.searchParams.get('rarity');
          const items = catalogo_fase1
            .filter((i) => (!kind || i.kind === kind) && (!mode || i.modes.includes(mode as never)) && (!rarity || i.rarity === rarity))
            .map((i) => ({
              id: i.id, kind: i.kind, rarity: i.rarity, price: i.price, modes: [...i.modes], permanent: i.permanent,
              max_stock: i.max_stock, slots: [...i.slots], owned: poseido(i.id),
              equipped: Object.values(state.equipment).includes(i.id), available: disponible(i.id),
            }));
          return { items } satisfies catalogo_respuesta as T;
        }
        case 'inventario': {
          necesita('GET');
          return {
            items: [...state.inventory].filter(([, q]) => q > 0).map(([item_id, qty]) => ({ item_id, qty })),
            equipment: { ...state.equipment },
          } satisfies inventario_respuesta as T;
        }
        case 'saldo': {
          necesita('GET');
          return {
            balance: state.balance,
            earned_today: dia_ganado === hoy ? state.ganado_hoy : 0,
            daily_cap: tope_diario_anclas,
            streak: state.streak,
            can_claim: calcular_bonificacion(state.ultimo_bono, state.streak, hoy).puede,
          } satisfies saldo_respuesta as T;
        }
        case 'comprar': {
          necesita('POST');
          const b = (body ?? {}) as Record<string, unknown>;
          const claves = Object.keys(b);
          if (claves.some((k) => !['item_id', 'qty', 'idem_key'].includes(k))) throw err('invalid_request');
          if (typeof b.item_id !== 'string' || typeof b.idem_key !== 'string' || !/^[0-9a-f-]{36}$/i.test(b.idem_key)) throw err('invalid_request');
          if (!Number.isInteger(b.qty) || (b.qty as number) < 1 || (b.qty as number) > max_qty_compra) throw err('invalid_request');
          const previa = compras.get(b.idem_key);
          if (previa) return { ...previa, balance: state.balance, owned: poseido(previa.item_id), replay: true } satisfies comprar_respuesta as T;
          const def = item_por_id(b.item_id);
          if (!def) throw err('item_not_found');
          const qty = b.qty as number;
          if (def.permanent && qty !== 1) throw err('invalid_request');
          if (def.permanent && poseido(def.id) >= 1) throw err('already_owned');
          if (poseido(def.id) + qty > def.max_stock) throw err('max_stock_reached');
          const total = def.price * qty;
          if (state.balance < total) throw err('insufficient_funds');
          state.balance -= total;
          state.inventory.set(def.id, poseido(def.id) + qty);
          asiento(-total, 'gasto', 'gasto_articulo');
          const r: comprar_respuesta = { ok: true, item_id: def.id, qty, total, balance: state.balance, owned: poseido(def.id), replay: false };
          compras.set(b.idem_key, r);
          return r as T;
        }
        case 'equipar': {
          necesita('POST');
          const b = (body ?? {}) as Record<string, unknown>;
          if (Object.keys(b).some((k) => !['slot', 'item_id'].includes(k))) throw err('invalid_request');
          if (b.slot !== 'casco' && b.slot !== 'estela' && b.slot !== 'hundimiento') throw err('invalid_request');
          const slot = b.slot as ranura;
          if (b.item_id === null) state.equipment[slot] = null;
          else {
            if (typeof b.item_id !== 'string') throw err('invalid_request');
            const def = item_por_id(b.item_id);
            if (!def) throw err('item_not_found');
            if (poseido(def.id) < 1) throw err('not_owned');
            if (def.kind !== 'cosmetico' || !def.slots.includes(slot)) throw err('slot_mismatch');
            // Un estilo multirranura equipa todas sus ranuras; otros cosméticos, solo la pedida.
            for (const s of def.slots) state.equipment[s] = def.id;
          }
          return { equipment: { ...state.equipment } } satisfies equipar_respuesta as T;
        }
        case 'bonificacion': {
          necesita('POST');
          const c = calcular_bonificacion(state.ultimo_bono, state.streak, hoy);
          if (!c.puede) throw err('already_claimed');
          state.ultimo_bono = hoy;
          state.streak = c.racha;
          state.balance += c.importe;
          asiento(c.importe, 'ganada', 'bonificacion_diaria');
          return { amount: c.importe, streak: c.racha, balance: state.balance } satisfies bonificacion_respuesta as T;
        }
        case 'historial': {
          necesita('GET');
          const desde = Number(url.searchParams.get('cursor') ?? 0);
          if (!Number.isInteger(desde) || desde < 0) throw err('invalid_request');
          const trozo = libro.slice(desde, desde + pagina);
          return { movements: trozo, next_cursor: desde + pagina < libro.length ? String(desde + pagina) : null } satisfies historial_respuesta as T;
        }
        case 'partidas': {
          necesita('GET');
          const desde = Number(url.searchParams.get('cursor') ?? 0);
          if (!Number.isInteger(desde) || desde < 0) throw err('invalid_request');
          const todas = [...state.partidas].sort((a, b) => b.finished_at - a.finished_at);
          return { matches: todas.slice(desde, desde + pagina), next_cursor: desde + pagina < todas.length ? String(desde + pagina) : null } satisfies partidas_respuesta as T;
        }
        default:
          throw err('not_found');
      }
    },
  };
  return api;
}
