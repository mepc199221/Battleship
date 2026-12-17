import { defineConfig, devices } from '@playwright/test';

const port = 5273;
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
    // Sin animación del oleaje del fondo: con muchas pruebas en paralelo repintaría sin parar.
    reducedMotion: 'reduce',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: `npm run dev -- --port ${port} --strictPort`,
    url: base_url,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
