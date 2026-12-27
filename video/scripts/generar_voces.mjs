// Genera una pista de narración por voz (mp3 mono ~48 kbps) con la MISMA duración que el video y cada frase en su instante (plan_fijo.json).
//  - 14 voces latinoamericanas con edge-tts (servicio de Microsoft Edge por internet; sin cuenta ni clave; no oficial: ver docs/diseno/GUION_VIDEO.md)
//  - España: Helena (SAPI), a partir de video/public/generado/pista_voz.wav (la deja `npm run render:base`)
// Salidas: public/demo/voces/<id>.mp3 y voces.json. Requiere: video/.venv con edge-tts (python -m venv .venv && .venv/Scripts/pip install edge-tts), ffmpeg.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SR, buf, escribir_wav, leer_wav, limitar, sumar } from './lib/dsp.mjs';
import { duracion, ff } from './lib/ffmpeg.mjs';
import { preparar_voz } from './lib/voz.mjs';
import { FRASES } from './plan.mjs';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = resolve(raiz, '..');
const gen = join(raiz, 'public', 'generado');
const cache = join(gen, 'edge');
const dest = join(repo, 'public', 'demo', 'voces');
mkdirSync(cache, { recursive: true });
mkdirSync(dest, { recursive: true });
const plan = JSON.parse(readFileSync(join(raiz, 'plan_fijo.json'), 'utf8'));

export const VOZ_LATAM = process.env.VOZ_LATAM ?? 'es-MX-JorgeNeural'; // voz predeterminada del reproductor
const VOCES = [
  ['es-MX-JorgeNeural', 'México', 'Jorge', 'hombre'], ['es-MX-DaliaNeural', 'México', 'Dalia', 'mujer'],
  ['es-CO-GonzaloNeural', 'Colombia', 'Gonzalo', 'hombre'], ['es-CO-SalomeNeural', 'Colombia', 'Salomé', 'mujer'],
  ['es-AR-TomasNeural', 'Argentina', 'Tomás', 'hombre'], ['es-AR-ElenaNeural', 'Argentina', 'Elena', 'mujer'],
  ['es-CL-LorenzoNeural', 'Chile', 'Lorenzo', 'hombre'], ['es-CL-CatalinaNeural', 'Chile', 'Catalina', 'mujer'],
  ['es-PE-AlexNeural', 'Perú', 'Alex', 'hombre'], ['es-PE-CamilaNeural', 'Perú', 'Camila', 'mujer'],
  ['es-US-AlonsoNeural', 'Estados Unidos', 'Alonso', 'hombre'], ['es-US-PalomaNeural', 'Estados Unidos', 'Paloma', 'mujer'],
  ['es-VE-SebastianNeural', 'Venezuela', 'Sebastián', 'hombre'], ['es-VE-PaolaNeural', 'Venezuela', 'Paola', 'mujer'],
];

// 1) Síntesis edge-tts (con reintentos)
mkdirSync(join(gen, 'edge'), { recursive: true });
writeFileSync(join(gen, 'frases_edge.json'), JSON.stringify(Object.entries(FRASES).map(([id, f]) => ({ id, voz: f.voz })), null, 1), 'utf8');
const py = join(raiz, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
if (!existsSync(py)) throw new Error('Falta video/.venv con edge-tts: python -m venv .venv && .venv/Scripts/pip install edge-tts');
const r = spawnSync(py, [join(raiz, 'scripts', 'voces_edge.py'), join(gen, 'frases_edge.json'), cache, ...VOCES.map((v) => v[0])], { stdio: 'inherit', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
if (r.status !== 0) {
  console.error('edge-tts falló (¿sin conexión a internet?). No se generaron todas las voces.');
  process.exit(1);
}

const N = Math.round(plan.duracion * SR);
const tmp = join(gen, 'edge_tmp');
mkdirSync(tmp, { recursive: true });

/** Una pista: cada frase en su marca, acelerada con atempo (máx. +20 %) si no cabe en su hueco, o recortada con fundido si aun así sobra. */
function pista(wavs_por_frase) {
  const total = new Float32Array(N);
  const ajustes = [];
  let recortes = 0;
  for (const [k, n] of plan.narraciones.entries()) {
    const sig = plan.narraciones[k + 1];
    const limite = (sig ? sig.inicio - 0.1 : plan.duracion) - n.inicio; // hasta donde puede llegar sin pisar la frase siguiente
    const hueco = n.fin - n.inicio + 0.15;
    let entrada = wavs_por_frase[n.id];
    let d = leer_wav(entrada).length / SR;
    let f = 1;
    if (d > hueco) {
      f = Math.min(1.2, d / hueco);
      const sal = join(tmp, `${n.id}_t.wav`);
      ff(['-i', entrada, '-af', `atempo=${f.toFixed(4)}`, '-ar', String(SR), '-ac', '1', '-c:a', 'pcm_s16le', sal]);
      entrada = sal;
    }
    let v = preparar_voz(leer_wav(entrada));
    const max = Math.round(Math.max(hueco, limite) * SR);
    if (v.length > max) {
      recortes++;
      v = v.slice(0, max);
      const fade = Math.round(0.12 * SR);
      for (let i = 0; i < fade; i++) v[max - 1 - i] *= i / fade;
    }
    ajustes.push(f);
    sumar(total, v, n.inicio, 1);
  }
  limitar(total, 0.8);
  return { total, atempo_max: Math.max(...ajustes), recortes };
}

function a_mp3(wav, id) {
  const out = join(dest, `${id}.mp3`);
  ff(['-i', wav, '-af', 'volume=0.85', '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '48k', out]);
  const log = ff(['-i', out, '-af', 'volumedetect,ebur128', '-vn', '-f', 'null', '-']);
  const num = (re) => parseFloat(log.match(re)?.[1] ?? 'NaN');
  const lufs = [...log.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1)?.[1];
  return { archivo: `${id}.mp3`, duracion: +duracion(out).toFixed(3), kb: Math.round(statSync(out).size / 1024), media_db: num(/mean_volume: (-?[\d.]+)/), pico_db: num(/max_volume: (-?[\d.]+)/), lufs: parseFloat(lufs) };
}

const salida = [];
const tabla = [];
for (const [id, pais, nombre, genero] of VOCES) {
  const wavs = {};
  for (const fid of Object.keys(FRASES)) {
    wavs[fid] = join(tmp, `${id}_${fid}.wav`);
    ff(['-i', join(cache, id, `${fid}.mp3`), '-ar', String(SR), '-ac', '1', '-c:a', 'pcm_s16le', wavs[fid]]);
  }
  const { total, atempo_max, recortes } = pista(wavs);
  const wav = join(tmp, `${id}.wav`);
  escribir_wav(wav, total);
  const m = a_mp3(wav, id);
  tabla.push({ id, atempo_max: +atempo_max.toFixed(2), recortes, ...m });
  salida.push({ id, nombre: `${pais} · ${nombre} (${genero})`, pais, genero, archivo: m.archivo, predeterminada: id === VOZ_LATAM });
}
// España: Helena (SAPI)
const helena = join(gen, 'pista_voz.wav');
if (!existsSync(helena)) throw new Error('Falta pista_voz.wav de Helena: ejecute antes `npm run render:base`.');
const mh = a_mp3(helena, 'es-ES-HelenaNeural'.replace('Neural', 'SAPI'));
tabla.push({ id: 'es-ES-HelenaSAPI', atempo_max: 1, recortes: 0, ...mh });
salida.push({ id: 'es-ES-HelenaSAPI', nombre: 'España · Helena (mujer)', pais: 'España', genero: 'mujer', archivo: mh.archivo, predeterminada: false });

writeFileSync(join(dest, 'voces.json'), JSON.stringify({ duracion: +plan.duracion.toFixed(3), voces: salida }, null, 1));
console.log(`Duración del video: ${plan.duracion.toFixed(3)} s\n| voz | s | KB | media dB | pico dB | LUFS | atempo máx | frases recortadas |\n|---|---|---|---|---|---|---|---|`);
for (const t of tabla) console.log(`| ${t.id} | ${t.duracion} | ${t.kb} | ${t.media_db} | ${t.pico_db} | ${t.lufs} | ${t.atempo_max} | ${t.recortes} |`);
