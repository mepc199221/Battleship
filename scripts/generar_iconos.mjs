#!/usr/bin/env node
/**
 * Genera los iconos PNG de la PWA y de las apps (Electron/Android) desde public/favicon.svg con Chromium (Playwright).
 *   node scripts/generar_iconos.mjs
 * Salida: public/icons/{icon-192,icon-512,icon-maskable-512,apple-touch-icon}.png y build/icon.png (1024, para electron-builder).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const svg = fs.readFileSync(path.join(raiz, 'public', 'favicon.svg'), 'utf-8').replace(/<svg /, '<svg width="100%" height="100%" ');
const fondo = '#030a07';

/** @param {number} tam @param {{escala?: number, fondo?: string|null}} opciones */
function html(tam, { escala = 1, fondo: color = null } = {}) {
  const lado = Math.round(tam * escala);
  return `<!doctype html><html><body style="margin:0;width:${tam}px;height:${tam}px;background:${color ?? 'transparent'};display:flex;align-items:center;justify-content:center">
    <div style="width:${lado}px;height:${lado}px">${svg}</div></body></html>`;
}

const iconos = [
  { archivo: 'public/icons/icon-192.png', tam: 192 },
  { archivo: 'public/icons/icon-512.png', tam: 512 },
  // Maskable: el logo ocupa el ~66 % central (zona segura) sobre un fondo a sangre.
  { archivo: 'public/icons/icon-maskable-512.png', tam: 512, escala: 0.66, fondo },
  // iOS no admite transparencia: fondo sólido.
  { archivo: 'public/icons/apple-touch-icon.png', tam: 180, fondo },
  { archivo: 'build/icon.png', tam: 1024 },
];

const navegador = await chromium.launch();
try {
  for (const { archivo, tam, escala, fondo: color } of iconos) {
    const pagina = await navegador.newPage({ viewport: { width: tam, height: tam }, deviceScaleFactor: 1 });
    await pagina.setContent(html(tam, { escala, fondo: color }));
    const destino = path.join(raiz, archivo);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    await pagina.screenshot({ path: destino, omitBackground: !color });
    await pagina.close();
    console.log(`${archivo} (${tam}x${tam}) ${fs.statSync(destino).size} bytes`);
  }
} finally {
  await navegador.close();
}
