/**
 * Poderes elementales y Escudo del modo historia (Fase 2): números y funciones PURAS (sin DOM, sin red, sin aleatoriedad).
 * Los usa `src/engine/historia/simulacion.ts`; el servidor los ejecuta por reejecución, así que cliente y servidor coinciden.
 * Importaciones con `.js` (también las compila Vercel). Este módulo no importa nada del motor de historia (sin ciclos).
 *
 * Reglas (docs/artefactos/CONTRATO.md, «Fase 2»):
 *  - Escudo: tras usarlo absorbe los próximos `escudo_impactos` impactos al casco (sin límite de tiempo).
 *  - Fuego (munición incendiaria): `fuego_activo_ms` activa; cada disparo que impacta quema al objetivo `fuego_quema_ms`
 *    (1 de daño por segundo; no se acumula: un nuevo impacto solo refresca la duración).
 *  - Hielo (ola de hielo): `hielo_duracion_ms` con todo lo visible al `hielo_factor` de su velocidad.
 *  - Rayo: `rayo_dano` al objetivo más cercano al cursor y cadena a los `rayo_cadena_n` siguientes con `rayo_dano_cadena`.
 *  - Corrosión: el objetivo elegido pierde `corrosion_dano_tick` cada `corrosion_tick_ms` hasta `corrosion_dano_max`
 *    (jefe: `corrosion_dano_max_jefe`); no se acumula.
 *  - Los poderes elementales comparten un enfriamiento (`poder_enfriamiento_ms`); cada uno se usa UNA vez por ruta.
 */

export type tipo_poder = 'fuego' | 'hielo' | 'rayo' | 'corrosion';
export const tipos_poder: readonly tipo_poder[] = ['fuego', 'hielo', 'rayo', 'corrosion'];
/** Poderes que se aplican con un punto de la pantalla (los demás no llevan coordenadas). */
export const poderes_con_objetivo: readonly tipo_poder[] = ['rayo', 'corrosion'];

export const escudo_impactos = 2;

export const fuego_activo_ms = 12_000;
export const fuego_quema_ms = 3_000;
export const fuego_tick_ms = 1_000;
export const fuego_dano_tick = 1;

export const hielo_duracion_ms = 6_000;
export const hielo_factor = 0.5;

export const rayo_dano = 5;
export const rayo_dano_cadena = 2;
export const rayo_cadena_n = 2;

export const corrosion_tick_ms = 2_000;
export const corrosion_dano_tick = 1;
export const corrosion_dano_max = 4;
export const corrosion_dano_max_jefe = 2;

/** Tiempo mínimo entre dos poderes elementales distintos. */
export const poder_enfriamiento_ms = 3_000;

/** Punto candidato en coordenadas normalizadas de pantalla (la misma proyección que usa el disparo). */
export interface candidato {
  id: number;
  x: number;
  y: number;
  /** Profundidad (1 = horizonte, 0 = el barco): desempata. */
  z: number;
}

const distancia2 = (a: { x: number; y: number }, b: { x: number; y: number }): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

/** El candidato más cercano a un punto (desempate: menor z, luego menor id), excluyendo los ids dados. */
export function mas_cercano(candidatos: readonly candidato[], punto: { x: number; y: number }, excluir: ReadonlySet<number> = new Set()): candidato | undefined {
  let mejor: candidato | undefined;
  let d_mejor = Infinity;
  for (const c of candidatos) {
    if (excluir.has(c.id)) continue;
    const d = distancia2(c, punto);
    if (!mejor || d < d_mejor || (d === d_mejor && (c.z < mejor.z || (c.z === mejor.z && c.id < mejor.id)))) {
      mejor = c;
      d_mejor = d;
    }
  }
  return mejor;
}

export interface golpe_rayo {
  id: number;
  dano: number;
  /** 0 = objetivo principal; 1.. = cadena. */
  posicion: number;
}

/**
 * Rayo: objetivo principal = el más cercano al cursor; cada eslabón de la cadena = el más cercano al eslabón anterior
 * que aún no fue golpeado. Devuelve [] si no hay candidatos. El daño sobre el jefe nunca supera `rayo_dano` (5).
 */
export function golpes_rayo(candidatos: readonly candidato[], cursor: { x: number; y: number }, jefe_id?: number): golpe_rayo[] {
  const golpes: golpe_rayo[] = [];
  const usados = new Set<number>();
  let ref: { x: number; y: number } = cursor;
  for (let i = 0; i <= rayo_cadena_n; i++) {
    const c = mas_cercano(candidatos, ref, usados);
    if (!c) break;
    usados.add(c.id);
    const base = i === 0 ? rayo_dano : rayo_dano_cadena;
    golpes.push({ id: c.id, dano: c.id === jefe_id ? Math.min(base, rayo_dano) : base, posicion: i });
    ref = c;
  }
  return golpes;
}

/** Golpes de corrosión que caben en el objetivo (jefe: menos). */
export function ticks_corrosion(es_jefe: boolean): number {
  return Math.floor((es_jefe ? corrosion_dano_max_jefe : corrosion_dano_max) / corrosion_dano_tick);
}

/** Daño total máximo de un fuego sobre un mismo objetivo por UN impacto (sin refrescos). */
export const fuego_dano_max_por_impacto = Math.floor(fuego_quema_ms / fuego_tick_ms) * fuego_dano_tick;
