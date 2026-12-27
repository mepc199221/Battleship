// Control de calidad de los videos y voces de public/demo (inspirado en el `qc.py` de agent-video-toolkit, MIT).
// Uso: node scripts/qc_videos.mjs   (necesita ffmpeg/ffprobe en el PATH o instalado con winget: Gyan.FFmpeg)
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const winget = process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Packages') : '';
function binario(nombre) {
  try { execFileSync(nombre, ['-version'], { stdio: 'ignore' }); return nombre; } catch { /* busca en winget */ }
  if (winget && fs.existsSync(winget)) for (const d of fs.readdirSync(winget).filter((x) => x.startsWith('Gyan.FFmpeg'))) {
    const raiz = path.join(winget, d);
    for (const s of fs.readdirSync(raiz)) { const p = path.join(raiz, s, 'bin', `${nombre}.exe`); if (fs.existsSync(p)) return p; }
  }
  throw new Error(`No se encontró ${nombre}. Instala ffmpeg (winget install Gyan.FFmpeg).`);
}
const FFMPEG = binario('ffmpeg'), FFPROBE = binario('ffprobe');
const ffmpeg = (args) => { const r = spawnSync(FFMPEG, ['-hide_banner', '-nostats', ...args], { encoding: 'utf8', maxBuffer: 1 << 28 }); return `${r.stdout ?? ''}\n${r.stderr ?? ''}`; }; // ffmpeg informa por stderr
const sonda = (f) => JSON.parse(execFileSync(FFPROBE, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', f], { encoding: 'utf8' }));

const demo = fileURLToPath(new URL('../public/demo/', import.meta.url));
const fallos = [], avisos = [];
const ok = (cond, msg, aviso = false) => { console.log(`${cond ? 'PASS' : aviso ? 'AVISO' : 'FAIL'}  ${msg}`); if (!cond) (aviso ? avisos : fallos).push(msg); };

function medir(f) {
  const t = ffmpeg(['-i', f, '-af', 'ebur128=peak=true', '-f', 'null', '-']);
  const lufs = Number([...t.matchAll(/I:\s+(-?[\d.]+)\s+LUFS/g)].pop()?.[1]);
  const pico = Number([...t.matchAll(/Peak:\s+(-?[\d.]+)\s+dBFS/g)].pop()?.[1]);
  return { lufs, pico };
}
const silencios = (f, min = 2.5) => [...ffmpeg(['-i', f, '-af', `silencedetect=noise=-50dB:d=${min}`, '-f', 'null', '-']).matchAll(/silence_duration:\s*([\d.]+)/g)].map((m) => Number(m[1]));
const negros = (f) => [...ffmpeg(['-i', f, '-vf', 'blackdetect=d=0.5:pix_th=0.05', '-an', '-f', 'null', '-']).matchAll(/black_duration:([\d.]+)/g)].map((m) => Number(m[1]));

const videos = [
  { f: 'partida_base.mp4', w: 1280, h: 720, dur: [45, 60], mb: 8, lufs: [-24, -14], voz: false },
  { f: 'partida_base.webm', w: 1280, h: 720, dur: [45, 60], mb: 8, lufs: [-24, -14], voz: false },
  { f: 'reto_vertical.mp4', w: 1080, h: 1920, dur: [15, 20], mb: 4, lufs: [-16, -12], voz: true },
  { f: 'reto_vertical.webm', w: 1080, h: 1920, dur: [15, 20], mb: 4, lufs: [-16, -12], voz: true },
];
for (const v of videos) {
  const ruta = path.join(demo, v.f);
  if (!fs.existsSync(ruta)) { ok(false, `${v.f}: no existe`); continue; }
  console.log(`\n# ${v.f}`);
  const s = sonda(ruta), vid = s.streams.find((x) => x.codec_type === 'video'), aud = s.streams.find((x) => x.codec_type === 'audio');
  const dur = Number(s.format.duration) || Number(vid?.duration), mb = fs.statSync(ruta).size / 1048576;
  ok(Boolean(vid) && Boolean(aud), `tiene pista de video y de audio`);
  ok(vid?.width === v.w && vid?.height === v.h, `resolución ${vid?.width}x${vid?.height} (esperada ${v.w}x${v.h})`);
  ok(dur >= v.dur[0] && dur <= v.dur[1], `duración ${dur?.toFixed(1)} s (rango ${v.dur.join('-')})`);
  ok(mb <= v.mb, `tamaño ${mb.toFixed(2)} MB (máx. ${v.mb})`);
  if (v.f.endsWith('.mp4')) ok(vid?.codec_name === 'h264' && aud?.codec_name === 'aac', `códecs ${vid?.codec_name}/${aud?.codec_name}`);
  ok(vid?.pix_fmt === 'yuv420p', `formato de píxel ${vid?.pix_fmt} (yuv420p de rango limitado: colores correctos en todos los reproductores; yuvj420p puede verse desvaído)`, true);
  const { lufs, pico } = medir(ruta);
  ok(lufs >= v.lufs[0] && lufs <= v.lufs[1], `sonoridad ${lufs} LUFS (rango ${v.lufs.join(' a ')})`);
  ok(pico <= -0.5, `pico ${pico} dBFS (sin saturar, máx. −0,5)`);
  const sil = silencios(ruta), neg = negros(ruta);
  ok(sil.length === 0, `sin silencios largos${sil.length ? ' (' + sil.join(', ') + ' s)' : ''}`, true);
  ok(neg.length === 0, `sin fotogramas negros${neg.length ? ' (' + neg.join(', ') + ' s)' : ''}`);
}

console.log('\n# voces (public/demo/voces)');
const lista = JSON.parse(fs.readFileSync(path.join(demo, 'voces', 'voces.json'), 'utf8'));
const voces = lista.voces ?? lista;
const durBase = Number(sonda(path.join(demo, 'partida_base.mp4')).format.duration);
for (const v of voces) {
  const f = path.join(demo, 'voces', v.archivo ?? `${v.id}.mp3`);
  if (!fs.existsSync(f)) { ok(false, `${v.id}: falta el archivo`); continue; }
  const d = Number(sonda(f).format.duration), { lufs, pico } = medir(f), kb = fs.statSync(f).size / 1024;
  ok(Math.abs(d - durBase) <= 0.15 && lufs > -30 && pico <= -0.5 && kb <= 450, `${v.id}: ${d.toFixed(2)} s, ${lufs} LUFS, pico ${pico}, ${kb.toFixed(0)} KB`);
}
console.log(`\n=== QC: ${fallos.length} fallos, ${avisos.length} avisos ===`);
process.exit(fallos.length ? 1 : 0);
