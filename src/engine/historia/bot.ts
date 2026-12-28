import { proyectar, type Simulacion, type objeto_sim } from './simulacion.js';

/** Elige el objeto más urgente (el más cercano al barco) y apunta a su centro; para pruebas y E2E. */
export function bot_apuntar(sim: Simulacion, error = 0): { x: number; y: number } | null {
  let objetivo: objeto_sim | undefined;
  for (const o of sim.objetos) {
    if (o.tipo === 'jefe' || Math.abs(o.x - sim.x_barco) > 1.4) continue; // inofensivo o aún no es la prioridad
    if (!objetivo || o.z < objetivo.z) objetivo = o;
  }
  objetivo ??= sim.jefe;
  if (!objetivo) return null;
  const p = proyectar(objetivo);
  return { x: p.x + error, y: p.y };
}

/** Obstáculos visibles que el Radio puede golpear (todos menos el jefe). */
export const umbral_radio_bot = 3;
/** El bot se mueve al carril de la caja cuando le faltan menos de 1,5 s (z < 0,15) para llegar al barco. */
const z_cambio_carril_bot = 0.15;

/** Un paso del bot: recoge cajas, usa el Radio con ≥ 3 obstáculos visibles y dispara. Úsese antes de `sim.paso()`. */
export function bot_jugar(sim: Simulacion, error = 0): void {
  let caja: (typeof sim.cajas)[number] | undefined;
  for (const c of sim.cajas) if (!caja || c.z < caja.z) caja = c;
  sim.cambiar_carril(caja && caja.z < z_cambio_carril_bot ? caja.carril : 0);
  if (sim.puede_radio && sim.objetos.filter((o) => o.tipo !== 'jefe').length >= umbral_radio_bot) sim.usar_radio();
  const p = bot_apuntar(sim, error);
  if (p) sim.disparar(p.x, p.y);
}
