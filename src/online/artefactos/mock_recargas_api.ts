/**
 * Simulado en memoria de `/api/artefactos/recarga_*` (mismo contrato que el servidor real, docs/artefactos/RECARGAS.md): paquetes de
 * precio fijo, pedido por intento (idempotente), cotización en bolívares bloqueada con vigencia, referencia bancaria única y
 * estados. Es un `http_transport` para pruebas, E2E y desarrollo sin backend. Nada de pasarelas reales.
 */
import { api_error, type http_method, type http_transport } from '../http';
import type { estado_recarga, metodo_recarga, paquete_recarga_api, recarga_paquetes_respuesta, recarga_pedido, recibo_recarga } from './types';

export interface mock_recargas_opciones {
  /** `false` = recargas apagadas: todo responde `503 recargas_no_disponibles`. */
  disponible?: boolean;
  /** Bolívares activados con tasa vigente. */
  ves?: boolean;
  tasa?: string;
  /** Vigencia de la cotización en ms (15 min por defecto). */
  vigencia_ms?: number;
  latency_ms?: number;
  /** Se invoca al acreditar para subir el saldo del simulado de artefactos. */
  on_acreditar?: (anclas: number) => void;
  version_terminos?: string;
}

const paquetes: paquete_recarga_api[] = [
  { id: 'marinero', anclas: 500, bonus_pct: 0, usd_minor: 99 },
  { id: 'contramaestre', anclas: 1350, bonus_pct: 8, usd_minor: 249 },
  { id: 'capitan', anclas: 3000, bonus_pct: 20, usd_minor: 499 },
  { id: 'almirante', anclas: 6500, bonus_pct: 30, usd_minor: 999 },
];

export interface mock_recargas_api extends http_transport {
  calls: Array<{ method: http_method; path: string; body?: unknown }>;
  opciones: Required<Pick<mock_recargas_opciones, 'disponible' | 'ves' | 'tasa' | 'vigencia_ms' | 'latency_ms'>>;
  fail_next(code?: string, status?: number): void;
  pedidos: Map<string, recarga_pedido & { _idem: string; _ref_banco?: string }>;
  /** Simula el aviso firmado de la pasarela: el pedido de USD pasa a pagado y se acreditan las Anclas. */
  pagar(ref: string): void;
  /** Simula que el dueño confirma o rechaza un pedido en bolívares. */
  confirmar(ref: string): void;
  rechazar(ref: string): void;
  reembolsar(ref: string): void;
  /** Crea un pedido ya existente (retorno del checkout) en el estado indicado. */
  sembrar(ref: string, estado: estado_recarga, metodo?: metodo_recarga): void;
}

const err = (code: string, status: number) => new api_error(code, code, status);
const regex_uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function crear_mock_recargas_api(o: mock_recargas_opciones = {}): mock_recargas_api {
  const opciones = { disponible: o.disponible ?? true, ves: o.ves ?? false, tasa: o.tasa ?? '40.50', vigencia_ms: o.vigencia_ms ?? 15 * 60_000, latency_ms: o.latency_ms ?? 0 };
  const version = o.version_terminos ?? '2026-12-28-borrador';
  const pedidos: mock_recargas_api['pedidos'] = new Map();
  const referencias = new Set<string>();
  let fallo: { code: string; status: number } | null = null;
  let terminos = false;
  let n = 0;
  const uuid = () => {
    n++;
    const h = (k: number) => Array.from({ length: k }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    return `${h(8)}-${h(4)}-4${h(3)}-a${h(3)}-${h(12)}`;
  };
  const tasa_milli = () => Math.round(Number(opciones.tasa) * 100); // céntimos de VES por dólar

  const ves_de = (usd_minor: number) => Math.floor((usd_minor * tasa_milli() + 99) / 100);
  const acreditar = (p: mock_recargas_api['pedidos'] extends Map<string, infer V> ? V : never) => {
    if (p.estado === 'pagado') return;
    p.estado = 'pagado';
    o.on_acreditar?.(p.anclas);
  };

  const api: mock_recargas_api = {
    calls: [],
    opciones,
    pedidos,
    fail_next(code = 'internal_error', status = 500) {
      fallo = { code, status };
    },
    pagar(ref) {
      const p = pedidos.get(ref);
      if (p && p.estado === 'pendiente') acreditar(p);
    },
    confirmar(ref) {
      const p = pedidos.get(ref);
      if (p && p.estado === 'por_verificar') acreditar(p);
    },
    rechazar(ref) {
      const p = pedidos.get(ref);
      if (p && p.estado === 'por_verificar') p.estado = 'rechazado';
    },
    reembolsar(ref) {
      const p = pedidos.get(ref);
      if (p && p.estado === 'pagado') p.estado = 'reembolsado';
    },
    sembrar(ref, estado, metodo = 'stripe') {
      const p = paquetes[0];
      pedidos.set(ref, { ref, metodo, estado, paquete_id: p.id, anclas: p.anclas, usd_minor: p.usd_minor, creado_at: new Date().toISOString(), expira_at: new Date(Date.now() + 3_600_000).toISOString(), _idem: uuid() });
    },
    async request<T>(method: http_method, path: string, body?: unknown): Promise<T> {
      api.calls.push({ method, path, body });
      if (opciones.latency_ms > 0) await new Promise((r) => setTimeout(r, opciones.latency_ms));
      if (fallo) {
        const f = fallo;
        fallo = null;
        throw err(f.code, f.status);
      }
      if (!opciones.disponible) throw err('recargas_no_disponibles', 503);
      const url = new URL(path, 'http://mock.local');
      const accion = url.pathname.replace(/^\/api\/artefactos\//, '');
      const b = (body ?? {}) as Record<string, unknown>;
      const vista = (p: (typeof pedidos extends Map<string, infer V> ? V : never)): recarga_pedido => {
        const { _idem, _ref_banco, ...v } = p;
        void _idem;
        void _ref_banco;
        const vencido = (v.estado === 'pendiente' || v.estado === 'por_verificar') && Date.parse(v.expira_at) <= Date.now();
        return { ...v, estado: vencido ? 'expirado' : v.estado };
      };
      switch (accion) {
        case 'recarga_paquetes': {
          if (method !== 'GET') throw err('method_not_allowed', 405);
          const r: recarga_paquetes_respuesta = {
            terminos: version, moneda: 'USD', metodos: ['stripe', 'paypal', ...(opciones.ves ? (['pago_movil', 'transferencia'] as const) : [])], paquetes,
            limites: { dia: 3, dia_usd_minor: 5000 },
            ...(opciones.ves ? { ves: { tasa: Number(opciones.tasa).toFixed(2), tasa_at: new Date().toISOString(), vigencia_min: Math.round(opciones.vigencia_ms / 60_000), precios: Object.fromEntries(paquetes.map((p) => [p.id, ves_de(p.usd_minor)])) } } : {}),
          };
          return r as T;
        }
        case 'recarga_crear': {
          if (method !== 'POST') throw err('method_not_allowed', 405);
          if (Object.keys(b).some((k) => !['paquete_id', 'metodo', 'idem_key', 'terminos'].includes(k))) throw err('invalid_request', 400);
          const paquete = paquetes.find((p) => p.id === b.paquete_id);
          const metodo = b.metodo as metodo_recarga;
          if (typeof b.idem_key !== 'string' || !regex_uuid.test(b.idem_key) || !['stripe', 'paypal', 'pago_movil', 'transferencia'].includes(metodo)) throw err('invalid_request', 400);
          const previo = [...pedidos.values()].find((p) => p._idem === b.idem_key);
          if (previo) return { ...vista(previo), replay: true } as T;
          if (!paquete) throw err('not_found', 404);
          const es_ves = metodo === 'pago_movil' || metodo === 'transferencia';
          if (es_ves && !opciones.ves) throw err(opciones.disponible ? 'recargas_no_disponibles' : 'tasa_no_disponible', 503);
          if (!terminos) {
            if (b.terminos !== version) throw err('terms_required', 403);
            terminos = true;
          }
          const ref = uuid();
          const ahora = Date.now();
          const ped: recarga_pedido & { _idem: string } = {
            ref, metodo, estado: 'pendiente', paquete_id: paquete.id, anclas: paquete.anclas, usd_minor: paquete.usd_minor, creado_at: new Date(ahora).toISOString(),
            expira_at: new Date(ahora + (es_ves ? opciones.vigencia_ms : 3_600_000)).toISOString(), _idem: b.idem_key,
            ...(es_ves
              ? {
                  ves: {
                    ves_minor: ves_de(paquete.usd_minor), tasa: Number(opciones.tasa).toFixed(2), tasa_at: new Date(ahora).toISOString(), vence_at: new Date(ahora + opciones.vigencia_ms).toISOString(),
                    codigo: ref.slice(0, 8).toUpperCase(), referencia_enviada: false, reclamo: false,
                    instrucciones: metodo === 'pago_movil' ? { banco: 'Banco de prueba', telefono: '0000-0000000', documento: 'J-00000000-0' } : { banco: 'Banco de prueba', cuenta: '0000-0000-00-0000000000', documento: 'J-00000000-0', titular: 'Comercio de prueba' },
                  },
                }
              : { url: `https://pasarela.invalid/pagar/${ref}` }),
          };
          pedidos.set(ref, ped);
          return { ...vista(ped), replay: false } as T;
        }
        case 'recarga_estado': {
          const ref = url.searchParams.get('ref') ?? '';
          if (!regex_uuid.test(ref)) throw err('invalid_request', 400);
          const p = pedidos.get(ref);
          if (!p) throw err('not_found', 404);
          return vista(p) as T;
        }
        case 'recarga_ves_referencia': {
          if (method !== 'POST') throw err('method_not_allowed', 405);
          const p = typeof b.ref === 'string' ? pedidos.get(b.ref) : undefined;
          if (!p) throw err('not_found', 404);
          const referencia = String(b.referencia ?? '').replace(/[\s-]/g, '').toUpperCase();
          if (!/^[A-Z0-9]{4,24}$/.test(referencia) || !/^\d{4}-\d{2}-\d{2}$/.test(String(b.fecha ?? ''))) throw err('invalid_request', 400);
          if (!p.ves || (p.estado !== 'pendiente' && p.estado !== 'expirado' && Date.parse(p.expira_at) > Date.now())) throw err('estado_invalido', 409);
          if (p.estado !== 'pendiente' && p.estado !== 'expirado') throw err('estado_invalido', 409);
          if (referencias.has(`${p.metodo}|${referencia}`)) throw err('referencia_duplicada', 409);
          referencias.add(`${p.metodo}|${referencia}`);
          const reclamo = Date.now() > Date.parse(p.ves.vence_at);
          p.estado = 'por_verificar';
          p.ves = { ...p.ves, referencia_enviada: true, reclamo };
          p.expira_at = new Date(Date.now() + 72 * 3_600_000).toISOString();
          return { ...vista(p), ...(reclamo ? { aviso: 'reclamo' as const } : {}) } as T;
        }
        case 'recarga_recibos': {
          const recibos: recibo_recarga[] = [...pedidos.values()].reverse().map((p) => ({ ref: p.ref, fecha: p.creado_at, metodo: p.metodo, estado: vista(p).estado, paquete_id: p.paquete_id, anclas: p.anclas, usd_minor: p.usd_minor, ...(p.ves ? { ves_minor: p.ves.ves_minor } : {}) }));
          return { recibos } as T;
        }
        default:
          throw err('not_found', 404);
      }
    },
  };
  return api;
}
