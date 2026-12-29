/**
 * Contrato del cliente con `/api/artefactos/*` (Fase 1). Documento: docs/artefactos/CONTRATO.md. ESTABLE: no cambiar sin avisar.
 * Solo ids, categorías y cantidades: nombres, descripciones y la moneda («Anclas» ⚓) son claves de traducción del cliente
 * (`artefactos.item.<id>.nombre`, `moneda.nombre`, `moneda.simbolo`).
 */
import type { kind_item, modo_item, ranura, rareza } from '../../engine/artefactos/catalogo';

export type { kind_item, modo_item, ranura, rareza };

export interface item_tienda {
  id: string;
  kind: kind_item;
  rarity: rareza;
  /** Precio unitario en Anclas. */
  price: number;
  modes: modo_item[];
  permanent: boolean;
  max_stock: number;
  /** Ranuras que ocupa al equiparlo (solo cosméticos; vacío si no). */
  slots: ranura[];
  /** Unidades que posee el usuario. */
  owned: number;
  /** Equipado en alguna ranura (cosméticos). */
  equipped: boolean;
  /** Se puede comprar ahora (activo y sin superar `max_stock`/ya poseído si es permanente). No mira el saldo. */
  available: boolean;
}
export interface catalogo_respuesta {
  items: item_tienda[];
}

export type equipamiento = Record<ranura, string | null>;
export interface inventario_respuesta {
  items: { item_id: string; qty: number }[];
  equipment: equipamiento;
}

export interface saldo_respuesta {
  /** Anclas disponibles. */
  balance: number;
  /** Anclas ganadas hoy (día UTC) contra el tope; la bonificación no cuenta. */
  earned_today: number;
  daily_cap: number;
  streak: number;
  /** ¿Se puede reclamar hoy la bonificación diaria? */
  can_claim: boolean;
}

export interface comprar_peticion {
  item_id: string;
  /** Entero 1..99 (los permanentes, 1). */
  qty: number;
  /** UUID generado por el cliente por intento de compra: reintentar con la misma clave no cobra dos veces. */
  idem_key: string;
}
export interface comprar_respuesta {
  ok: true;
  item_id: string;
  qty: number;
  /** Total cobrado. */
  total: number;
  /** Saldo tras la compra. */
  balance: number;
  /** Unidades que posee ahora. */
  owned: number;
  /** `true` si la `idem_key` ya existía: no se cobró de nuevo. */
  replay: boolean;
}

export interface equipar_peticion {
  slot: ranura;
  /** `null` desequipa. */
  item_id: string | null;
}
export interface equipar_respuesta {
  equipment: equipamiento;
}

export interface bonificacion_respuesta {
  amount: number;
  streak: number;
  balance: number;
}

export type origen_movimiento = 'ganada' | 'compra' | 'regalo' | 'reembolso' | 'ajuste' | 'gasto';
export interface movimiento {
  /** Positivo = ingreso; negativo = gasto. */
  delta: number;
  origen: origen_movimiento;
  /** Motivo (clave de traducción `artefactos.motivo.<reason>`): `historia_conquista`, `historia_estrella`, `historia_repeticion`, `bonificacion_diaria`, `gasto_articulo`. */
  reason: string;
  created_at: string;
  balance_after: number;
}
export interface historial_respuesta {
  movements: movimiento[];
  /** Pasar en `?cursor=` para la página siguiente; `null` si no hay más. */
  next_cursor: string | null;
}

/** Partida de una sala «artefactos» (`GET /api/artefactos/partidas`; historial aparte, fuera de «Mi récord» y del ranking). */
export interface partida_artefactos {
  room_id: string;
  won: boolean;
  /** Milisegundos Unix. */
  finished_at: number;
  shots: number;
  hits: number;
  opponent_shots: number;
  opponent_hits: number;
  opponent_nickname: string;
}
export interface partidas_respuesta {
  matches: partida_artefactos[];
  /** Cursor opaco; `null` si no hay más. */
  next_cursor: string | null;
}

/** Equipo de una ruta de historia (se declara en `POST /api/historia/inicio`, campo opcional `equipo`). */
export interface linea_equipo_api {
  item_id: 'reparacion' | 'radio' | 'escudo' | 'poder_fuego' | 'poder_hielo' | 'poder_rayo' | 'poder_corrosion';
  /** 1..2 (Escudo y poderes: 1); total ≤ 4 unidades y ≤ 2 entre Escudo y poderes. */
  qty: number;
}
/** Uso de equipo durante la ruta (`POST /api/historia/fin`, campo opcional `usos`; sin `item` = radio). `x`,`y` solo en rayo y corrosión. */
export interface uso_api {
  t: number;
  item?: 'radio' | 'reparacion' | 'escudo' | 'fuego' | 'hielo' | 'rayo' | 'corrosion';
  x?: number;
  y?: number;
}
/** Añadido a la respuesta de `POST /api/historia/fin` cuando hay sesión con monedero. */
export interface anclas_fin {
  /** Anclas acreditadas por esta partida. */
  ganados: number;
  /** `true` si el tope diario recortó el premio. */
  tope_diario: boolean;
  balance: number;
  /** Unidades devueltas por no usarlas (id → cantidad). */
  devueltos: Record<string, number>;
}

/** Códigos de error nuevos (formato `{ error: { code, message } }`) y su estado HTTP. */
export const errores_artefactos = {
  insufficient_funds: 402,
  item_not_found: 404,
  item_unavailable: 409,
  max_stock_reached: 409,
  already_owned: 409,
  already_claimed: 409,
  slot_mismatch: 400,
  not_owned: 403,
  loadout_invalid: 422,
} as const;
export type codigo_error_artefactos = keyof typeof errores_artefactos;

// ── Recargas (Fase 4): contrato en docs/artefactos/RECARGAS.md ─────────────────────────────────────────────────────────────
export type metodo_recarga = 'stripe' | 'paypal' | 'pago_movil' | 'transferencia';
export type estado_recarga = 'pendiente' | 'por_verificar' | 'pagado' | 'fallido' | 'reembolsado' | 'contracargo' | 'expirado' | 'rechazado';
export const metodos_ves: readonly metodo_recarga[] = ['pago_movil', 'transferencia'];

export interface paquete_recarga_api {
  id: string;
  /** Anclas totales (con bonus). */
  anclas: number;
  bonus_pct: number;
  /** Precio en centavos de USD, impuestos incluidos. */
  usd_minor: number;
}
/** `GET /api/artefactos/recarga_paquetes`. Con recargas apagadas o sin claves responde `503 recargas_no_disponibles`. */
export interface recarga_paquetes_respuesta {
  terminos: string;
  moneda: 'USD';
  metodos: metodo_recarga[];
  paquetes: paquete_recarga_api[];
  limites: { dia: number; dia_usd_minor: number };
  /** Solo si los bolívares están activados y hay tasa vigente. */
  ves?: { tasa: string; tasa_at: string; vigencia_min: number; precios: Record<string, number> };
}
export interface recarga_pedido {
  /** Referencia opaca del pedido (la de `?recarga=`). */
  ref: string;
  metodo: metodo_recarga;
  estado: estado_recarga;
  paquete_id: string;
  anclas: number;
  usd_minor: number;
  creado_at: string;
  expira_at: string;
  /** Página de pago alojada por la pasarela (solo USD y mientras esté pendiente). */
  url?: string;
  ves?: {
    ves_minor: number;
    tasa: string;
    tasa_at: string;
    vence_at: string;
    codigo: string;
    referencia_enviada: boolean;
    reclamo: boolean;
    instrucciones?: Record<string, string> | null;
  };
  replay?: boolean;
  aviso?: 'reclamo';
}
export interface recibo_recarga {
  ref: string;
  fecha: string;
  metodo: metodo_recarga;
  estado: estado_recarga;
  paquete_id: string;
  anclas: number;
  usd_minor: number;
  ves_minor?: number;
}
export interface recibos_respuesta {
  recibos: recibo_recarga[];
}
