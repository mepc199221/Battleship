// Control de calidad de los videos de public/demo (inspirado en el `qc.py` de agent-video-toolkit, MIT).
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
  { f: 'partida.mp4', w: 1280, h: 720, dur: [45, 60], mb: 8, lufs: [-20, -14], voz: true },
  { f: 'partida.webm', w: 1280, h: 720, dur: [45, 60], mb: 8, lufs: [-20, -14], voz: true },
  { f: 'reto_vertical.mp4', w: 1080, h: 1920, dur: [15, 20], mb: 4, lufs: [-16, -12], voz: true },
  { f: 'reto_vertical.webm', w: 1080, h: 1920, dur: [15, 20], mb: 4, lufs: [-16, -12], voz: true },
  // Clip 2 «Reto: Modo historia»: 9:16, 20-28 s, ≤ 8 MB, ≈ −16,5 LUFS y pico ≤ −3,5 dBFS (receta de mezcla del video principal)
  { f: 'historia_vertical.mp4', w: 1080, h: 1920, dur: [20, 28], mb: 8, lufs: [-18, -15], pico: -3.5, voz: true, faststart: true },
  { f: 'historia_vertical.webm', w: 1080, h: 1920, dur: [20, 28], mb: 8, lufs: [-18, -15], pico: -3.5, voz: true },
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
  const tope = v.pico ?? -0.5;
  ok(pico <= tope, `pico ${pico} dBFS (sin saturar, máx. ${String(tope).replace('.', ',').replace('-', '−')})`);
  if (v.faststart) {
    const cab = fs.readFileSync(ruta).subarray(0, 65536);
    const moov = cab.indexOf('moov'), mdat = cab.indexOf('mdat');
    ok(moov > 0 && (mdat < 0 || moov < mdat), 'faststart: el átomo moov va antes que mdat (arranque sin descargar todo el archivo)');
    ok(aud?.codec_name === 'aac' && vid?.profile !== undefined, `perfil de video ${vid?.profile}`);
  }
  const sil = silencios(ruta), neg = negros(ruta);
  ok(sil.length === 0, `sin silencios largos${sil.length ? ' (' + sil.join(', ') + ' s)' : ''}`, true);
  ok(neg.length === 0, `sin fotogramas negros${neg.length ? ' (' + neg.join(', ') + ' s)' : ''}`);
}

// Pósters (el del clip 2 debe ser 9:16, ligero y no negro)
for (const p of ['reto_vertical.jpg', 'historia_vertical.jpg']) {
  const ruta = path.join(demo, p);
  console.log(`\n# ${p}`);
  if (!fs.existsSync(ruta)) { ok(false, `${p}: no existe`); continue; }
  const v = sonda(ruta).streams[0];
  ok(v.width === 1080 && v.height === 1920, `resolución ${v.width}x${v.height} (esperada 1080x1920)`);
  const kb = fs.statSync(ruta).size / 1024;
  ok(kb <= 600, `tamaño ${kb.toFixed(0)} KB (máx. 600)`);
  const m = Number([...ffmpeg(['-i', ruta, '-vf', 'signalstats,metadata=print:key=lavfi.signalstats.YAVG', '-f', 'null', '-']).matchAll(/YAVG=([\d.]+)/g)].pop()?.[1]);
  ok(m > 12, `póster no negro (luma media ${m})`);
}

console.log(`\n=== QC: ${fallos.length} fallos, ${avisos.length} avisos ===`);
process.exit(fallos.length ? 1 : 0);
