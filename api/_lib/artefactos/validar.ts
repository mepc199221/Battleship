/** Validación pura de los cuerpos de artefactos: lista blanca de claves, tipos y rangos (400 `invalid_request`). */
import { max_qty_compra, ranuras, type ranura } from '../../../src/engine/artefactos/catalogo.js';
import { ApiError } from '../errores.js';

const mala = () => new ApiError('invalid_request', 'Petición no válida.');
const es_objeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const regex_item = /^[a-z0-9_]{1,40}$/;
const regex_uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function solo_claves(o: Record<string, unknown>, permitidas: string[]): void {
  if (Object.keys(o).some((k) => !permitidas.includes(k))) throw mala();
}

export function leer_compra(cuerpo: unknown): { item_id: string; qty: number; idem_key: string } {
  if (!es_objeto(cuerpo)) throw mala();
  solo_claves(cuerpo, ['item_id', 'qty', 'idem_key']);
  const { item_id, qty, idem_key } = cuerpo;
  if (typeof item_id !== 'string' || !regex_item.test(item_id)) throw mala();
  if (typeof qty !== 'number' || !Number.isInteger(qty) || qty < 1 || qty > max_qty_compra) throw mala();
  if (typeof idem_key !== 'string' || !regex_uuid.test(idem_key)) throw mala();
  return { item_id, qty, idem_key: idem_key.toLowerCase() };
}

export function leer_equipar(cuerpo: unknown): { slot: ranura; item_id: string | null } {
  if (!es_objeto(cuerpo)) throw mala();
  solo_claves(cuerpo, ['slot', 'item_id']);
  const { slot, item_id } = cuerpo;
  if (typeof slot !== 'string' || !(ranuras as readonly string[]).includes(slot)) throw mala();
  if (item_id !== null && (typeof item_id !== 'string' || !regex_item.test(item_id))) throw mala();
  return { slot: slot as ranura, item_id: item_id as string | null };
}

/** Sin cuerpo (o `{}`) para las acciones que no lo usan. */
export function leer_vacio(cuerpo: unknown): void {
  if (cuerpo === undefined || cuerpo === null) return;
  if (!es_objeto(cuerpo) || Object.keys(cuerpo).length > 0) throw mala();
}

export function leer_filtros(query: Record<string, string | string[] | undefined>): { kind?: string; mode?: string; rarity?: string } {
  const una = (k: string): string | undefined => {
    const v = query[k];
    if (v === undefined) return undefined;
    if (Array.isArray(v) || !/^[a-z]{1,20}$/.test(v)) throw mala();
    return v;
  };
  for (const k of Object.keys(query)) if (!['kind', 'mode', 'rarity', 'accion'].includes(k)) throw mala();
  return { kind: una('kind'), mode: una('mode'), rarity: una('rarity') };
}

/** Cursor del historial de salas «artefactos»: `<ms>_<room_id>` (lo emite el servidor). */
export function leer_cursor_partidas(query: Record<string, string | string[] | undefined>): { antes_ms: number; antes_sala: string } | null {
  for (const k of Object.keys(query)) if (!['cursor', 'accion'].includes(k)) throw mala();
  const c = query.cursor;
  if (c === undefined) return null;
  const m = typeof c === 'string' ? /^(\d{1,15})_([0-9a-f-]{36})$/i.exec(c) : null;
  if (!m || !regex_uuid.test(m[2])) throw new ApiError('invalid_cursor', 'Cursor no válido.');
  return { antes_ms: Number(m[1]), antes_sala: m[2].toLowerCase() };
}

export function leer_cursor(query: Record<string, string | string[] | undefined>): number | null {
  for (const k of Object.keys(query)) if (!['cursor', 'accion'].includes(k)) throw mala();
  const c = query.cursor;
  if (c === undefined) return null;
  if (Array.isArray(c) || !/^\d{1,15}$/.test(c)) throw new ApiError('invalid_cursor', 'Cursor no válido.');
  return Number(c);
}
