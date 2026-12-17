import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const leer = (ruta: string) => fs.readFileSync(path.join(raiz, ruta), 'utf-8');

function tamano_png(ruta: string): { ancho: number; alto: number } {
  const b = fs.readFileSync(path.join(raiz, ruta));
  expect(b.subarray(1, 4).toString('ascii'), `${ruta} no es PNG`).toBe('PNG');
  return { ancho: b.readUInt32BE(16), alto: b.readUInt32BE(20) };
}

test.describe('Empaquetado e instalación', () => {
  test('el manifiesto es válido y sus iconos existen con el tamaño declarado', () => {
    const m = JSON.parse(leer('public/manifest.webmanifest'));
    expect(m.name).toBeTruthy();
    expect(m.short_name).toBeTruthy();
    expect(m.display).toBe('standalone');
    expect(m.start_url).toBe('./');
    expect(m.theme_color).toMatch(/^#[0-9a-f]{6}$/i);
    const png = m.icons.filter((i: { type: string }) => i.type === 'image/png');
    expect(png.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
    expect(m.icons.some((i: { purpose: string }) => i.purpose === 'maskable')).toBe(true);
    for (const icono of png) {
      const { ancho, alto } = tamano_png(path.join('public', icono.src));
      expect(`${ancho}x${alto}`).toBe(icono.sizes);
    }
    expect(tamano_png('public/icons/apple-touch-icon.png')).toEqual({ ancho: 180, alto: 180 });
  });

  test('index.html enlaza manifiesto e icono sin fuentes externas', () => {
    const html = leer('index.html');
    expect(html).toContain('rel="manifest"');
    expect(html).toContain('apple-touch-icon');
    expect(html).not.toContain('fonts.googleapis.com');
  });

  test('el service worker existe, es relativo y nunca cachea /api/', () => {
    const sw = leer('public/sw.js');
    expect(sw).toMatch(/pathname\.includes\('\/api\/'\)\) return/);
    expect(sw).toContain('caches.delete');
    expect(sw).not.toMatch(/cache\.add\('\//);
  });

  test('Vite usa rutas relativas y el empaquetado está configurado', () => {
    expect(leer('vite.config.ts')).toContain("base: './'");
    const pkg = JSON.parse(leer('package.json'));
    expect(pkg.main).toBe('electron/main.cjs');
    for (const s of ['desktop:build:win', 'desktop:build:mac', 'desktop:build:linux', 'android:build']) expect(pkg.scripts[s]).toBeTruthy();
    expect(pkg.build.appId).toBe('com.batallanaval.app');
    expect(fs.existsSync(path.join(raiz, 'electron/main.cjs'))).toBe(true);
    expect(leer('capacitor.config.ts')).toContain("webDir: 'dist'");
  });

  test('existen los workflows de publicación', () => {
    const release = leer('.github/workflows/release.yml');
    expect(release).toContain('desktop:build');
    expect(release).toContain('assembleDebug');
    expect(leer('.github/workflows/pages.yml')).toContain('deploy-pages');
  });
});
