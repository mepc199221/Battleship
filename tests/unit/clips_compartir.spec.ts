import { expect, test } from '@playwright/test';
import { CLIPS_COMPARTIR, texto_reto } from '../../src/data/clips_compartir';

test('los clips son datos con idioma, rutas públicas a prueba de prefijo y un marcador {url} en el reto', () => {
  expect(CLIPS_COMPARTIR.map((c) => c.id)).toEqual(['reto', 'historia']);
  for (const c of CLIPS_COMPARTIR) {
    expect(c.idioma).toBe('es');
    for (const r of [c.mp4, c.webm, c.poster]) { expect(r).toMatch(/demo\//); expect(r).not.toMatch(/^\.\//); }
    expect(c.reto).toContain('{url}');
    expect(texto_reto(c, 'https://x.test/')).toContain('https://x.test/');
    expect(texto_reto(c, 'https://x.test/')).not.toContain('{url}');
  }
  expect(new Set(CLIPS_COMPARTIR.map((c) => c.archivo)).size).toBe(2);
});
