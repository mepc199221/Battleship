/** Validación pura de los cuerpos de recargas: lista blanca de claves, tipos y rangos (400 `invalid_request`). El cliente jamás envía importes. */
import { ApiError } from '../errores.js';
import { metodos_publicos, type metodo_publico } from './config.js';

const mala = () => new ApiError('invalid_request', 'Petición no válida.');
const es_objeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const regex_uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const regex_paquete = /^[a-z0-9_]{1,40}$/;

function solo_claves(o: Record<string, unknown>, permitidas: string[]): void {
  if (Object.keys(o).some((k) => !permitidas.includes(k))) throw mala();
}

export function leer_crear(cuerpo: unknown): { paquete_id: string; metodo: metodo_publico; idem_key: string; terminos: string | null } {
  if (!es_objeto(cuerpo)) throw mala();
  solo_claves(cuerpo, ['paquete_id', 'metodo', 'idem_key', 'terminos']); // cualquier importe o cantidad = 400
  const { paquete_id, metodo, idem_key, terminos } = cuerpo;
  if (typeof paquete_id !== 'string' || !regex_paquete.test(paquete_id)) throw mala();
  if (typeof metodo !== 'string' || !(metodos_publicos as readonly string[]).includes(metodo)) throw mala();
  if (typeof idem_key !== 'string' || !regex_uuid.test(idem_key)) throw mala();
  if (terminos !== undefined && (typeof terminos !== 'string' || !/^[A-Za-z0-9_.-]{1,40}$/.test(terminos))) throw mala();
  return { paquete_id, metodo: metodo as metodo_publico, idem_key: idem_key.toLowerCase(), terminos: (terminos as string | undefined) ?? null };
}

export function leer_ref_query(query: Record<string, string | string[] | undefined>): string {
  for (const k of Object.keys(query)) if (!['ref', 'accion'].includes(k)) throw mala();
  const r = query.ref;
  if (typeof r !== 'string' || !regex_uuid.test(r)) throw mala();
  return r.toLowerCase();
}

export function leer_ves_referencia(cuerpo: unknown): { ref: string; referencia: unknown; fecha: unknown } {
  if (!es_objeto(cuerpo)) throw mala();
  solo_claves(cuerpo, ['ref', 'referencia', 'fecha']);
  if (typeof cuerpo.ref !== 'string' || !regex_uuid.test(cuerpo.ref)) throw mala();
  return { ref: cuerpo.ref.toLowerCase(), referencia: cuerpo.referencia, fecha: cuerpo.fecha };
}

export function leer_resolver(cuerpo: unknown): { ref: string; decision: 'confirmar' | 'rechazar'; monto_ves: unknown } {
  if (!es_objeto(cuerpo)) throw mala();
  solo_claves(cuerpo, ['ref', 'decision', 'monto_ves']);
  if (typeof cuerpo.ref !== 'string' || !regex_uuid.test(cuerpo.ref)) throw mala();
  if (cuerpo.decision !== 'confirmar' && cuerpo.decision !== 'rechazar') throw mala();
  return { ref: cuerpo.ref.toLowerCase(), decision: cuerpo.decision, monto_ves: cuerpo.monto_ves };
}

export function leer_sin_cuerpo(cuerpo: unknown, query: Record<string, string | string[] | undefined> = {}): void {
  if (cuerpo !== undefined && cuerpo !== null && (!es_objeto(cuerpo) || Object.keys(cuerpo).length > 0)) throw mala();
  for (const k of Object.keys(query)) if (k !== 'accion') throw mala();
}
