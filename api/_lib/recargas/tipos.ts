/** Puertos y tipos de recargas (sin E/S): pasarela, almacén, verificador bancario y tasa. */
import type { asiento_sql } from '../artefactos/tipos.js';
import type { metodo_pago } from './config.js';

export type estado_pedido = 'pendiente' | 'por_verificar' | 'pagado' | 'fallido' | 'reembolsado' | 'contracargo' | 'expirado' | 'rechazado';

/** Lo que se guarda CIFRADO en `recarga_pedidos.detalle_cifrado` (propósito `rec.pedido`). */
export interface detalle_pedido {
  paquete_id: string;
  /** Anclas totales entregadas (con bonus), fijadas al crear el pedido. */
  anclas: number;
  /** Precio en USD (centavos, impuestos incluidos), fijado al crear el pedido. */
  usd_minor: number;
  moneda: 'USD';
  /** Pasarela: referencia externa (sesión u orden) y enlace de pago. */
  ref_externa?: string;
  url?: string;
  /** Referencia del pago en la pasarela (se conoce al pagar). */
  ref_pago?: string;
  /** Bolívares: cotización bloqueada al crear el pedido (nunca se recalcula). */
  ves?: {
    ves_minor: number;
    /** Tasa usada, en micro-bolívares por USD (entero). */
    tasa_micro: number;
    tasa_ts: number;
    margen_bps: number;
    vence_ms: number;
    /** Datos que envía el usuario. */
    referencia?: string;
    fecha?: string;
    enviado_ms?: number;
    reclamo?: boolean;
    /** Lo que el dueño confirmó haber recibido (céntimos de VES). */
    recibido_minor?: number;
  };
  pagado_ms?: number;
}

export interface fila_pedido {
  id: string;
  user_id: string;
  metodo: metodo_pago;
  estado: estado_pedido;
  revision: boolean;
  ref_pasarela_idx: string | null;
  detalle_cifrado: string;
  creado_at: string;
  expira_at: string;
  actualizado_at: string;
}

export interface fila_reciente {
  id: string;
  idem_idx: string;
  metodo: metodo_pago;
  estado: estado_pedido;
  creado_at: string;
  expira_at: string;
  detalle_cifrado: string;
}

export interface paquete_recarga {
  id: string;
  anclas: number;
  bonus_pct: number;
  usd_cents: number;
}

export type resultado_cas = { ok: true } | { ya: true } | { conflicto: true } | { estado_invalido: string } | { error: string };

export interface almacen_recargas {
  leer_paquetes(): Promise<paquete_recarga[]>;
  leer_pedido(id: string): Promise<fila_pedido | null>;
  leer_recientes(user_id: string, desde_ms: number, limite: number): Promise<fila_reciente[]>;
  leer_por_estado(estado: estado_pedido, limite: number): Promise<(fila_reciente & { user_id: string })[]>;
  leer_para_conciliar(desde_ms: number, desde_pagados_ms: number, limite: number): Promise<{ id: string; user_id: string; metodo: metodo_pago; estado: estado_pedido; detalle_cifrado: string }[]>;
  tiene_terminos(user_id: string, version: string): Promise<boolean>;
  aceptar_terminos(user_id: string, version: string): Promise<void>;
  antiguedad_h(user_id: string): Promise<number>;
  crear_pedido(a: { id: string; user_id: string; metodo: metodo_pago; idem_idx: string; creado_ms: number; expira_ms: number; detalle_cifrado: string }): Promise<{ ok: true; id: string } | { replay: true; id: string }>;
  actualizar_detalle(a: { id: string; user_id: string; detalle_cifrado: string; ref_idx: string | null }): Promise<boolean>;
  cambiar_estado(id: string, a: estado_pedido, desde: estado_pedido[]): Promise<boolean>;
  marcar_revision(id: string, tipo: string): Promise<void>;
  alerta(tipo: string, id: string | null): Promise<void>;
  expirar(ahora_ms: number): Promise<number>;
  ves_enviar_ref(a: { id: string; user_id: string; ref_idx: string; detalle_cifrado: string; expira_ms: number; desde: estado_pedido[] }): Promise<{ ok: true } | { error: string }>;
  pagar(a: { id: string; desde: estado_pedido[]; version: number; saldo_cifrado: string; asiento: asiento_sql; pago_idx: string | null; detalle_cifrado: string }): Promise<resultado_cas>;
  revertir(a: { id: string; nuevo: 'reembolsado' | 'contracargo'; version: number; saldo_cifrado: string; asiento: asiento_sql; detalle_cifrado: string }): Promise<resultado_cas>;
  evento_existe(user_id: string, evento_idx: string): Promise<boolean>;
  registrar_evento(a: { id: string; user_id: string; tipo: string; evento_idx: string }): Promise<boolean>;
  asiento_existe(user_id: string, reason: string, ref_idx: string): Promise<boolean>;
  tasa_ultima(): Promise<{ tasa_micro: number; fuente: 'proveedor' | 'manual'; creada_ms: number } | null>;
  tasa_guardar(tasa_micro: number, fuente: 'proveedor' | 'manual'): Promise<void>;
}

// ── Pasarelas ────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Estado REAL de un pago, ya normalizado, tal como lo informa la pasarela al consultarla con las claves del servidor. */
export interface consulta_pago {
  estado: 'pendiente' | 'pagado' | 'fallido' | 'expirado' | 'reembolsado' | 'contracargo';
  monto_minor?: number;
  moneda?: string;
  /** Referencia del pedido que la pasarela conserva (client_reference_id / custom_id). */
  pedido_id?: string;
  ref_pago?: string;
  /** Reembolso parcial: el pago sigue contando, pero hay que revisarlo. */
  parcial?: boolean;
  /** La pasarela devuelve datos que no corresponden al pedido (no se captura ni se acredita). */
  inconsistente?: boolean;
}

export interface evento_pasarela {
  /** Id único del evento en la pasarela (deduplicación). */
  id: string;
  tipo: string;
  /** Pedido al que se refiere, si el evento lo trae. */
  pedido_id?: string | null;
  /** Referencia externa (sesión u orden), si el evento la trae. */
  ref_externa?: string | null;
  /** Hace falta consultar a la pasarela para saber a qué pedido corresponde. */
  indirecto?: unknown;
}

export interface esperado_pago {
  pedido_id: string;
  monto_minor: number;
  moneda: string;
}

export interface pasarela {
  readonly id: 'stripe' | 'paypal' | 'simulada';
  crear_checkout(a: { pedido_id: string; anclas: number; monto_minor: number; moneda: 'USD'; expira_ms: number; url_exito: string; url_cancelacion: string }): Promise<{ ref_externa: string; url: string }>;
  /** Verifica la firma del aviso. Lanza `firma_invalida` si no es auténtico. Devuelve el evento o `null` si es un tipo que no se usa. */
  verificar_webhook(cabeceras: Record<string, string | string[] | undefined>, cuerpo_crudo: string, ahora_ms: number): Promise<evento_pasarela | null>;
  /** Resuelve el pedido de un evento que no lo trae (consulta a la pasarela). */
  resolver_pedido(evento: evento_pasarela): Promise<string | null>;
  /** Estado real del pago. En PayPal captura la orden aprobada si coincide con lo esperado. */
  consultar(ref_externa: string, esperado: esperado_pago, evento?: evento_pasarela): Promise<consulta_pago>;
  /** Pagos recientes de la pasarela (conciliación); `undefined` si la pasarela no lo ofrece. */
  listar_recientes?(desde_ms: number): Promise<{ pedido_id: string | null; ref_externa: string; estado: consulta_pago['estado'] }[]>;
}

// ── Bolívares ────────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface consulta_bancaria {
  metodo: 'pago_movil' | 'transferencia';
  /** Referencia del banco ya normalizada. */
  referencia: string;
  fecha: string;
}
export interface movimiento_bancario {
  encontrado: boolean;
  /** Monto recibido en céntimos de VES. */
  monto_minor?: number;
}
/** Puerto para una API bancaria o agregador futuro. No hay ninguna integración incluida: sin verificador, confirma el dueño a mano. */
export interface verificador_bancario {
  verificar(c: consulta_bancaria): Promise<movimiento_bancario>;
}

export interface tasa_vigente {
  /** Micro-bolívares por 1 USD (entero). */
  tasa_micro: number;
  ts: number;
  fuente: 'proveedor' | 'manual';
}
