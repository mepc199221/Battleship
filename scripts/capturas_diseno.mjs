// Captura la UI (inicio, despliegue, batalla y móvil) en docs/diseno/capturas/ (o la carpeta dada en SALIDA).
// Uso: BASE=http://localhost:5274 node scripts/capturas_diseno.mjs [prefijo]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const base = process.env.BASE ?? 'http://localhost:5273';
const salida = process.env.SALIDA ?? 'docs/diseno/capturas';
const prefijo = process.argv[2] ?? '';
mkdirSync(salida, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'es-ES' });
const page = await ctx.newPage();
const foto = (n) => page.screenshot({ path: `${salida}/${prefijo}${n}.png` });

await page.goto(`${base}/?test_mode=true&inicio=on`);
await page.getByTestId('home-page').waitFor();
await page.waitForTimeout(600);
await foto('01_inicio');

await page.getByTestId('home-start-cpu').click();
await page.getByTestId('country-brazil').click();
await page.getByTestId('deploy-fleet-button').click();
await page.getByTestId('auto-deploy-button').click();
await page.waitForTimeout(1200);
await foto('02_despliegue');

await page.getByTestId('start-battle-button').click();
await page.getByTestId('screen-battle').waitFor();
for (const c of ['A1', 'B1', 'E5', 'A3', 'F1']) {
  await page.getByTestId(`enemy-cell-${c}`).click();
  await page.getByTestId('turn-indicator').and(page.locator('[data-turn="player"]')).waitFor();
}
await page.waitForTimeout(1200);
await foto('03_batalla');

const movil = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'es-ES', isMobile: true, hasTouch: true });
const m = await movil.newPage();
await m.goto(`${base}/?test_mode=true&inicio=on`);
await m.getByTestId('home-page').waitFor();
await m.waitForTimeout(500);
await m.screenshot({ path: `${salida}/${prefijo}04_movil_inicio.png` });
await m.getByTestId('home-start-cpu').click();
await m.getByTestId('country-brazil').click();
await m.getByTestId('deploy-fleet-button').click();
await m.getByTestId('start-battle-button').click();
await m.getByTestId('screen-battle').waitFor();
for (const c of ['A1', 'B1', 'E5']) {
  await m.getByTestId(`enemy-cell-${c}`).click();
  await m.getByTestId('turn-indicator').and(m.locator('[data-turn="player"]')).waitFor();
}
await m.waitForTimeout(900);
await m.screenshot({ path: `${salida}/${prefijo}05_movil_batalla.png` });
await browser.close();
