/** Validación pura del cuerpo de `fin` y de las reglas anti-trampa. Sin E/S. */
import { ApiError } from '../errores.js';
import type { EntradaRuta, tipo_equipo, uso_equipo } from './tipos.js';
import { prorroga_jefe_s } from '../../../src/engine/historia/tipos.js';
import { duracion_max_abierta_ms, duracion_ruta_ms } from './tipos.js';

export const max_eventos = 600;
/** Máximo de usos de consumibles por partida (≤ 4 equipados + 2 radios recogibles del nivel 3; ninguna ruta legítima necesita más). */
export const max_usos = 6;
export const max_cuerpo_bytes = 64 * 1024;
/** Tiempo extra tras el final de la ruta: el jefe puede caer hasta la prórroga del motor (25 s), no solo 5 s. */
export const margen_tiempo_ms = prorroga_jefe_s * 1000;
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

const items_uso: readonly tipo_equipo[] = ['radio', 'reparacion', 'escudo', 'fuego', 'hielo', 'rayo', 'corrosion'];
const items_con_objetivo: readonly tipo_equipo[] = ['rayo', 'corrosion'];

/** Forma del cuerpo (400 sin tocar la partida): tipos, tamaños y números finitos. */
export function leer_cuerpo_fin(cuerpo: unknown): { run_id: string; disparos: EntradaRuta['disparos']; carriles: EntradaRuta['carriles']; usos: uso_equipo[] } {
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
  const usos_crudos = cuerpo.usos ?? []; // opcional: los clientes anteriores al Radio no lo envían
  if (!Array.isArray(eventos) || !Array.isArray(carril) || !Array.isArray(usos_crudos)) throw mala('Eventos no válidos.');
  if (usos_crudos.length > max_usos) throw mala('Demasiados usos.');
  if (eventos.length > max_eventos || carril.length > max_eventos) throw mala('Demasiados eventos.');
  const disparos = eventos.map((e) => {
    if (!es_objeto(e) || !Number.isFinite(e.t) || !Number.isFinite(e.x) || !Number.isFinite(e.y)) throw mala('Evento no válido.');
    return { t: e.t as number, x: e.x as number, y: e.y as number };
  });
  const carriles = carril.map((e) => {
    if (!es_objeto(e) || !Number.isFinite(e.t) || (e.c !== -1 && e.c !== 0 && e.c !== 1)) throw mala('Evento no válido.');
    return { t: e.t as number, c: e.c as -1 | 0 | 1 };
  });
  const usos = usos_crudos.map((e) => {
    if (!es_objeto(e) || !Number.isFinite(e.t)) throw mala('Evento no válido.');
    if (e.item !== undefined && !items_uso.includes(e.item as tipo_equipo)) throw mala('Evento no válido.');
    // Sin `item` = Radio (clientes anteriores): el uso se conserva tal cual para que el motor reciba lo mismo que antes.
    if (e.item === undefined) return { t: e.t as number };
    const item = e.item as tipo_equipo;
    // Solo Rayo y Corrosión llevan cursor; en los demás se ignora. Si falta o no es finito, el motor lo rechaza (422).
    if (!items_con_objetivo.includes(item)) return { t: e.t as number, item };
    if ((e.x !== undefined && !Number.isFinite(e.x)) || (e.y !== undefined && !Number.isFinite(e.y))) throw mala('Evento no válido.');
    return { t: e.t as number, item, ...(typeof e.x === 'number' ? { x: e.x } : {}), ...(typeof e.y === 'number' ? { y: e.y } : {}) };
  });
  return { run_id: cuerpo.run_id, disparos, carriles, usos };
}

/** Reglas anti-trampa (422 `invalid_run`) previas al motor: tiempos, coordenadas, cadencia y máximo abierto. */
export function comprobar_trampas(disparos: EntradaRuta['disparos'], carriles: EntradaRuta['carriles'], nivel: 1 | 2 | 3, real_ms: number, usos: { t: number; item?: string; x?: number; y?: number }[] = []): void {
  const ruta = duracion_ruta_ms(nivel);
  if (real_ms > duracion_max_abierta_ms(nivel)) throw imposible();
  const limite = ruta + margen_tiempo_ms;
  for (const lista of [disparos, carriles, usos]) {
    let previo = -Infinity;
    let item_previo = '';
    for (const e of lista) {
      const item = (e as { item?: string }).item ?? 'radio';
      // Tiempos estrictamente crecientes. Única excepción: dos usos de equipo DISTINTOS pueden caer en el mismo instante
      // (p. ej. Escudo y Hielo en el mismo paso); el motor decide si cada uno es posible.
      const mismo_instante_ok = lista === usos && e.t === previo && item !== item_previo;
      if (e.t < 0 || e.t > limite || (e.t <= previo && !mismo_instante_ok)) throw imposible();
      previo = e.t;
      item_previo = item;
    }
  }
  for (const d of disparos) if (d.x < -1 || d.x > 1 || d.y < -1 || d.y > 1) throw imposible();
  for (const u of usos) if ((u.x !== undefined && (u.x < -1 || u.x > 1)) || (u.y !== undefined && (u.y < -1 || u.y > 1))) throw imposible();
  // Ventana deslizante: ningún tramo de 5 s admite más de 16 disparos.
  for (let i = max_disparos_ventana; i < disparos.length; i++) {
    if (disparos[i].t - disparos[i - max_disparos_ventana].t < ventana_cadencia_ms) throw imposible();
  }
}

/**
 * El tiempo real transcurrido debe ser ≥ 80 % del tiempo SIMULADO de la partida (no de la ruta entera):
 * una derrota rápida es legítima y una victoria exige ≈ lo que dura su simulación.
 */
export function comprobar_duracion_real(real_ms: number, duracion_simulada_ms: number): void {
  if (real_ms < duracion_simulada_ms * fraccion_duracion_minima) throw imposible();
}
