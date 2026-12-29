import { expect, test, type Page } from '@playwright/test';
import { abrir_menu_opciones } from './helpers';

/** Idiomas (fases 0 y 1): selector sin sesión, prefijos /es y /en, independencia de la sesión y portada en inglés. */
const sin_idioma_guardado = { cookies: [], origins: [] };
const guardado = (page: Page) => page.evaluate(() => localStorage.getItem('battleship.idioma'));
/** El selector vive en el menú lateral: se abre si hace falta y se pulsa el idioma. */
const elegir = async (page: Page, i: 'es' | 'en') => {
  if (!(await page.getByTestId('menu-opciones').isVisible())) await abrir_menu_opciones(page);
  await page.getByTestId(`language-${i}`).click();
};
const sin_desborde = async (page: Page) => {
  const { ancho, visible } = await page.evaluate(() => ({ ancho: document.documentElement.scrollWidth, visible: window.innerWidth }));
  expect(ancho, `desborde horizontal: ${ancho} > ${visible}`).toBeLessThanOrEqual(visible + 1);
};

test.describe('idiomas · selector y resolución', () => {
  test('el selector se ve sin sesión, cambia a inglés sin recargar, guarda la elección y escribe el prefijo', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    await abrir_menu_opciones(page);
    await expect(page.getByTestId('language-selector')).toBeVisible();
    await expect(page.getByTestId('language-es')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('language-en')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('home-start-cpu')).toContainText('Jugar contra la computadora');
    await page.evaluate(() => { (window as unknown as { __marca: number }).__marca = 1; });
    const api: string[] = [];
    page.on('request', (r) => { if (r.url().includes('/api/')) api.push(r.url()); });

    await elegir(page, 'en');
    await expect(page.getByTestId('home-start-cpu')).toContainText('Play against the computer');
    await expect(page.getByTestId('language-en')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page).toHaveTitle(/Command Center/);
    expect(await guardado(page)).toBe('en');
    expect(new URL(page.url()).pathname).toBe('/en/');
    expect(new URL(page.url()).search).toBe('?test_mode=true&inicio=on');
    expect(await page.evaluate(() => (window as unknown as { __marca?: number }).__marca)).toBe(1); // sin recargar
    expect(api, 'el idioma no viaja a la API').toEqual([]);
  });

  test('recargar mantiene el idioma elegido', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    await elegir(page, 'en');
    await expect(page.getByTestId('home-start-cpu')).toContainText('Play against');
    await page.reload();
    await expect(page.getByTestId('home-start-cpu')).toContainText('Play against');
    await page.goto('/?test_mode=true&inicio=on'); // la URL sin prefijo: gana lo guardado
    await expect(page.getByTestId('home-start-cpu')).toContainText('Play against');
    await elegir(page, 'es');
    await expect(page.getByTestId('home-start-cpu')).toContainText('Jugar contra la computadora');
    expect(new URL(page.url()).pathname).toBe('/es/');
    await page.reload();
    await expect(page.getByTestId('home-start-cpu')).toContainText('Jugar contra la computadora');
  });

  test('el prefijo /en/ manda solo en esa visita: no sobrescribe lo guardado', async ({ page }) => {
    await page.goto('/en/?test_mode=true&inicio=on'); // guardado = es (config de la suite)
    await expect(page.getByTestId('home-start-cpu')).toContainText('Play against the computer');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect(await guardado(page)).toBe('es');
    await page.goto('/?test_mode=true&inicio=on');
    await expect(page.getByTestId('home-start-cpu')).toContainText('Jugar contra la computadora');
  });

  test('/es/ y /en/ cargan la app completa (portada, logo, manifest) sin recursos rotos ni HTML por recurso', async ({ page }) => {
    for (const prefijo of ['/es/', '/en/']) {
      const html_indebido: string[] = [];
      page.on('response', (r) => {
        const tipo = r.request().resourceType();
        if (['image', 'media', 'script', 'stylesheet', 'manifest', 'font'].includes(tipo) && (r.headers()['content-type'] ?? '').includes('text/html')) html_indebido.push(`${tipo} ${r.url()}`);
      });
      await page.goto(`${prefijo}?test_mode=true&inicio=on`);
      await expect(page.getByTestId('home-page')).toBeVisible();
      await expect.poll(() => page.getByTestId('home-logo').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
      const manifest = await page.evaluate(async () => {
        const href = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!.href;
        const r = await fetch(href);
        return { href, tipo: r.headers.get('content-type') ?? '', ok: r.ok };
      });
      expect(new URL(manifest.href).pathname, prefijo).toBe('/manifest.webmanifest');
      expect(manifest.tipo).not.toContain('text/html');
      expect(html_indebido, prefijo).toEqual([]);
      await page.goto('about:blank');
    }
  });

  test.describe('sin idioma guardado', () => {
    test.use({ storageState: sin_idioma_guardado });

    test('navegador en español: portada en español y no se escribe nada', async ({ page }) => {
      await page.goto('/?test_mode=true&inicio=on');
      await expect(page.getByTestId('home-start-cpu')).toContainText('Jugar contra la computadora');
      expect(await guardado(page)).toBeNull();
    });
  });

  test.describe('navegador en inglés sin idioma guardado', () => {
    test.use({ storageState: sin_idioma_guardado, locale: 'en-GB' });

    test('sale en inglés y no se guarda lo autodetectado', async ({ page }) => {
      await page.goto('/?test_mode=true&inicio=on');
      await expect(page.getByTestId('home-start-cpu')).toContainText('Play against the computer');
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      expect(await guardado(page)).toBeNull();
    });
  });

  test.describe('navegador en francés sin idioma guardado', () => {
    test.use({ storageState: sin_idioma_guardado, locale: 'fr-FR' });

    test('cae en español', async ({ page }) => {
      await page.goto('/?test_mode=true&inicio=on');
      await expect(page.getByTestId('home-start-cpu')).toContainText('Jugar contra la computadora');
    });
  });
});

test.describe('idiomas · independencia de la sesión y los ajustes', () => {
  test('cambiar de idioma no toca la sesión ni los demás ajustes; cerrar sesión no toca el idioma', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    // La sesión se simula con valores de prueba que se borran al terminar la prueba (contexto aislado).
    await page.evaluate(() => {
      localStorage.setItem('ba_online_session', 'sesion-de-prueba');
      localStorage.setItem('battleship.modo_narrativo', 'off');
      localStorage.setItem('battleship_musica', JSON.stringify({ track_id: 'trueno', volume: 0.35, enabled: false }));
    });
    const ajenas = () => page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k !== 'battleship.idioma')));
    const antes = await ajenas();
    await elegir(page, 'en');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect(await ajenas()).toEqual(antes);
    expect(await guardado(page)).toBe('en');

    await page.evaluate(() => localStorage.removeItem('ba_online_session')); // lo que hace cerrar sesión
    expect(await guardado(page)).toBe('en');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });

  test('el menú de modo también permite cambiar el idioma sin perder la pantalla', async ({ page }) => {
    await page.goto('/?test_mode=true');
    await expect(page.getByTestId('mode-menu')).toContainText('Modo de juego');
    await page.getByTestId('mode-versus').click();
    await elegir(page, 'en');
    await expect(page.getByTestId('mode-menu')).toContainText('Game mode');
    await expect(page.getByTestId('mode-versus')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('mode-versus')).toContainText('2 to 4 players');
  });

  test('el aviso de versión nueva sale en inglés y en español', async ({ page }) => {
    await page.goto('/en/?test_mode=true&inicio=on');
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('ba:nueva-version')));
    await expect(page.getByTestId('update-banner')).toContainText('A new version');
    await expect(page.getByTestId('update-reload')).toHaveText('Update now');
    await elegir(page, 'es');
    await expect(page.getByTestId('update-banner')).toContainText('versión nueva');
    await expect(page.getByTestId('update-reload')).toHaveText('Actualizar ahora');
  });
});

test.describe('idiomas · portada a 390 px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const [nombre, ruta] of [['español', '/?test_mode=true&inicio=on'], ['inglés', '/en/?test_mode=true&inicio=on'], ['pseudo-localización', '/?test_mode=true&inicio=on&idioma=pseudo']] as const) {
    test(`sin desborde horizontal y con el selector visible (${nombre})`, async ({ page }) => {
      await page.goto(ruta);
      await expect(page.getByTestId('home-page')).toBeVisible();
      await abrir_menu_opciones(page);
      await expect(page.getByTestId('language-selector')).toBeInViewport();
      await sin_desborde(page);
    });
  }

  test('portada en inglés sin literales en español visibles (texto propio de la interfaz)', async ({ page }) => {
    await page.goto('/en/?test_mode=true&inicio=on');
    const texto = await page.getByTestId('home-page').innerText();
    // Los títulos de los clips son datos en español (el video está en español); el encabezado de la sección sí se traduce.
    await expect(page.locator('#clips-titulo')).not.toContainText('Reta a tus amigos');
    for (const palabra of ['Elija', 'Jugar', 'Despliegue', 'Qué incluye', 'Cómo se juega', 'Un general por país', 'Mira una partida', 'Recluta', 'Veterano']) {
      expect(texto, palabra).not.toContain(palabra);
    }
    await expect(page.getByTestId('home-how-it-works').getByRole('listitem')).toHaveCount(3);
    await expect(page.getByTestId('home-features').getByRole('listitem')).toHaveCount(8);
  });
});
