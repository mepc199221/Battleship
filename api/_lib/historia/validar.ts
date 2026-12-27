/** Validación pura del cuerpo de `fin` y de las reglas anti-trampa. Sin E/S. */
import { ApiError } from '../errores.js';
import type { EntradaRuta } from './tipos.js';
import { duracion_max_abierta_ms, duracion_ruta_ms } from './tipos.js';

export const max_eventos = 600;
export const max_cuerpo_bytes = 64 * 1024;
export const margen_tiempo_ms = 5000;
export const fraccion_duracion_minima = 0.8;
/** Cadencia máxima sostenida: 3,2 disparos/s medida en ventanas de 5 s (16 disparos). */
export const ventana_cadencia_ms = 5000;
export const max_disparos_ventana = 16;

const regex_uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const es_uuid = (v: unknown): v is string => typeof v === 'string' && regex_uuid.test(v);

const mala = (mensaje: string) => new ApiError('invalid_request', mensaje);
/** Trampa o datos imposibles: la partida se invalida. */
export const imposible = () => new ApiError('invalid_run', 'La partida no es válida.');

const es_objeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Forma del cuerpo (400 sin tocar la partida): tipos, tamaños y números finitos. */
export function leer_cuerpo_fin(cuerpo: unknown): { run_id: string; disparos: EntradaRuta['disparos']; carriles: EntradaRuta['carriles'] } {
  if (!es_objeto(cuerpo)) throw mala('Cuerpo no válido.');
  if (!es_uuid(cuerpo.run_id)) throw mala('Partida no válida.');
  let tamano = 0;
  try {
    tamano = JSON.stringify(cuerpo).length;
  } catch {
    throw mala('Cuerpo no válido.');
  }
  if (tamano > max_cuerpo_bytes) throw mala('Cuerpo demasiado grande.');
  const eventos = cuerpo.eventos;
  const carril = cuerpo.carril ?? [];
  if (!Array.isArray(eventos) || !Array.isArray(carril)) throw mala('Eventos no válidos.');
  if (eventos.length > max_eventos || carril.length > max_eventos) throw mala('Demasiados eventos.');
  const disparos = eventos.map((e) => {
    if (!es_objeto(e) || !Number.isFinite(e.t) || !Number.isFinite(e.x) || !Number.isFinite(e.y)) throw mala('Evento no válido.');
    return { t: e.t as number, x: e.x as number, y: e.y as number };
  });
  const carriles = carril.map((e) => {
    if (!es_objeto(e) || !Number.isFinite(e.t) || (e.c !== -1 && e.c !== 0 && e.c !== 1)) throw mala('Evento no válido.');
    return { t: e.t as number, c: e.c as -1 | 0 | 1 };
  });
  return { run_id: cuerpo.run_id, disparos, carriles };
}

/** Reglas anti-trampa (422 `invalid_run`): tiempos, coordenadas, cadencia y duración real. */
export function comprobar_trampas(disparos: EntradaRuta['disparos'], carriles: EntradaRuta['carriles'], nivel: 1 | 2 | 3, real_ms: number): void {
  const ruta = duracion_ruta_ms(nivel);
  if (real_ms < ruta * fraccion_duracion_minima || real_ms > duracion_max_abierta_ms(nivel)) throw imposible();
  const limite = ruta + margen_tiempo_ms;
  for (const lista of [disparos, carriles]) {
    let previo = -Infinity;
    for (const e of lista) {
      if (e.t < 0 || e.t > limite || e.t <= previo) throw imposible();
      previo = e.t;
    }
  }
  for (const d of disparos) if (d.x < -1 || d.x > 1 || d.y < -1 || d.y > 1) throw imposible();
  // Ventana deslizante: ningún tramo de 5 s admite más de 16 disparos.
  for (let i = max_disparos_ventana; i < disparos.length; i++) {
    if (disparos[i].t - disparos[i - max_disparos_ventana].t < ventana_cadencia_ms) throw imposible();
  }
}
