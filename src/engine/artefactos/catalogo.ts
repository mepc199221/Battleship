/**
 * Catálogo de artículos (Fase 1) y reglas de economía. Puro y compartido por cliente, servidor y pruebas.
 *
 * Regla del proyecto: la base de datos y la API guardan SOLO ids, categorías y cantidades; nunca nombres ni textos.
 * El nombre, la descripción y la moneda («Anclas» ⚓) son claves de traducción en el cliente:
 *   `artefactos.item.<id>.nombre`, `artefactos.item.<id>.descripcion`, `moneda.nombre`, `moneda.simbolo`.
 * Los precios viven en la tabla `item_catalog` (semilla en 0012_artefactos.sql); esta copia es la referencia de pruebas y del
 * simulado del cliente, y una prueba comprueba que ambas coinciden.
 */
import { catalogo_fase3 } from './catalogo_fase3.js';
export type kind_item = 'cosmetico' | 'poder' | 'consumible' | 'defensivo';
export type rareza = 'comun' | 'rara' | 'epica' | 'legendaria';
export type modo_item = 'historia' | 'cpu' | 'online';
export type ranura = 'casco' | 'estela' | 'hundimiento';
export const ranuras: readonly ranura[] = ['casco', 'estela', 'hundimiento'];

export interface item_catalogo {
  /** Id estable (clave de traducción y de base de datos). */
  id: string;
  kind: kind_item;
  rarity: rareza;
  /** Precio en Anclas (entero > 0). */
  price: number;
  modes: modo_item[];
  /** Permanente: se compra una vez (qty máx. 1). */
  permanent: boolean;
  max_stock: number;
  /** Ranuras que equipa (solo cosméticos). */
  slots: ranura[];
  sort: number;
}

const cosm = (sort: number, id: string, rarity: rareza, price: number, modes: modo_item[], slots: ranura[]): item_catalogo => ({
  id, kind: 'cosmetico', rarity, price, modes, permanent: true, max_stock: 1, slots, sort,
});

/** Fase 1: cosméticos 1-9 y consumibles Reparación y Radio (los poderes, el Escudo y el Desvío llegan en las fases 2 y 3). */
export const catalogo_fase1: readonly item_catalogo[] = [
  cosm(1, 'pint_carbon', 'comun', 150, ['historia', 'cpu', 'online'], ['casco']),
  cosm(2, 'pint_coral', 'comun', 150, ['historia', 'cpu', 'online'], ['casco']),
  cosm(3, 'camu_niebla', 'rara', 600, ['historia', 'cpu', 'online'], ['casco']),
  cosm(4, 'camu_arrecife', 'rara', 600, ['historia', 'cpu', 'online'], ['casco']),
  cosm(5, 'estela_dorada', 'rara', 500, ['historia', 'cpu'], ['estela']),
  cosm(6, 'estela_aurora', 'epica', 1500, ['historia', 'cpu'], ['estela']),
  cosm(7, 'hund_geiser', 'rara', 600, ['historia', 'cpu', 'online'], ['hundimiento']),
  cosm(8, 'hund_fuegos', 'epica', 1500, ['historia', 'cpu', 'online'], ['hundimiento']),
  cosm(9, 'estilo_fantasma', 'legendaria', 4000, ['historia', 'cpu', 'online'], ['casco', 'estela', 'hundimiento']),
  { id: 'reparacion', kind: 'consumible', rarity: 'comun', price: 120, modes: ['historia'], permanent: false, max_stock: 10, slots: [], sort: 14 },
  { id: 'radio', kind: 'consumible', rarity: 'comun', price: 200, modes: ['historia'], permanent: false, max_stock: 10, slots: [], sort: 15 },
];

const equipo_historia = (sort: number, id: string, kind: 'poder' | 'consumible', rarity: rareza, price: number, max_stock: number): item_catalogo => ({
  id, kind, rarity, price, modes: ['historia'], permanent: false, max_stock, slots: [], sort,
});

/**
 * Fase 2 (migración 0013_artefactos_poderes.sql): poderes elementales y Escudo, solo para el modo historia. Consumibles (se gastan
 * al usarlos; lo no usado se devuelve). La variante «cpu» de la munición incendiaria y el Desvío llegan con la Fase 3.
 */
export const catalogo_fase2: readonly item_catalogo[] = [
  equipo_historia(10, 'poder_fuego', 'poder', 'rara', 400, 10),
  equipo_historia(11, 'poder_hielo', 'poder', 'rara', 400, 10),
  equipo_historia(12, 'poder_rayo', 'poder', 'epica', 900, 5),
  equipo_historia(13, 'poder_corrosion', 'poder', 'rara', 400, 10),
  equipo_historia(16, 'escudo', 'consumible', 'rara', 250, 5),
];

/** Catálogo completo vigente (Fase 1 + Fase 2 + Fase 3), por orden de `sort`. */
export const catalogo: readonly item_catalogo[] = [...catalogo_fase1, ...catalogo_fase2, ...catalogo_fase3].sort((x, y) => x.sort - y.sort);

export const item_por_id = (id: string): item_catalogo | undefined => catalogo.find((i) => i.id === id);

// --- Economía -----------------------------------------------------------------------------------------------------------

/** Tope de Anclas ganadas por día UTC (la bonificación diaria no cuenta). */
export const tope_diario_anclas = 400;
/** Bonificación por racha 1..7 (el ciclo se repite; se reinicia al saltar un día UTC). */
export const bonificacion_por_racha: readonly number[] = [25, 25, 30, 30, 40, 40, 75];
/** Tope diario de Anclas por repetir rutas ya completadas. */
export const tope_diario_repeticion = 150;
export const max_qty_compra = 99;

export type razon_libro = 'historia_conquista' | 'historia_estrella' | 'historia_repeticion' | 'bonificacion_diaria' | 'gasto_articulo';
export type origen_libro = 'ganada' | 'compra' | 'regalo' | 'reembolso' | 'ajuste' | 'gasto';

export interface asiento_premio {
  reason: Extract<razon_libro, 'historia_conquista' | 'historia_estrella' | 'historia_repeticion'>;
  importe: number;
}

export interface entrada_premio {
  nivel: 1 | 2 | 3;
  /** Estrellas obtenidas en esta ruta (0 si no se completó). */
  estrellas: number;
  completada: boolean;
  /** Mejor marca previa del país (`null` = primera conquista). */
  estrellas_previas: number | null;
  ganado_hoy: number;
  repeticion_hoy: number;
}

export interface premio {
  asientos: asiento_premio[];
  /** Total realmente acreditable (ya recortado por los topes). */
  total: number;
  /** ¿Algún importe se recortó por el tope diario? */
  tope_diario: boolean;
}

/**
 * Recompensas de historia (propuesta §4): conquista 100 + 50 × nivel la primera vez; 30 por estrella nueva sobre la mejor previa;
 * repetición 20 + 10 × nivel + 10 × estrellas solo si no hubo conquista ni estrellas nuevas (≤ 150/día). Derrotas e inválidas: 0.
 * Se aplican en ese orden contra el tope global de 400/día; lo que excede se recorta (el asiento de 0 no se crea).
 */
export function calcular_premio(e: entrada_premio): premio {
  if (!e.completada) return { asientos: [], total: 0, tope_diario: false };
  const previas = e.estrellas_previas ?? 0;
  const nuevas = Math.max(0, e.estrellas - previas);
  const bruto: asiento_premio[] = [];
  if (e.estrellas_previas === null) bruto.push({ reason: 'historia_conquista', importe: 100 + 50 * e.nivel });
  if (nuevas > 0) bruto.push({ reason: 'historia_estrella', importe: 30 * nuevas });
  if (e.estrellas_previas !== null && nuevas === 0) {
    bruto.push({ reason: 'historia_repeticion', importe: Math.min(20 + 10 * e.nivel + 10 * e.estrellas, Math.max(0, tope_diario_repeticion - e.repeticion_hoy)) });
  }
  let queda = Math.max(0, tope_diario_anclas - e.ganado_hoy);
  let recortado = false;
  const asientos: asiento_premio[] = [];
  for (const a of bruto) {
    const importe = Math.min(a.importe, queda);
    if (importe < a.importe) recortado = true;
    queda -= importe;
    if (importe > 0) asientos.push({ reason: a.reason, importe });
  }
  return { asientos, total: asientos.reduce((s, a) => s + a.importe, 0), tope_diario: recortado };
}

/** Racha y cuantía de la bonificación de hoy. `ultimo` y `hoy` son días UTC `YYYY-MM-DD`. */
export function calcular_bonificacion(ultimo: string | null, racha: number, hoy: string): { puede: boolean; racha: number; importe: number } {
  if (ultimo === hoy) return { puede: false, racha, importe: 0 };
  const ayer = dia_anterior(hoy);
  const nueva = ultimo === ayer ? (Math.max(1, racha) % bonificacion_por_racha.length) + 1 : 1;
  return { puede: true, racha: nueva, importe: bonificacion_por_racha[nueva - 1] };
}

export function dia_anterior(dia: string): string {
  const d = new Date(`${dia}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
export const dia_utc = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/**
 * Decisión del dueño: las Anclas NO se ganan jugando; solo se obtienen recargando. La fórmula de `calcular_premio` se conserva
 * (para reactivarla con `ANCLAS_POR_JUGAR=on` en el servidor), pero por defecto no se paga ninguna conquista, estrella ni repetición.
 */
export function calcular_premio_vigente(e: entrada_premio, por_jugar: boolean): premio {
  return por_jugar ? calcular_premio(e) : { asientos: [], total: 0, tope_diario: false };
}
