import { expect, test, type Page } from '@playwright/test';
import { abrir_menu_opciones } from './helpers';

/** Menú lateral «Opciones de juego»: accesibilidad, contenido, idioma, tutorial, tamaños y modo historia. */

const sin_desborde = async (page: Page) => {
  const { ancho, visible } = await page.evaluate(() => ({ ancho: document.documentElement.scrollWidth, visible: window.innerWidth }));
  expect(ancho, `desborde horizontal: ${ancho} > ${visible}`).toBeLessThanOrEqual(visible + 1);
};
const foco_dentro = (page: Page) => page.evaluate(() => !!document.activeElement?.closest('[data-testid="menu-opciones"]'));

test.describe('menú de opciones · apertura y cierre', () => {
  test('abre y cierra con el botón cerrar, Esc y clic fuera; el foco vuelve al botón', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    const boton = page.getByTestId('menu-opciones-boton');
    await expect(page.getByTestId('menu-opciones')).toHaveCount(0);
    await expect(boton).toHaveAttribute('aria-expanded', 'false');
    await boton.click();
    const menu = page.getByTestId('menu-opciones');
    await expect(menu).toHaveAttribute('role', 'dialog');
    await expect(menu).toHaveAttribute('aria-modal', 'true');
    await expect(menu).toHaveAccessibleName('Opciones de juego');
    await expect(boton).toHaveAttribute('aria-expanded', 'true');

    await page.getByTestId('menu-opciones-cerrar').click();
    await expect(menu).toHaveCount(0);
    await expect(boton).toBeFocused();

    await boton.click();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(boton).toBeFocused();

    await boton.click();
    await page.mouse.click(10, 300); // fuera del panel (a la izquierda)
    await expect(menu).toHaveCount(0);
    await expect(boton).toBeFocused();
  });

  test('el foco queda atrapado con Tab y Mayús+Tab', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    await abrir_menu_opciones(page);
    expect(await foco_dentro(page)).toBe(true);
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      expect(await foco_dentro(page), `Tab ${i}`).toBe(true);
    }
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Shift+Tab');
      expect(await foco_dentro(page), `Mayús+Tab ${i}`).toBe(true);
    }
  });

  test('se abre con el teclado (Enter sobre el botón)', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    await page.getByTestId('menu-opciones-boton').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('menu-opciones')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('menu-opciones')).toHaveCount(0);
  });
});

test.describe('menú de opciones · contenido', () => {
  test('secciones con título y orden: Ayuda, Idioma, Artefactos, Aplicación', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    await abrir_menu_opciones(page);
    const titulos = await page.getByTestId('menu-opciones').locator('h3').allTextContents();
    expect(titulos).toEqual(['Ayuda', 'Idioma', 'Artefactos', 'Aplicación']);
    await expect(page.getByTestId('home-start-tour')).toContainText('Cómo se juega');
    await expect(page.getByTestId('menu-ayuda-controles')).toBeVisible();
    await expect(page.getByTestId('language-selector')).toBeVisible();
    await expect(page.getByTestId('menu-opciones').getByText(/^Versión /)).toBeVisible();
  });

  test('la portada ya no trae el tutorial ni el selector de idioma sueltos', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    await expect(page.getByTestId('home-start-tour')).toHaveCount(0);
    await expect(page.getByTestId('language-selector')).toHaveCount(0);
    await expect(page.getByTestId('home-start-cpu')).toBeVisible();
  });

  test('lista «Qué hace cada artefacto» con los 8 poderes y su descripción', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    await abrir_menu_opciones(page);
    await expect(page.getByTestId('menu-artefactos-lista').getByRole('listitem')).toHaveCount(8);
    for (const nombre of ['Escudo', 'Munición incendiaria', 'Ola de hielo', 'Rayo', 'Corrosión', 'Desvío', 'Radio', 'Reparación']) {
      await expect(page.getByTestId('menu-artefactos-lista')).toContainText(nombre);
    }
    await expect(page.getByTestId('menu-artefacto-escudo')).toContainText('absorbe');
  });

  test('sin el modo online no hay entrada a la tienda', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    await abrir_menu_opciones(page);
    await expect(page.getByTestId('menu-artefactos-abrir')).toHaveCount(0);
  });

  test('el idioma se cambia desde el menú y el contenido del menú también cambia', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    await abrir_menu_opciones(page);
    await page.getByTestId('language-en').click();
    await expect(page.getByTestId('home-start-cpu')).toContainText('Play against the computer');
    await expect(page.getByTestId('menu-opciones')).toHaveAccessibleName('Game options');
    await expect(page.getByTestId('menu-artefacto-radio')).toContainText('Launches a burst of 4 missiles');
    await expect(page.getByTestId('menu-opciones').locator('h3')).toHaveText(['Help', 'Language', 'Artifacts', 'App']);
  });

  test('el aviso de versión nueva aparece en el menú y conserva el banner', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    await abrir_menu_opciones(page);
    await expect(page.getByTestId('menu-actualizacion')).toHaveCount(0);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('ba:nueva-version')));
    await expect(page.getByTestId('menu-actualizacion')).toBeVisible();
    await expect(page.getByTestId('menu-update-reload')).toBeVisible();
    await expect(page.getByTestId('update-banner')).toBeAttached();
  });

  test('el tutorial se abre desde el menú y este se cierra', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    await abrir_menu_opciones(page);
    await page.getByTestId('home-start-tour').click();
    await expect(page.getByTestId('menu-opciones')).toHaveCount(0);
    await expect(page.getByTestId('tour-bubble')).toBeVisible();
  });
});

test.describe('menú de opciones · tamaños', () => {
  for (const [nombre, w, h] of [['390x844', 390, 844], ['844x390', 844, 390]] as const) {
    test(`sin desbordes y con scroll interno (${nombre})`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/?test_mode=true&inicio=on');
      await abrir_menu_opciones(page);
      await sin_desborde(page);
      const caja = (await page.getByTestId('menu-opciones').boundingBox())!;
      expect(caja.x).toBeGreaterThanOrEqual(0);
      expect(caja.x + caja.width).toBeLessThanOrEqual(w + 1);
      expect(caja.height).toBeLessThanOrEqual(h + 1);
      const cerrar = (await page.getByTestId('menu-opciones-cerrar').boundingBox())!;
      expect(cerrar.width).toBeGreaterThanOrEqual(43);
      expect(cerrar.height).toBeGreaterThanOrEqual(43);
      await page.getByTestId('menu-seccion-aplicacion').scrollIntoViewIfNeeded();
      await expect(page.getByTestId('menu-seccion-aplicacion')).toBeInViewport();
      await sin_desborde(page);
    });
  }
});

test.describe('menú de opciones · en partida', () => {
  test('aparece en la partida contra la computadora con objetivo táctil y abre el tutorial', async ({ page }) => {
    await page.goto('/?test_mode=true');
    const boton = page.getByTestId('menu-opciones-boton');
    await expect(boton).toHaveAttribute('data-variante', 'partida');
    expect((await boton.boundingBox())!.width).toBeGreaterThanOrEqual(43);
    await expect(page.getByTestId('tour-open-button')).toHaveCount(0);
    await abrir_menu_opciones(page);
    await page.getByTestId('tour-open-button').click();
    await expect(page.getByTestId('tour-bubble')).toBeVisible();
  });

  test('versus: el menú está disponible', async ({ page }) => {
    await page.goto('/?test_mode=true');
    await page.getByTestId('mode-versus').click();
    await abrir_menu_opciones(page);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('menu-opciones')).toHaveCount(0);
  });
});

test.describe('menú de opciones · modo historia', () => {
  async function zarpar(page: Page) {
    await page.goto('/?test_mode=true&inicio=on');
    await page.getByTestId('home-start-historia').click();
    await page.getByTestId('historia-select-pais').selectOption('Afghanistan');
    await page.getByTestId('historia-zarpar').click();
    await expect(page.getByTestId('historia-escena')).toBeVisible();
    await page.waitForFunction(() => window.__historia__ !== undefined);
  }
  const estado = (page: Page) => page.evaluate(() => ({ disparos: window.__historia__!.disparos(), carril: window.__historia__!.barco().carril }));

  test('pausa la ruta al abrir, la reanuda al cerrar y no dispara ni mueve nada', async ({ page }) => {
    await zarpar(page);
    const pausa = page.getByTestId('historia-pausa');
    await expect(pausa).toHaveAttribute('aria-pressed', 'false');
    const antes = await estado(page);
    await abrir_menu_opciones(page);
    await expect(pausa).toHaveAttribute('aria-pressed', 'true');
    for (const k of ['Space', 'ArrowLeft', 'r', 'e', 'p']) await page.keyboard.press(k); // no llegan al juego
    await expect(pausa).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape'); // cierra el menú; no alterna la pausa por su cuenta
    await expect(page.getByTestId('menu-opciones')).toHaveCount(0);
    await expect(pausa).toHaveAttribute('aria-pressed', 'false');
    expect(await estado(page)).toEqual(antes);
  });

  test('si la ruta ya estaba en pausa, cerrar el menú no la reanuda', async ({ page }) => {
    await zarpar(page);
    await page.getByTestId('historia-pausa').click();
    await expect(page.getByTestId('historia-pausa')).toHaveAttribute('aria-pressed', 'true');
    await abrir_menu_opciones(page);
    await page.getByTestId('menu-opciones-cerrar').click();
    await expect(page.getByTestId('historia-pausa')).toHaveAttribute('aria-pressed', 'true');
  });
});
