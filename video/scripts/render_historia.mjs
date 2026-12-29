// Clip «Reto: Modo historia» 9:16 (1080x1920, ~27 s): genera voz+audio+plan, renderiza con Remotion, mezcla la voz con ffmpeg
// (receta del video principal) y copia a public/demo/ (historia_vertical.mp4/.webm/.jpg). Uso: npm run render:historia
// Requisitos: metraje real (en la raíz: node scripts/grabar_historia.mjs), video/.venv con edge-tts, ffmpeg.
// Opciones: --sin-audio (reutiliza plan y audio ya generados) · --solo-mezcla (no vuelve a renderizar: solo rehace la mezcla de audio) · CRF_HISTORIA (def. 25) · VOZ_LATAM (def. es-MX-JorgeNeural)
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ff } from './lib/ffmpeg.mjs';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = resolve(raiz, '..');
const gen = join(raiz, 'public', 'generado');
const demo = join(repo, 'public', 'demo');
const out = join(raiz, 'out');
mkdirSync(out, { recursive: true });
mkdirSync(gen, { recursive: true });
copyFileSync(join(repo, 'public', 'favicon.svg'), join(gen, 'favicon.svg'));
const fuente = join(repo, 'node_modules', '@fontsource', 'share-tech-mono', 'files', 'share-tech-mono-latin-400-normal.woff2');
if (existsSync(fuente)) copyFileSync(fuente, join(gen, 'share-tech-mono.woff2'));
// Raiz.tsx importa el plan de la partida principal: basta el plan fijo del repositorio si aún no se generó otro
if (!existsSync(join(gen, 'plan.json'))) copyFileSync(join(raiz, 'plan_fijo.json'), join(gen, 'plan.json'));
const correr = (cmd, a) => {
  const r = spawnSync(cmd, a, { stdio: 'inherit', cwd: raiz, shell: process.platform === 'win32' });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
if (!process.argv.includes('--sin-audio')) correr('node', ['scripts/generar_historia.mjs']);
const plan = JSON.parse(readFileSync(join(gen, 'plan_historia.json'), 'utf8'));
writeFileSync(join(gen, 'props_historia.json'), JSON.stringify({ plan, audio: 'generado/base_historia.wav' }));
const rem = (a) => correr('npx', ['remotion', ...a]);
const CRF = process.env.CRF_HISTORIA ?? '25';
const props = '--props=public/generado/props_historia.json';
const solo_mezcla = process.argv.includes('--solo-mezcla'); // reutiliza out/historia_base.* (cambia solo el audio)
if (!solo_mezcla) {
  rem(['render', 'src/index.ts', 'Historia', 'out/historia_base.mp4', props, '--codec=h264', `--crf=${CRF}`, '--audio-codec=aac', '--audio-bitrate=128k', '--pixel-format=yuv420p', '--x264-preset=slow']);
  rem(['render', 'src/index.ts', 'Historia', 'out/historia_base.webm', props, '--codec=vp9', '--crf=37', '--audio-codec=opus', '--audio-bitrate=96k']);
  const poster = plan.segmentos.find((s) => s.id === 'roca');
  rem(['still', 'src/index.ts', 'Historia', 'out/historia_vertical.jpg', props, `--frame=${Math.round((poster.out_ini + 1.7) * plan.fps)}`, '--image-format=jpeg', '--jpeg-quality=88']);
}
// Mezcla final SIN recortes: música+efectos (1:a, el WAV sin pérdidas) a 0,75, narración (2:a) a 1,15, limitador a 0,7
// (receta del video principal; resultado ≈ −16,5 LUFS y pico ≈ −3,5 dBFS)
const mezcla = '[1:a]volume=0.75[m];[2:a]volume=1.15[v];[m][v]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.7:level=disabled[a]';
const base_wav = join(gen, 'base_historia.wav');
const voz = join(gen, 'voz_historia.wav');
ff(['-i', join(out, 'historia_base.mp4'), '-i', base_wav, '-i', voz, '-filter_complex', mezcla, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', join(out, 'historia_vertical.mp4')]);
ff(['-i', join(out, 'historia_base.webm'), '-i', base_wav, '-i', voz, '-filter_complex', mezcla, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'libopus', '-b:a', '96k', '-shortest', join(out, 'historia_vertical.webm')]);
for (const f of ['historia_vertical.mp4', 'historia_vertical.webm', 'historia_vertical.jpg']) copyFileSync(join(out, f), join(demo, f));
const mb = (f) => (statSync(join(demo, f)).size / 1048576).toFixed(2);
console.log(`\nListo: historia_vertical.mp4 ${mb('historia_vertical.mp4')} MB, .webm ${mb('historia_vertical.webm')} MB, .jpg ${mb('historia_vertical.jpg')} MB, ${plan.duracion.toFixed(1)} s`);
for (const f of ['historia_vertical.mp4', 'historia_vertical.webm']) if (statSync(join(demo, f)).size > 8 * 1048576) console.error(`AVISO: ${f} supera 8 MB (suba CRF_HISTORIA)`);
