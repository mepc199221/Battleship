// Estética del juego: verde radar sobre fondo casi negro, ámbar para énfasis; tipografías del proyecto.
export const C = {
  fondo: '#030a07',
  fondo2: '#06130d',
  panel: 'rgba(3,10,7,0.88)',
  radar: '#4ade80',
  radar_claro: '#86efac',
  radar_oscuro: '#17502f',
  verde: '#22c55e',
  ambar: '#fbbf24',
  alerta: '#f87171',
};
export const FUENTE_DISPLAY = 'Bahnschrift, "DIN Condensed", "Arial Narrow", Impact, Haettenschweiler, sans-serif';
export const FUENTE_MONO = '"Share Tech Mono", ui-monospace, Consolas, monospace';
export const glow = (color: string, n = 1) => `0 0 ${12 * n}px ${color}, 0 0 ${34 * n}px ${color}66`;
