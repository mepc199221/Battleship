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

/** Un paso del bot: dispara si puede. Úsese antes de `sim.paso()`. */
export function bot_jugar(sim: Simulacion, error = 0): void {
  const p = bot_apuntar(sim, error);
  if (p) sim.disparar(p.x, p.y);
}
