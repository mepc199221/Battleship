import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { url_publica } from '../../src/services/url_publica';

test.describe('recursos a prueba de prefijo', () => {
  test('url_publica resuelve contra BASE_URL', () => {
    expect(url_publica('demo/partida.mp4', '/')).toBe('/demo/partida.mp4');
    expect(url_publica('./demo/partida.mp4', '/')).toBe('/demo/partida.mp4');
    expect(url_publica('/favicon.svg', './')).toBe('./favicon.svg');
  });

  test('index.html referencia manifest, favicon e icono con %BASE_URL%', () => {
    const html = readFileSync('index.html', 'utf8');
    for (const r of ['favicon.svg', 'manifest.webmanifest', 'icons/apple-touch-icon.png']) {
      expect(html).toContain(`href="%BASE_URL%${r}"`);
      expect(html).not.toContain(`href="./${r}"`);
    }
  });

  test('ningún componente referencia recursos públicos con "./" relativo al documento', () => {
    for (const f of ['src/components/DemoVideo.tsx', 'src/components/ClipsCarrusel.tsx', 'src/data/clips_compartir.ts', 'src/components/HomePage.tsx', 'src/online/share.ts']) {
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/['"`]\.\/(demo|favicon|icons|manifest)/);
    }
  });
});
