import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { sentryVitePlugin } from '@sentry/vite-plugin';
import { memoria_plugin } from './scripts/memoria_plugin';
import { resolver_entorno } from './src/services/entorno_app';

// Datos de despliegue: solo existen en el build de Vercel.
const commit = process.env.VERCEL_GIT_COMMIT_SHA ?? '';
const entorno = resolver_entorno({
  app_env: process.env.VITE_APP_ENV,
  vercel_env: process.env.VERCEL_ENV,
  rama: process.env.VERCEL_GIT_COMMIT_REF,
});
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
    ...(entorno === 'local' ? {} : { 'import.meta.env.VITE_APP_ENV': JSON.stringify(entorno) }),
  },
  build: { sourcemap: subir_source_maps ? 'hidden' : false },
  server: { port: 5173 },
  preview: { port: 4173 },
});
