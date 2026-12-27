// Clip vertical 9:16 (1080x1920, ~18 s) para compartir el reto: genera voz+audio+plan, renderiza con Remotion y copia a public/demo/.
// Requisitos: metraje crudo (node scripts/grabar_demo.mjs --crudo en la raíz), video/.venv con edge-tts, ffmpeg. Uso: npm run render:vertical
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = resolve(raiz, '..');
const gen = join(raiz, 'public', 'generado');
const demo = join(repo, 'public', 'demo');
mkdirSync(join(raiz, 'out'), { recursive: true });
copyFileSync(join(repo, 'public', 'favicon.svg'), join(gen, 'favicon.svg'));
const correr = (cmd, a) => {
  const r = spawnSync(cmd, a, { stdio: 'inherit', cwd: raiz, shell: process.platform === 'win32' });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
if (!process.argv.includes('--sin-audio')) correr('node', ['scripts/generar_vertical.mjs']);
const plan = JSON.parse(readFileSync(join(gen, 'plan_vertical.json'), 'utf8'));
writeFileSync(join(gen, 'props_vertical.json'), JSON.stringify({ plan, audio: 'generado/mezcla_vertical.wav' }));
const rem = (a) => correr('npx', ['remotion', ...a]);
const CRF = process.env.CRF_VERTICAL ?? '26';
rem(['render', 'src/index.ts', 'Vertical', 'out/reto_vertical.mp4', '--props=public/generado/props_vertical.json', '--codec=h264', `--crf=${CRF}`, '--audio-codec=aac', '--audio-bitrate=96k', '--pixel-format=yuv420p', '--x264-preset=slow']);
// Versión VP9/Opus: segunda fuente (y verificación en navegadores sin H.264)
rem(['render', 'src/index.ts', 'Vertical', 'out/reto_vertical.webm', '--props=public/generado/props_vertical.json', '--codec=vp9', '--crf=38', '--audio-codec=opus', '--audio-bitrate=80k']);
rem(['still', 'src/index.ts', 'Vertical', 'out/reto_vertical.jpg', '--props=public/generado/props_vertical.json', `--frame=${Math.round(1.6 * plan.fps)}`, '--image-format=jpeg', '--jpeg-quality=85']);
for (const f of ['reto_vertical.mp4', 'reto_vertical.webm', 'reto_vertical.jpg']) copyFileSync(join(raiz, 'out', f), join(demo, f));
const mb = (f) => (statSync(join(demo, f)).size / 1048576).toFixed(2);
console.log(`\nListo: reto_vertical.mp4 ${mb('reto_vertical.mp4')} MB, .webm ${mb('reto_vertical.webm')} MB, ${plan.duracion.toFixed(1)} s`);
if (statSync(join(demo, 'reto_vertical.mp4')).size > 4 * 1048576) console.error('AVISO: el mp4 supera 4 MB (suba CRF_VERTICAL)');
