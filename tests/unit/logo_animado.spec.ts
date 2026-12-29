import { expect, test } from '@playwright/test';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import LogoAnimado from '../../src/components/LogoAnimado';
import { es } from '../../src/i18n/textos/es';
import { en } from '../../src/i18n/textos/en';
import { readFileSync } from 'node:fs';

test.describe('LogoAnimado', () => {
  test('arranque: role=status con texto accesible «Cargando…» y logo SVG', () => {
    const html = renderToStaticMarkup(createElement(LogoAnimado, { variante: 'arranque' }));
    expect(html).toContain('role="status"');
    expect(html).toContain('data-variante="arranque"');
    expect(html).toContain('Cargando…');
    expect(html).toContain('<svg');
    expect(html).not.toContain('aria-hidden="true"><svg'); // el contenedor no se oculta: es un estado
  });

  test('transición: decorativa (aria-hidden), sin role=status ni texto', () => {
    const html = renderToStaticMarkup(createElement(LogoAnimado, { variante: 'transicion', pantalla_completa: true }));
    expect(html).toContain('data-variante="transicion"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain('role="status"');
    expect(html).not.toContain('Cargando');
    expect(html).toContain('logo-anim-completa');
  });

  test('textos es/en con paridad', () => {
    expect(es['carga.cargando']).toBe('Cargando…');
    expect(en['carga.cargando']).toBe('Loading…');
  });

  test('CSS: todo movimiento está bajo prefers-reduced-motion: no-preference y hay regla de movimiento reducido', () => {
    const css = readFileSync('src/index.css', 'utf8').split('Logo animado (LogoAnimado)')[1];
    expect(css).toContain('@media (prefers-reduced-motion: no-preference)');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    const fuera = css.split('@media (prefers-reduced-motion: no-preference)')[0];
    expect(fuera).not.toMatch(/animation:/);
  });

  test('index.html: pantalla inicial sin scripts inline (CSP) y con movimiento condicionado', () => {
    const html = readFileSync('index.html', 'utf8');
    expect(html).toContain('id="arranque-inicial"');
    const sin_modulo = html.replace(/<script type="module" src="[^"]+"><\/script>/, '');
    expect(sin_modulo).not.toMatch(/<script/i);
    expect(html).not.toMatch(/\son\w+=/i);
    expect(html).toContain('prefers-reduced-motion: no-preference');
  });
});
