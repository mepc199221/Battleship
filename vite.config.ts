import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { sentryVitePlugin } from '@sentry/vite-plugin';
import { memoria_plugin } from './scripts/memoria_plugin';
import { resolver_entorno } from './src/services/entorno_app';

function ancestros_con_dependencias(): string[] {
  const salida: string[] = [];
  for (let dir = path.dirname(process.cwd()); dir !== path.dirname(dir); dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, 'node_modules', '@fontsource'))) salida.push(dir);
  }
  return salida;
}

// Datos de despliegue: solo existen en el build de Vercel.
const commit = process.env.VERCEL_GIT_COMMIT_SHA ?? '';
const entorno = resolver_entorno({
  app_env: process.env.VITE_APP_ENV,
  vercel_env: process.env.VERCEL_ENV,
  rama: process.env.VERCEL_GIT_COMMIT_REF,
});
// Identificador de este build: cambia en cada despliegue (commit en Vercel, hora en local). El cliente lo compara con
// `version.json` del servidor para avisar de una versión nueva, y el service worker lo usa para renovar su caché.
const build_id = commit ? commit.slice(0, 10) : `b${Date.now().toString(36)}`;
const version_app = (JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }).version;

/** Tras el build: estampa el build en `sw.js` (si no, el navegador nunca ve un worker nuevo) y publica `version.json`. */
function version_plugin(): Plugin {
  let out_dir = 'dist';
  return {
    name: 'version_build',
    apply: 'build',
    configResolved: (c) => { out_dir = path.resolve(c.root, c.build.outDir); },
    closeBundle() {
      const sw = path.join(out_dir, 'sw.js');
      if (fs.existsSync(sw)) {
        const texto = fs.readFileSync(sw, 'utf8');
        const nuevo = texto.replace(/const VERSION = '[^']*';/, `const VERSION = 'batalla-naval-${build_id}';`);
        if (nuevo === texto) throw new Error('sw.js: no se encontró `const VERSION` para estampar el build');
        fs.writeFileSync(sw, nuevo);
      }
      fs.writeFileSync(path.join(out_dir, 'version.json'), JSON.stringify({ build: build_id, version: version_app, fecha: new Date().toISOString() }));
    },
  };
}

// Los source maps se suben únicamente en Vercel y con token: el build local no falla sin él.
const subir_source_maps = Boolean(process.env.VERCEL && process.env.SENTRY_AUTH_TOKEN && process.env.SENTRY_ORG && process.env.SENTRY_PROJECT);

export default defineConfig({
  // Rutas relativas: sirven igual desde file:// (Electron), Capacitor y GitHub Pages (/Battleship/).
  base: './',
  plugins: [
    react(),
    // En Vercel las rutas /sala/<código> e /invitar/<código> se reescriben a index.html: los recursos deben ser absolutos.
    { name: 'base_vercel', config: () => (process.env.VERCEL ? { base: '/' } : {}) },
    memoria_plugin(),
    version_plugin(),
    ...(subir_source_maps
      ? [
          sentryVitePlugin({
            org: process.env.SENTRY_ORG,
            project: process.env.SENTRY_PROJECT,
            authToken: process.env.SENTRY_AUTH_TOKEN,
            release: { name: commit || undefined },
            sourcemaps: { filesToDeleteAfterUpload: ['./dist/**/*.map'] },
          }),
        ]
      : []),
  ],
  define: {
    'import.meta.env.VITE_COMMIT_SHA': JSON.stringify(commit),
    'import.meta.env.VITE_BUILD_ID': JSON.stringify(build_id),
    ...(entorno === 'local' ? {} : { 'import.meta.env.VITE_APP_ENV': JSON.stringify(entorno) }),
  },
  build: { sourcemap: subir_source_maps ? 'hidden' : false },
  // En un worktree las dependencias pueden venir del repo principal (carpeta ascendente): se permite servirlas (fuentes) para evitar 403.
  server: { port: 5173, fs: { allow: [process.cwd(), ...ancestros_con_dependencias()] } },
  preview: { port: 4173 },
});
