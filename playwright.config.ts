import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.PW_PORT ?? 5273); // PW_PORT permite varios worktrees a la vez
const base_url = `http://localhost:${port}`;

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : 6, // el WebGL por software de las pruebas es pesado: más trabajadores solo añaden fallos por carga
  reporter: [['list'], ['html', { open: 'never' }]],
  timeout: 30_000,
  expect: { timeout: 7_000 },
  use: {
    baseURL: base_url,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    locale: 'es-ES',
    // La suite existente fija el idioma en español (battleship.idioma = es) para no depender del navegador.
    // Las pruebas de idiomas que necesitan «sin elección guardada» lo anulan con `test.use({ storageState: sin_idioma_guardado })`.
    storageState: { cookies: [], origins: [{ origin: base_url, localStorage: [{ name: 'battleship.idioma', value: 'es' }] }] },
    // Sin animación del oleaje del fondo: con muchas pruebas en paralelo repintaría sin parar.
    reducedMotion: 'reduce',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: `npm run dev -- --port ${port} --strictPort`,
    url: base_url,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    // Las pruebas nunca deben leer el `.env` local (claves reales de Supabase, interruptor online, Sentry):
    // las variables ya presentes en el entorno tienen prioridad sobre los archivos .env en Vite.
    env: {
      VITE_ONLINE: '',
      VITE_API_BASE_URL: '',
      VITE_SUPABASE_URL: '',
      VITE_SUPABASE_ANON_KEY: '',
      VITE_SENTRY_DSN: '',
      VITE_TURNSTILE_SITE_KEY: '',
      VITE_APP_ENV: '',
    },
  },
});
