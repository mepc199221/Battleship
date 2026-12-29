// Audio y plan del clip «Reto: Modo historia»: voz edge-tts (es-MX-JorgeNeural, velocidad natural; servicio no oficial, ver docs),
// música y efectos sintetizados con «ducking». Salidas en video/public/generado:
//   plan_historia.json · base_historia.wav (música + efectos, sin voz; es el audio del render de Remotion) · voz_historia.wav (solo voz)
// El audio final lo mezcla render_historia.mjs con ffmpeg: [0:a]volume=0.75[m];[1:a]volume=1.15[v];[m][v]amix=...,alimiter (receta del video principal).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SR, escribir_wav, leer_wav, limitar, pico, sumar } from './lib/dsp.mjs';
import { ff } from './lib/ffmpeg.mjs';
import { bucle_musica } from './lib/musica.mjs';
import { catalogo } from './lib/sfx.mjs';
import { preparar_voz } from './lib/voz.mjs';
import { FRASES_H, construir_plan_historia } from './plan_historia.mjs';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const gen = join(raiz, 'public', 'generado');
const voz_id = process.env.VOZ_LATAM ?? 'es-MX-JorgeNeural';
const cache = join(gen, 'edge_h');
mkdirSync(cache, { recursive: true });
const ruta_marcas = join(gen, 'historia', 'marcas_historia.json');
if (!existsSync(ruta_marcas)) throw new Error('Falta el metraje: en la raíz del repo ejecute node scripts/grabar_historia.mjs');
const datos = JSON.parse(readFileSync(ruta_marcas, 'utf8'));

// edge_tts reutiliza los mp3 ya generados: se descartan los de una frase cuyo texto cambió
mkdirSync(join(cache, voz_id), { recursive: true });
for (const [id, f] of Object.entries(FRASES_H)) {
  const txt = join(cache, voz_id, `${id}.txt`);
  if (!existsSync(txt) || readFileSync(txt, 'utf8') !== f.texto) rmSync(join(cache, voz_id, `${id}.mp3`), { force: true });
  writeFileSync(txt, f.texto, 'utf8');
}
writeFileSync(join(gen, 'frases_h.json'), JSON.stringify(Object.entries(FRASES_H).map(([id, f]) => ({ id, voz: f.texto })), null, 1), 'utf8');
const py = join(raiz, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
if (!existsSync(py)) throw new Error('Falta video/.venv con edge-tts (python -m venv .venv && .venv/Scripts/pip install edge-tts)');
const r = spawnSync(py, [join(raiz, 'scripts', 'voces_edge.py'), join(gen, 'frases_h.json'), cache, voz_id], { stdio: 'inherit', env: { ...process.env, VOZ_RATE: '+0%', PYTHONIOENCODING: 'utf-8' } });
if (r.status !== 0) {
  console.error('edge-tts falló (¿sin conexión?).');
  process.exit(1);
}
const voces = {};
const dur = {};
for (const id of Object.keys(FRASES_H)) {
  const wav = join(cache, voz_id, `${id}.wav`);
  ff(['-i', join(cache, voz_id, `${id}.mp3`), '-ar', String(SR), '-ac', '1', '-c:a', 'pcm_s16le', wav]);
  voces[id] = preparar_voz(leer_wav(wav));
  dur[id] = voces[id].length / SR;
}
const plan = construir_plan_historia(datos, dur);
if (plan.duracion > 28 || plan.duracion < 20) console.warn(`AVISO: el clip dura ${plan.duracion.toFixed(1)} s (objetivo 20-28 s)`);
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
for (const n of plan.narraciones) marcar(n.inicio, n.fin, 0.4);
for (const e of plan.sfx) if (e.nombre === 'fanfarria' || e.nombre === 'golpe_intro') marcar(e.t, e.t + 1.2, 0.55);
const duck = new Float32Array(N);
let g = 1;
const aa = 1 - Math.exp(-1 / (0.12 * SR));
const al = 1 - Math.exp(-1 / (0.5 * SR));
for (let i = 0; i < N; i++) {
  g += (objetivo[i] - g) * (objetivo[i] < g ? aa : al);
  duck[i] = g;
}
// Música suave de fondo (nivel bajo: es un clip hablado) + efectos con ducking; la voz va aparte
const L = new Float32Array(N);
const R = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const t = i / SR;
  const fade = Math.min(1, t / 0.6) * Math.min(1, Math.max(0, (plan.duracion - t) / 1.8));
  const mg = (0.22 / pm) * fade * duck[i];
  const c = fx[i] * (1 - (0.3 * (1 - duck[i])) / 0.68);
  L[i] = c + bl[i % bl.length] * mg;
  R[i] = c + br[i % br.length] * mg;
}
// Niveles de entrada ajustados para que la receta de mezcla dé ≈ −16,5 LUFS y pico ≤ −3,5 dBFS
const NIVEL = Number(process.env.NIVEL_HISTORIA ?? 0.84);
escribir_wav(join(gen, 'base_historia.wav'), [limitar(L.map((x) => x * NIVEL), 0.9), limitar(R.map((x) => x * NIVEL), 0.9)]);
escribir_wav(join(gen, 'voz_historia.wav'), [limitar(voz.map((x) => x * NIVEL), 0.9)]);
writeFileSync(join(gen, 'plan_historia.json'), JSON.stringify(plan, null, 1));
console.log(`Clip modo historia: ${plan.duracion.toFixed(1)} s, voz ${voz_id}`);
for (const n of plan.narraciones) console.log(`  voz ${n.inicio.toFixed(2)}-${n.fin.toFixed(2)} ${n.id}`);
for (const s of plan.segmentos) console.log(`  tramo ${s.id}: ${s.out_ini.toFixed(2)}-${s.out_fin.toFixed(2)} (metraje ${s.src_ini.toFixed(1)}-${s.src_fin.toFixed(1)} a x${s.vel.toFixed(2)})`);
