/**
 * Tasa de cambio USD→VES con proveedor enchufable. Ni la URL del proveedor ni ningún valor de tasa están en el código: salen de
 * variables de entorno del servidor (`TASA_VES_URL` + `TASA_VES_CAMPO`; respaldo o anulación del dueño: `TASA_VES_MANUAL` con su
 * `TASA_VES_MANUAL_AT`). Reglas:
 *  - Se cachea con marca de tiempo (memoria de la instancia + última tasa aceptada en la base). Dentro del TTL no se vuelve a pedir.
 *  - Si el proveedor falla o su tasa es absurda (≤ 0, no numérica, salto mayor que `TASA_VES_SALTO_MAX_PCT` respecto a la anterior), se
 *    ignora y se usa la última tasa aceptada mientras no supere `TASA_VES_MAX_EDAD_H`, o la manual del dueño (que sí confirma un salto).
 *  - Sin tasa vigente: `tasa_no_disponible` y el pago en VES no se ofrece. Nunca se adivina una tasa.
 *  - Los cambios quedan en `recarga_tasa` (tasa y fuente, sin datos de usuarios).
 */
import { ApiError } from '../errores.js';
import { leer_config, type config_recargas, type entorno } from './config.js';
import type { almacen_recargas, tasa_vigente } from './tipos.js';
import { parsear_tasa } from './ves.js';

export interface deps_tasa {
  almacen: Pick<almacen_recargas, 'tasa_ultima' | 'tasa_guardar'>;
  fetch: typeof fetch;
  ahora(): number;
  env?(): entorno;
  /** Evento sin datos sensibles (p. ej. `tasa_salto_rechazado`). */
  registrar?(evento: string): void;
}

const h = 3_600_000;
const min = 60_000;

/** Lee `a.b.c` dentro de un JSON. */
export function leer_campo(json: unknown, ruta: string | null): unknown {
  if (!ruta) return json;
  let v: unknown = json;
  for (const p of ruta.split('.')) {
    if (typeof v !== 'object' || v === null || !Object.hasOwn(v, p)) return undefined;
    v = (v as Record<string, unknown>)[p];
  }
  return v;
}

export function crear_servicio_tasa(deps: deps_tasa) {
  let cache: tasa_vigente | null = null;
  const reg = (e: string) => deps.registrar?.(e);
  const cfg = (): config_recargas['tasa'] => leer_config(deps.env?.() ?? process.env).tasa;

  async function pedir(c: config_recargas['tasa']): Promise<number | null> {
    if (!c.url) return null;
    const r = await deps.fetch(c.url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(4000) });
    if (!r.ok) return null;
    const json: unknown = await r.json();
    if (typeof json === 'object' && json !== null && !c.campo) return null; // un objeto sin campo indicado es ambiguo: no se adivina
    return parsear_tasa(leer_campo(json, c.campo));
  }

  function manual(c: config_recargas['tasa'], ahora: number): tasa_vigente | null {
    if (!c.manual || !c.manual_at) return null; // sin fecha no se puede saber si está vigente
    const t = parsear_tasa(c.manual);
    const ts = Date.parse(c.manual_at);
    if (!t || !Number.isFinite(ts) || ts > ahora + h || ahora - ts > c.max_edad_h * h) return null;
    return { tasa_micro: t, ts, fuente: 'manual' };
  }

  async function ultima_guardada(): Promise<tasa_vigente | null> {
    if (cache) return cache;
    const u = await deps.almacen.tasa_ultima().catch(() => null);
    return u ? { tasa_micro: u.tasa_micro, ts: u.creada_ms, fuente: u.fuente } : null;
  }

  async function fijar(t: tasa_vigente, guardar: boolean): Promise<tasa_vigente> {
    cache = t;
    if (guardar) await deps.almacen.tasa_guardar(t.tasa_micro, t.fuente).catch(() => reg('tasa_no_guardada'));
    return t;
  }

  async function obtener(): Promise<tasa_vigente> {
    const c = cfg();
    const ahora = deps.ahora();
    const man = manual(c, ahora);
    if (c.solo_manual) {
      if (!man) throw new ApiError('tasa_no_disponible', 'Tasa no disponible.');
      return fijar(man, cache?.tasa_micro !== man.tasa_micro);
    }
    const ultima = await ultima_guardada();
    // Una tasa manual más reciente que la guardada (el dueño confirmó un cambio) tiene prioridad sobre la caché.
    if (ultima && ahora - ultima.ts <= c.ttl_min * min && !(man && man.ts > ultima.ts && man.tasa_micro !== ultima.tasa_micro)) return ultima;

    if (c.url) {
      try {
        const nueva = await pedir(c);
        if (nueva === null) reg('tasa_proveedor_invalida');
        else if (ultima && (Math.abs(nueva - ultima.tasa_micro) / ultima.tasa_micro) * 100 > c.salto_max_pct) reg('tasa_salto_rechazado');
        else return await fijar({ tasa_micro: nueva, ts: ahora, fuente: 'proveedor' }, true);
      } catch {
        reg('tasa_proveedor_caido');
      }
    }
    // El proveedor no sirvió: última tasa aceptada si aún vale, salvo que la manual del dueño sea más reciente.
    if (ultima && ahora - ultima.ts <= c.max_edad_h * h && !(man && man.ts > ultima.ts)) return ultima;
    if (man) return fijar(man, ultima?.tasa_micro !== man.tasa_micro || ultima?.fuente !== 'manual');
    throw new ApiError('tasa_no_disponible', 'Tasa no disponible.');
  }

  return {
    obtener,
    /** `null` si no hay tasa vigente (el pago en VES no se ofrece). */
    async disponible(): Promise<tasa_vigente | null> {
      try {
        return await obtener();
      } catch (e) {
        if (e instanceof ApiError && e.code === 'tasa_no_disponible') return null;
        throw e;
      }
    },
    /** Solo pruebas: olvida la caché. */
    olvidar(): void {
      cache = null;
    },
  };
}

export type servicio_tasa = ReturnType<typeof crear_servicio_tasa>;
