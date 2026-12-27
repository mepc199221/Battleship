// Localiza ffmpeg/ffprobe: del PATH o, en Windows, de la instalación de winget (Gyan.FFmpeg).
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

function buscar(nombre) {
  if (spawnSync(nombre, ['-version']).status === 0) return nombre;
  const base = join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet', 'Packages');
  if (existsSync(base)) {
    for (const d of readdirSync(base).filter((x) => x.startsWith('Gyan.FFmpeg'))) {
      const sub = readdirSync(join(base, d)).find((x) => x.startsWith('ffmpeg-'));
      const ruta = sub && join(base, d, sub, 'bin', `${nombre}.exe`);
      if (ruta && existsSync(ruta)) return ruta;
    }
  }
  throw new Error(`No se encontró ${nombre}: instálelo (winget install Gyan.FFmpeg).`);
}
export const FFMPEG = buscar('ffmpeg');
export const FFPROBE = buscar('ffprobe');
export function ff(args) {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-nostats', '-y', ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg falló: ${args.join(' ')}\n${r.stderr}`);
  return r.stderr;
}
export function duracion(ruta) {
  const r = spawnSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', ruta], { encoding: 'utf8' });
  return parseFloat(r.stdout);
}
