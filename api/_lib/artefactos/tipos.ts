/** Puertos y tipos de artefactos (sin dependencias de E/S). */
import type { kind_item, modo_item, ranura, rareza } from '../../../src/engine/artefactos/catalogo.js';

export interface fila_catalogo {
  id: string;
  kind: kind_item;
  rarity: rareza;
  price: number;
  modes: modo_item[];
  permanent: boolean;
  max_stock: number;
  slots: ranura[];
  /** Activo y dentro de su ventana de fechas. */
  active: boolean;
}

export interface fila_libro {
  id: number;
  origen: string;
  reason: string;
  importe_cifrado: string;
  saldo_cifrado: string;
  created_at: string;
}

export interface asiento_sql {
  origen: 'ganada' | 'compra' | 'regalo' | 'reembolso' | 'ajuste' | 'gasto';
  reason: string;
  ref_idx: string;
  importe_cifrado: string;
  saldo_cifrado: string;
}

export type resultado_compra =
  | { ok: true; item_id: string; qty: number; owned: number }
  | { replay: true; item_id: string; qty: number }
  | { conflicto: true }
  | { error: string };

export interface almacen_artefactos {
  leer_monedero(user_id: string): Promise<{ version: number; saldo_cifrado: string | null }>;
  leer_catalogo(): Promise<fila_catalogo[]>;
  leer_inventario(user_id: string): Promise<{ items: { item_id: string; qty: number }[]; equipment: Partial<Record<ranura, string>> }>;
  leer_historial(user_id: string, antes: number | null, limite: number): Promise<fila_libro[]>;
  leer_compra(user_id: string, idem_idx: string): Promise<{ item_id: string; qty: number; detalle_cifrado: string } | null>;
  contar_compras(user_id: string, desde_ms: number): Promise<number>;
  comprar(a: { user_id: string; item_id: string; qty: number; version: number; saldo_cifrado: string; asiento: asiento_sql; idem_idx: string; detalle_cifrado: string }): Promise<resultado_compra>;
  acreditar(a: { user_id: string; version: number; saldo_cifrado: string; asientos: asiento_sql[]; dia: string | null }): Promise<{ ok: true } | { conflicto: true } | { duplicado: true }>;
  equipar(user_id: string, slot: ranura, item_id: string | null): Promise<{ ok: true } | { error: string }>;
  /** Historial aparte de partidas de sala «artefactos» (no cuentan para el ranking). */
  leer_partidas_sala(user_id: string, antes: { antes_ms: number; antes_sala: string } | null, limite: number): Promise<{ records: registro_partida_sala[]; nicknames: Record<string, string> }>;
}

export interface registro_partida_sala {
  room_id: string;
  winner_id: string;
  loser_id: string;
  winner_shots: number;
  loser_shots: number;
  winner_hits: number;
  loser_hits: number;
  finished_at: number;
}

/** Datos del pago de una partida ya preparados por el servidor (todo cifrado salvo la versión). */
export interface pago_preparado {
  version: number;
  saldo_cifrado: string;
  asientos: asiento_sql[];
  ganados: number;
  tope_diario: boolean;
  /** Saldo tras el pago (para la respuesta al dueño). */
  balance: number;
}
