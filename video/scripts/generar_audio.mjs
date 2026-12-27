// Genera todo el audio del video y el plan de montaje (plan.json) a partir de las marcas del metraje:
//   1) narración con voces SAPI de Windows (un WAV por frase)   2) efectos y música sintetizados   3) mezcla con «ducking»
// Salidas en video/public/generado: voces/*.wav, mezcla.wav, plan.json, partida.es.vtt, niveles.json
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SR, escribir_wav, leer_wav, limitar, pico, sumar } from './lib/dsp.mjs';
import { bucle_musica } from './lib/musica.mjs';
import { catalogo } from './lib/sfx.mjs';
import { preparar_voz } from './lib/voz.mjs';
import { FRASES, VOZ, construir_plan } from './plan.mjs';

// --base: video sin narración; usa el plan FIJO (plan_fijo.json) y mezcla solo música y efectos (con el «ducking» de la voz que no se oye).
const BASE = process.argv.includes('--base');

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const gen = join(raiz, 'public', 'generado');
const dir_voces = join(gen, 'voces');
mkdirSync(dir_voces, { recursive: true });

const ruta_marcas = join(gen, 'marcas.json');
if (!existsSync(ruta_marcas)) {
  console.error('Falta video/public/generado/marcas.json. Grabe el metraje primero: node scripts/grabar_demo.mjs --crudo (desde la raíz del repositorio).');
  process.exit(1);
}
const datos = JSON.parse(readFileSync(ruta_marcas, 'utf8'));

// 1) Narración
if (process.platform !== 'win32') {
  console.error('La narración usa las voces de Windows (System.Speech): ejecute este paso en Windows.');
  process.exit(1);
}
writeFileSync(join(gen, 'frases.json'), JSON.stringify(Object.entries(FRASES).map(([id, f]) => ({ id, voz: f.voz, rate: f.rate })), null, 1), 'utf8');
const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(raiz, 'scripts', 'voces.ps1'), '-Entrada', join(gen, 'frases.json'), '-Salida', dir_voces, '-Voz', VOZ], { encoding: 'utf8' });
if (r.status !== 0) {
  console.error(r.stdout, r.stderr);
  process.exit(1);
}

const voces = {};
const duraciones = {};
for (const id of Object.keys(FRASES)) {
  voces[id] = preparar_voz(leer_wav(join(dir_voces, `${id}.wav`)));
  duraciones[id] = voces[id].length / SR;
}

// 2) Plan de montaje
const plan = BASE ? JSON.parse(readFileSync(join(raiz, 'plan_fijo.json'), 'utf8')) : construir_plan(datos, duraciones);
const N = Math.round((plan.duracion + 0.5) * SR);

// 3) Mezcla
const efectos = catalogo();
const voz = new Float32Array(N);
for (const n of plan.narraciones) sumar(voz, voces[n.id], n.inicio, 1);
const fx = new Float32Array(N);
for (const e of plan.sfx) {
  const c = efectos[e.nombre];
  if (!c) throw new Error(`Efecto desconocido: ${e.nombre}`);
  sumar(fx, c.b, e.t, c.v * e.vol);
}

// Música: bucle repetido, con fundido de entrada y de salida
const [bl, br] = bucle_musica();
const mL = new Float32Array(N);
const mR = new Float32Array(N);
for (let i = 0; i < N; i++) {
  mL[i] = bl[i % bl.length];
  mR[i] = br[i % br.length];
}
const pico_m = Math.max(pico(bl), pico(br)) || 1;
const fin_musica = plan.duracion;
const GANANCIA_MUSICA = 0.3;
// Ducking: la música baja bajo la voz (ataque 0,12 s, liberación 0,5 s); los efectos bajan menos
const objetivo = new Float32Array(N).fill(1);
const marcar = (t0, t1, g) => {
  for (let i = Math.max(0, Math.round((t0 - 0.12) * SR)); i < Math.min(N, Math.round((t1 + 0.1) * SR)); i++) objetivo[i] = Math.min(objetivo[i], g);
};
for (const n of plan.narraciones) marcar(n.inicio, n.fin, 0.32);
for (const e of plan.sfx) if (e.nombre === 'fanfarria' || e.nombre === 'golpe_intro') marcar(e.t, e.t + 1.2, 0.55);
const duck = new Float32Array(N);
let g = 1;
const a_ataque = 1 - Math.exp(-1 / (0.12 * SR));
const a_libera = 1 - Math.exp(-1 / (0.5 * SR));
for (let i = 0; i < N; i++) {
  g += (objetivo[i] - g) * (objetivo[i] < g ? a_ataque : a_libera);
  duck[i] = g;
}
const L = new Float32Array(N);
const R = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const t = i / SR;
  const fade = Math.min(1, t / 1.5) * Math.min(1, Math.max(0, (fin_musica - t) / 2.2));
  const mg = (GANANCIA_MUSICA / pico_m) * fade * duck[i];
  const dux_fx = 1 - 0.3 * (1 - duck[i]) / 0.68; // 0,7 bajo la voz
  const c = (BASE ? 0 : voz[i]) + fx[i] * dux_fx;
  L[i] = c + mL[i] * mg;
  R[i] = c + mR[i] * mg;
}
limitar(L, 0.92);
limitar(R, 0.92);
// Cola de silencio exacta: el audio dura lo mismo que el video
const final_L = L.slice(0, Math.round(plan.duracion * SR));
const final_R = R.slice(0, Math.round(plan.duracion * SR));
escribir_wav(join(gen, BASE ? 'mezcla_base.wav' : 'mezcla.wav'), [final_L, final_R]);
// Pistas sueltas para revisarlas por separado
escribir_wav(join(gen, 'pista_voz.wav'), voz.slice(0, final_L.length));
escribir_wav(join(gen, 'pista_efectos.wav'), fx.slice(0, final_L.length));

if (BASE) {
  console.log(`Audio base (sin voz) listo: ${plan.duracion.toFixed(1)} s`);
  process.exit(0);
}
writeFileSync(join(gen, 'plan.json'), JSON.stringify(plan, null, 1));
const t_vtt = (s) => {
  const ms = Math.round(s * 1000);
  const p = (n, l = 2) => String(n).padStart(l, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}.${p(ms % 1000, 3)}`;
};
writeFileSync(join(gen, 'partida.es.vtt'), `WEBVTT\n\n${plan.subtitulos.map((c, i) => `${i + 1}\n${t_vtt(c.ini)} --> ${t_vtt(c.fin)}\n${c.texto}\n`).join('\n')}`);
console.log(`Audio listo: ${plan.duracion.toFixed(1)} s, ${plan.sfx.length} efectos, ${plan.narraciones.length} frases, ${plan.segmentos.length} tramos.`);
for (const n of plan.narraciones) console.log(`  voz ${n.inicio.toFixed(2)}-${n.fin.toFixed(2)} ${n.id}`);
