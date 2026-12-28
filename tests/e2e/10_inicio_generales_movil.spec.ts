import { expect, test, type Page } from '@playwright/test';
import { start_battle_by_clicks } from './helpers';

const sin_desborde = async (page: Page) => {
  const { ancho, visible } = await page.evaluate(() => ({ ancho: document.documentElement.scrollWidth, visible: window.innerWidth }));
  expect(ancho, `desborde horizontal: ${ancho} > ${visible}`).toBeLessThanOrEqual(visible + 1);
};

test.describe('Página de inicio', () => {
  test('explica el juego y permite empezar contra la computadora', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    await expect(page.getByTestId('home-page')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Batalla Naval');
    await expect(page.getByTestId('home-how-it-works').getByRole('listitem')).toHaveCount(3);
    await expect(page.getByTestId('home-features').getByRole('listitem')).toHaveCount(8);
    await expect(page.getByTestId('home-general-avatar')).toHaveCount(6);
    await expect(page.getByTestId('home-continue')).toHaveCount(0);

    await page.getByTestId('home-start-cpu').click();
    await expect(page.getByTestId('home-page')).toHaveCount(0);
    await expect(page.getByTestId('screen-map')).toBeVisible();
  });

  test('el botón de versus abre el menú de versus y «Inicio» vuelve a la portada', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    await page.getByTestId('home-start-versus').click();
    await expect(page.getByTestId('home-page')).toHaveCount(0);
    await expect(page.getByTestId('mode-versus')).toHaveAttribute('aria-pressed', 'true');

    await page.getByTestId('home-button').click();
    await expect(page.getByTestId('home-page')).toBeVisible();
  });

  test('sin el parámetro de inicio el modo de prueba entra directo al mapa', async ({ page }) => {
    await page.goto('/?test_mode=true');
    await expect(page.getByTestId('home-page')).toHaveCount(0);
    await expect(page.getByTestId('screen-map')).toBeVisible();
  });
});

test.describe('Generales por país', () => {
  test('el resumen táctico muestra el general del país con su rango', async ({ page }) => {
    await page.goto('/?test_mode=true');
    await page.getByTestId('country-brazil').click();
    await expect(page.getByTestId('briefing-general')).toContainText('General de Brasil');
    await expect(page.getByTestId('briefing-general-rank')).toContainText('General de');
    const avatar = page.getByTestId('briefing-general').getByTestId('general-avatar');
    await expect(avatar).toHaveAttribute('data-seed', 'Brazil');
    await expect(avatar).toHaveAttribute('data-stars', /^[123]$/);
  });

  test('el general enemigo aparece durante la batalla', async ({ page }) => {
    await start_battle_by_clicks(page);
    await expect(page.getByTestId('enemy-general')).toBeVisible();
    await expect(page.getByTestId('enemy-general')).toContainText('General de');
  });

  test('países distintos tienen retratos distintos', async ({ page }) => {
    await page.goto('/?test_mode=true');
    await page.getByTestId('country-brazil').click();
    const a = await page.getByTestId('briefing-general').getByTestId('general-avatar').innerHTML();
    await page.getByTestId('clear-target-button').click();
    await page.getByTestId('country-china').click();
    const b = await page.getByTestId('briefing-general').getByTestId('general-avatar').innerHTML();
    expect(a).not.toEqual(b);
  });
});

test.describe('Móvil', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('la página de inicio cabe en el ancho del teléfono', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    await expect(page.getByTestId('home-start-cpu')).toBeVisible();
    await sin_desborde(page);
  });

  test('el mapa y la batalla caben en el ancho y las casillas se pueden tocar', async ({ page }) => {
    await start_battle_by_clicks(page);
    await sin_desborde(page);
    const celda = page.getByTestId('enemy-cell-A1');
    const caja = await celda.boundingBox();
    expect(caja!.width).toBeGreaterThanOrEqual(24);
    await celda.tap();
    await expect(celda).toHaveAttribute('data-state', 'hit');
  });
});

test.describe('Ayuda de voz', () => {
  test('el despliegue muestra cómo colocar un buque y la batalla cómo disparar', async ({ page }) => {
    await page.goto('/?test_mode=true');
    await expect(page.getByTestId('voice-help-map')).toBeVisible();
    await page.getByTestId('country-brazil').click();
    await page.getByTestId('deploy-fleet-button').click();
    const ayuda = page.getByTestId('voice-help-placement');
    await expect(ayuda).toContainText('Coloca el portaaviones en B3 horizontal');
    await expect(ayuda).toContainText('acostado');
    await expect(page.getByTestId('voice-help-map')).toHaveCount(0);
  });

  test('en la batalla se explica cómo disparar; solo hay voces en español (Latinoamérica primero) y se elige la voz', async ({ page }) => {
    await page.addInitScript(() => {
      const voces = [
        { name: 'Voz España', lang: 'es-ES', voiceURI: 'v-es' },
        { name: 'Paulina', lang: 'es-MX', voiceURI: 'v-mx' },
        { name: 'Sofía', lang: 'es-419', voiceURI: 'v-419' },
        { name: 'Alex', lang: 'en-US', voiceURI: 'v-en' },
        { name: 'Diego', lang: 'es-AR', voiceURI: 'v-ar' },
      ];
      Object.defineProperty(window.speechSynthesis, 'getVoices', { value: () => voces, configurable: true });
    });
    await start_battle_by_clicks(page, 'country-brazil', '/?test_mode=true&sin_persistencia=1'); // la prueba recarga y empieza otra batalla
    await expect(page.getByTestId('voice-help-battle')).toContainText('Fuego en B4');
    await expect(page.getByTestId('voice-lang-select')).toHaveCount(0);
    const opciones = await page.getByTestId('voice-hq-select').locator('option').allTextContents();
    const texto = opciones.join('|');
    expect(texto).toContain('Sofía');
    expect(texto).toContain('Paulina');
    expect(texto).toContain('Diego');
    expect(texto).toContain('España'); // es-ES sigue siendo español, pero va después de Latinoamérica
    expect(opciones.findIndex((o) => o.includes('España'))).toBeGreaterThan(opciones.findIndex((o) => o.includes('Diego')));
    expect(texto).not.toContain('Alex');
    await page.getByTestId('voice-hq-select').selectOption('v-mx');
    expect(await page.evaluate(() => localStorage.getItem('battleship.voz_hq'))).toBe('v-mx');
    await page.reload();
    await start_battle_by_clicks(page, 'country-brazil', '/?test_mode=true&sin_persistencia=1');
    await expect(page.getByTestId('voice-hq-select')).toHaveValue('v-mx');
  });
});
