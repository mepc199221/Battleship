import { create_rng } from '../rng.js';
import {
  caja_cierre_ms, caja_inicio_ms, caja_separacion_ms, caja_viaje_ms, cajas_por_nivel, duracion_ruta_s, jefe_antes_fin_s,
  type aparicion, type caja_ruta, type carril, type nivel_ruta, type ruta, type tipo_caja,
} from './tipos.js';

export { vida_para } from './tipos.js';

const inicio_ms = 3000;
/** Margen entre la última aparición y el jefe. */
const hueco_jefe_ms = 6000;

/**
 * Cajas de recompensa: generador aleatorio PROPIO (no consume el de los obstáculos, así su calendario no cambia).
 * Aparición en [6 s, duración − 25 s − 10 s de viaje] ⇒ llegan al barco antes de los últimos 25 s; separación ≥ 12 s.
 */
export function generar_cajas(semilla: number, nivel: nivel_ruta): caja_ruta[] {
  const n = cajas_por_nivel[nivel];
  const tipos: tipo_caja[] = [...Array<tipo_caja>(n.reparacion).fill('reparacion'), ...Array<tipo_caja>(n.radio).fill('radio')];
  if (tipos.length === 0) return [];
  const rng = create_rng((Math.imul(semilla >>> 0, 0x85ebca6b) ^ Math.imul(nivel, 0xc2b2ae35) ^ 0x5bd1e995) >>> 0);
  for (let i = tipos.length - 1; i > 0; i--) {
    const j = rng.next_int(i + 1);
    [tipos[i], tipos[j]] = [tipos[j], tipos[i]];
  }
  const ultimo = duracion_ruta_s[nivel] * 1000 - caja_cierre_ms - caja_viaje_ms;
  const holgura = ultimo - caja_inicio_ms - (tipos.length - 1) * caja_separacion_ms;
  const desplazamientos = tipos.map(() => Math.round(rng.next() * holgura)).sort((a, b) => a - b);
  return tipos.map((tipo, k) => ({
    id: k + 1,
    t_ms: caja_inicio_ms + k * caja_separacion_ms + desplazamientos[k],
    tipo,
    carril: (rng.next_int(3) - 1) as carril,
  }));
}

/**
 * Genera la ruta de una semilla y un nivel: oleadas crecientes y el jefe al final.
 * Determinista: la misma pareja (semilla, nivel) da siempre la misma ruta.
 */
export function generar_ruta(semilla: number, nivel: nivel_ruta): ruta {
  // El nivel entra en la semilla para que rutas del mismo número de semilla difieran entre niveles.
  const rng = create_rng((Math.imul(semilla >>> 0, 2654435761) ^ (nivel * 0x9e3779b1)) >>> 0);
  const duracion_ms = duracion_ruta_s[nivel] * 1000;
  const jefe_ms = duracion_ms - jefe_antes_fin_s * 1000;
  const oleadas = 4 + nivel;
  const ventana = jefe_ms - hueco_jefe_ms - inicio_ms;
  const paso = ventana / oleadas;
  const apariciones: aparicion[] = [];
  const oleadas_ms: number[] = [];
  let id = 1;
  for (let k = 0; k < oleadas; k++) {
    const t0 = Math.round(inicio_ms + k * paso);
    oleadas_ms.push(t0);
    const cantidad = 2 + Math.floor(k * (0.6 + 0.1 * nivel));
    let t = t0;
    for (let n = 0; n < cantidad; n++) {
      const r = rng.next();
      const tipo = k === 0 ? (r < 0.45 ? 'roca' : 'barco') : r < 0.3 ? 'roca' : r < 0.65 ? 'barco' : 'misil';
      const c = (rng.next_int(3) - 1) as carril;
      const fase = Math.round(rng.next() * 628) / 100;
      apariciones.push({ id: id++, t_ms: t, tipo, carril: c, fase, oleada: k });
      t += Math.round(1000 + rng.next() * 1200);
    }
  }
  apariciones.sort((a, b) => a.t_ms - b.t_ms || a.id - b.id);
  return { semilla, nivel, duracion_ms, apariciones, cajas: generar_cajas(semilla, nivel), oleadas_ms, jefe_ms };
}
