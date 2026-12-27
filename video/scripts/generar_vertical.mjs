// Audio y plan del clip vertical: voz edge-tts (es-MX-JorgeNeural a velocidad natural; servicio no oficial, ver docs), efectos y música
// sintetizados, «ducking» y normalización a ~-14 LUFS. Salidas en video/public/generado: plan_vertical.json y mezcla_vertical.wav.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SR, escribir_wav, leer_wav, limitar, pico, sumar } from './lib/dsp.mjs';
import { ff } from './lib/ffmpeg.mjs';
import { bucle_musica } from './lib/musica.mjs';
import { catalogo } from './lib/sfx.mjs';
import { preparar_voz } from './lib/voz.mjs';
import { FRASES_V, construir_plan_vertical } from './plan_vertical.mjs';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const gen = join(raiz, 'public', 'generado');
const voz_id = process.env.VOZ_LATAM ?? 'es-MX-JorgeNeural';
const cache = join(gen, 'edge_v');
mkdirSync(cache, { recursive: true });
const datos = JSON.parse(readFileSync(join(gen, 'marcas.json'), 'utf8'));

writeFileSync(join(gen, 'frases_v.json'), JSON.stringify(Object.entries(FRASES_V).map(([id, f]) => ({ id, voz: f.texto })), null, 1), 'utf8');
const py = join(raiz, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
if (!existsSync(py)) throw new Error('Falta video/.venv con edge-tts (python -m venv .venv && .venv/Scripts/pip install edge-tts)');
const r = spawnSync(py, [join(raiz, 'scripts', 'voces_edge.py'), join(gen, 'frases_v.json'), cache, voz_id], { stdio: 'inherit', env: { ...process.env, VOZ_RATE: '+0%', PYTHONIOENCODING: 'utf-8' } });
if (r.status !== 0) {
  console.error('edge-tts falló (¿sin conexión?).');
  process.exit(1);
}
const voces = {};
const dur = {};
for (const id of Object.keys(FRASES_V)) {
  const wav = join(cache, voz_id, `${id}.wav`);
  ff(['-i', join(cache, voz_id, `${id}.mp3`), '-ar', String(SR), '-ac', '1', '-c:a', 'pcm_s16le', wav]);
  voces[id] = preparar_voz(leer_wav(wav));
  dur[id] = voces[id].length / SR;
}
const plan = construir_plan_vertical(datos, dur);
if (plan.duracion > 20) console.warn(`AVISO: el clip dura ${plan.duracion.toFixed(1)} s (> 20 s)`);
const N = Math.round(plan.duracion * SR);
const efectos = catalogo();
const voz = new Float32Array(N);
for (const n of plan.narraciones) sumar(voz, voces[n.id], n.inicio, 1);
const fx = new Float32Array(N);
for (const e of plan.sfx) sumar(fx, efectos[e.nombre].b, e.t, efectos[e.nombre].v * e.vol);
const [bl, br] = bucle_musica();
const pm = Math.max(pico(bl), pico(br));
const objetivo = new Float32Array(N).fill(1);
const marcar = (a, b, g) => {
  for (let i = Math.max(0, Math.round((a - 0.12) * SR)); i < Math.min(N, Math.round((b + 0.1) * SR)); i++) objetivo[i] = Math.min(objetivo[i], g);
};
for (const n of plan.narraciones) marcar(n.inicio, n.fin, 0.32);
for (const e of plan.sfx) if (e.nombre === 'fanfarria' || e.nombre === 'golpe_intro') marcar(e.t, e.t + 1.2, 0.55);
const duck = new Float32Array(N);
let g = 1;
const aa = 1 - Math.exp(-1 / (0.12 * SR));
const al = 1 - Math.exp(-1 / (0.5 * SR));
for (let i = 0; i < N; i++) {
  g += (objetivo[i] - g) * (objetivo[i] < g ? aa : al);
  duck[i] = g;
}
function mezclar(ganancia) {
  const L = new Float32Array(N);
  const R = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const t = i / SR;
    const fade = Math.min(1, t / 0.6) * Math.min(1, Math.max(0, (plan.duracion - t) / 1.8));
    const mg = (0.3 / pm) * fade * duck[i];
    const c = voz[i] + fx[i] * (1 - (0.3 * (1 - duck[i])) / 0.68);
    L[i] = (c + bl[i % bl.length] * mg) * ganancia;
    R[i] = (c + br[i % br.length] * mg) * ganancia;
  }
  return [limitar(L, 0.93), limitar(R, 0.93)];
}
const ruta = join(gen, 'mezcla_vertical.wav');
let ganancia = 1;
for (let it = 0; it < 3; it++) {
  escribir_wav(ruta, mezclar(ganancia));
  const lufs = parseFloat([...ff(['-i', ruta, '-af', 'ebur128', '-f', 'null', '-']).matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1)[1]);
  console.log(`  iteración ${it}: ${lufs} LUFS (ganancia ${ganancia.toFixed(2)})`);
  if (Math.abs(lufs + 14) < 0.4) break;
  ganancia *= Math.pow(10, (-14 - lufs) / 20);
}
writeFileSync(join(gen, 'plan_vertical.json'), JSON.stringify(plan, null, 1));
console.log(`Clip vertical: ${plan.duracion.toFixed(1)} s, voz ${voz_id}`);
for (const n of plan.narraciones) console.log(`  voz ${n.inicio.toFixed(2)}-${n.fin.toFixed(2)} ${n.id}`);
