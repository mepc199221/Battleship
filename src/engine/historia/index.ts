import { Simulacion } from './simulacion.js';
import { duracion_ruta_s, prorroga_jefe_s, tiempo_paso_ms, type EntradaRuta, type ResultadoRuta, type tipo_equipo } from './tipos.js';

export type { EntradaRuta, ResultadoRuta } from './tipos.js';
export { generar_ruta, generar_cajas } from './rutas.js';
export { Simulacion, proyectar, proyectar_caja, pantalla_barco, max_cambios_carril } from './simulacion.js';
export type { evento_sim, objeto_sim, caja_sim, pantalla_objeto } from './simulacion.js';
export { calcular_puntos, calcular_estrellas, precision_de } from './puntuacion.js';
export * from './tipos.js';
export * from '../artefactos/elementos.js';

/**
 * Reejecuta una ruta completa de forma determinista. El servidor usa esta función para validar el resultado.
 * Misma entrada ⇒ mismo resultado: sin Math.random ni Date.
 */
export function simular_ruta(e: EntradaRuta): ResultadoRuta {
  const nivel = e.nivel === 2 || e.nivel === 3 ? e.nivel : 1;
  const sim = new Simulacion(e.semilla >>> 0, nivel, e.equipo);
  type ev = { t: number; orden: number; uso?: boolean; item?: tipo_equipo; carril?: number; x?: number; y?: number };
  const eventos: ev[] = [
    ...e.carriles.map((c) => ({ t: c.t, orden: 0, carril: c.c })),
    ...(e.usos ?? []).map((u) => ({ t: u.t, orden: 1, uso: true, item: u.item, x: u.x, y: u.y })),
    ...e.disparos.map((d) => ({ t: d.t, orden: 2, x: d.x, y: d.y })),
  ]
    .filter((v) => Number.isFinite(v.t) && v.t >= 0)
    .sort((a, b) => a.t - b.t || a.orden - b.orden); // estable: conserva el orden original a igual t
  const limite_pasos = Math.ceil(((duracion_ruta_s[nivel] + prorroga_jefe_s) * 1000) / (1000 / 60)) + 2;
  let i = 0;
  while (!sim.terminada && sim.paso_n <= limite_pasos) {
    const t = tiempo_paso_ms(sim.paso_n);
    while (i < eventos.length && eventos[i].t <= t) {
      const v = eventos[i++];
      if (v.carril !== undefined) sim.cambiar_carril(v.carril);
      else if (v.uso) sim.usar(v.item ?? 'radio', v.x, v.y); // un `item` desconocido no hace nada (y el servidor lo trata como uso imposible)
      else sim.disparar(v.x as number, v.y as number);
    }
    sim.paso();
  }
  return sim.resultado();
}
