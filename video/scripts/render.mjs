// Pipeline completo y reproducible del video con audio:
//   1) prepara fuentes/logo   2) genera audio + plan   3) renderiza mp4 (H.264+AAC) y webm (VP9+Opus) con Remotion
//   4) saca el póster y copia todo a public/demo/   5) mide los niveles de audio
// Requisitos: Windows (voces SAPI), `npm install` en video/ y el metraje de `node scripts/grabar_demo.mjs --crudo` (desde la raíz).
// Uso: npm run render          (todo)      |   npm run render -- --solo-audio   |   npm run render -- --sin-audio (reutiliza el ya generado)
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = resolve(raiz, '..');
const gen = join(raiz, 'public', 'generado');
const out = join(raiz, 'out');
const demo = join(repo, 'public', 'demo');
const args = process.argv.slice(2);
const BASE = args.includes('--base'); // video base SIN narración (las voces van aparte, ver generar_voces.mjs)
const nombre = BASE ? 'partida_base' : 'partida';
mkdirSync(gen, { recursive: true });
mkdirSync(out, { recursive: true });
mkdirSync(demo, { recursive: true });

const correr = (cmd, a, opts = {}) => {
  const r = spawnSync(cmd, a, { stdio: 'inherit', cwd: raiz, shell: process.platform === 'win32', ...opts });
  if (r.status !== 0) {
    console.error(`Falló: ${cmd} ${a.join(' ')}`);
    process.exit(r.status ?? 1);
  }
};
const remotion = (a) => correr('npx', ['remotion', ...a]);

// 1) Recursos estáticos
copyFileSync(join(repo, 'public', 'favicon.svg'), join(gen, 'favicon.svg'));
const fuente = join(repo, 'node_modules', '@fontsource', 'share-tech-mono', 'files', 'share-tech-mono-latin-400-normal.woff2');
if (existsSync(fuente)) copyFileSync(fuente, join(gen, 'share-tech-mono.woff2'));
else console.warn('Aviso: sin @fontsource/share-tech-mono (npm ci en la raíz); se usará una fuente monoespaciada del sistema.');

// 2) Audio y plan (en --base se usa el plan fijo: los tiempos de rótulos y cierre no cambian aunque cambie la voz)
if (BASE) copyFileSync(join(raiz, 'plan_fijo.json'), join(gen, 'plan.json'));
if (!args.includes('--sin-audio')) correr('node', ['scripts/generar_audio.mjs', ...(BASE ? ['--base'] : [])]);
if (args.includes('--solo-audio')) process.exit(0);

// 3) Render
const mp4 = join(out, `${nombre}.mp4`);
const webm = join(out, `${nombre}.webm`);
remotion(['render', 'src/index.ts', 'Partida', `out/${nombre}.mp4`, '--codec=h264', '--crf=27', '--audio-codec=aac', '--audio-bitrate=128k', '--pixel-format=yuv420p', '--x264-preset=slow', ...(BASE ? ['--props=props_base.json'] : [])]);
remotion(['render', 'src/index.ts', 'Partida', `out/${nombre}.webm`, '--codec=vp9', '--crf=36', '--audio-codec=opus', '--audio-bitrate=96k', ...(BASE ? ['--props=props_base.json'] : [])]);

// 4) Póster y copia a public/demo
const plan = JSON.parse(readFileSync(join(gen, 'plan.json'), 'utf8'));
if (!BASE) remotion(['still', 'src/index.ts', 'Partida', 'out/poster.jpg', `--frame=${Math.round(2.6 * plan.fps)}`, '--image-format=jpeg', '--jpeg-quality=85']);
const copias = [[mp4, `${nombre}.mp4`], [webm, `${nombre}.webm`]];
if (!BASE) copias.push([join(out, 'poster.jpg'), 'poster.jpg'], [join(gen, 'partida.es.vtt'), 'partida.es.vtt']);
for (const [a, b] of copias) copyFileSync(a, join(demo, b));
const mb = (f) => (statSync(f).size / 1048576).toFixed(2);
console.log(`\nListo: ${nombre}.mp4 ${mb(mp4)} MB, ${nombre}.webm ${mb(webm)} MB, duración ${plan.duracion.toFixed(1)} s -> ${demo}`);
for (const f of [mp4, webm]) if (statSync(f).size > 8 * 1048576) console.error(`AVISO: ${f} supera los 8 MB`);
