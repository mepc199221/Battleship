/** Simulación de balance de la Fase 2 (bot determinista). Uso: `node scripts/balance_poderes.mjs [semillas=300] [nivel=3]`. */
import { Simulacion, type equipo_ruta } from '../src/engine/historia/index.js';
import { bot_jugar, bot_usar_equipo } from '../src/engine/historia/bot.js';

const N = Number(process.argv[2] ?? 300);
const nivel = Number(process.argv[3] ?? 3) as 1 | 2 | 3;

function jugar(semilla: number, equipo?: equipo_ruta) {
  const sim = new Simulacion(semilla, nivel, equipo);
  let n = 0;
  while (!sim.terminada && n++ < 60 * 200) {
    bot_usar_equipo(sim);
    bot_jugar(sim);
    sim.paso();
  }
  return sim;
}

const configuraciones: [string, equipo_ruta | undefined][] = [
  ['sin equipo', undefined],
  ['escudo', { escudo: 1 }], ['reparacion x2', { reparacion: 2 }], ['radio x2', { radio: 2 }],
  ['fuego', { fuego: 1 }], ['hielo', { hielo: 1 }], ['rayo', { rayo: 1 }], ['corrosion', { corrosion: 1 }],
  ['hielo+rayo', { hielo: 1, rayo: 1 }], ['escudo+hielo', { escudo: 1, hielo: 1 }],
  ['escudo+hielo+rep2', { escudo: 1, hielo: 1, reparacion: 2 }], ['escudo+rayo+rep2', { escudo: 1, rayo: 1, reparacion: 2 }],
  ['rayo+fuego+radio2', { rayo: 1, fuego: 1, radio: 2 }], ['escudo+fuego+rep2', { escudo: 1, fuego: 1, reparacion: 2 }],
  ['(NO permitido) 4 poderes', { fuego: 1, hielo: 1, rayo: 1, corrosion: 1 }],
  ['(NO permitido) escudo+3 poderes', { escudo: 1, fuego: 1, hielo: 1, rayo: 1 }],
];
console.log(`nivel ${nivel}, ${N} semillas`);
console.log('configuración'.padEnd(34), 'gana%', '3est%', 'casco', 'dur_s', 'puntos', 'pmax');
for (const [nombre, eq] of configuraciones) {
  let g = 0, e3 = 0, c = 0, d = 0, p = 0, pm = 0;
  for (let k = 0; k < N; k++) {
    const r = jugar(1000 + k * 7919, eq).resultado();
    if (r.completada) { g++; d += r.duracion_ms / 1000; }
    if (r.estrellas === 3) e3++;
    c += r.casco; p += r.puntos; pm = Math.max(pm, r.puntos);
  }
  console.log(nombre.padEnd(34), (100 * g / N).toFixed(1).padStart(5), (100 * e3 / N).toFixed(1).padStart(5), (c / N).toFixed(2), (d / Math.max(1, g)).toFixed(1), (p / N).toFixed(0), pm.toFixed(0));
}
