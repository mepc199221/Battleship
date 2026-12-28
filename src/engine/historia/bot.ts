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

/**
 * Bot con equipo (Fase 2; para pruebas, balance y E2E). Reglas simples y deterministas:
 *  - Escudo: al ver un impacto inminente (objeto a punto de llegar al carril del barco).
 *  - Reparación: con el casco ≤ 3.
 *  - Hielo: con ≥ 3 obstáculos a menos de 0,6 de profundidad.
 *  - Fuego: cuando aparece el jefe.
 *  - Rayo: con ≥ 3 obstáculos a la vista (apunta al más urgente) o contra el jefe.
 *  - Corrosión: sobre el obstáculo con más vida que ya esté a menos de 0,6 de profundidad, si junto a otro (≥ 2 y ≥ 6 de vida).
 * Se llama antes de `bot_jugar` (que gestiona carril, Radio y disparo) y antes de `sim.paso()`.
 */
export function bot_usar_equipo(sim: Simulacion): void {
  if (sim.terminada) return;
  const obstaculos = sim.objetos.filter((o) => o.tipo !== 'jefe');
  if (sim.puede_usar('escudo') && obstaculos.some((o) => o.z < 0.2 && Math.abs(o.x - sim.x_barco) < 0.9)) sim.usar_escudo();
  if (sim.casco <= 3 && sim.puede_reparar) sim.usar_reparacion();
  if (sim.puede_usar('hielo') && obstaculos.filter((o) => o.z < 0.6).length >= 3) sim.usar_hielo();
  if (sim.puede_usar('fuego') && sim.jefe) sim.usar_fuego();
  if (sim.puede_usar('rayo')) {
    const p = obstaculos.length >= 3 || sim.jefe ? bot_apuntar(sim) : null;
    if (p) sim.usar_rayo(p.x, p.y);
  }
  if (sim.puede_usar('corrosion')) {
    let gordo: objeto_sim | undefined;
    const cerca = obstaculos.filter((o) => o.z < 0.6);
    for (const o of cerca) if (o.vida >= 6 && (!gordo || o.vida > gordo.vida)) gordo = o;
    if (gordo && cerca.length >= 2) {
      const p = proyectar(gordo);
      sim.usar_corrosion(p.x, p.y);
    }
  }
}
