import { expect, test } from '@playwright/test';

test.describe('Portada: título, acceso online y video narrado', () => {
  test('al pulsar «Batalla Naval» del encabezado se vuelve a la portada', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    await page.getByTestId('home-start-versus').click();
    await expect(page.getByTestId('home-page')).toHaveCount(0);
    await page.getByTestId('title-home').click();
    await expect(page.getByTestId('home-page')).toBeVisible();
  });

  test('sin el modo online activo la portada no muestra «Jugar online»', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    await expect(page.getByTestId('home-start-online')).toHaveCount(0);
  });

  test('con el modo online activo la portada ofrece «Jugar online» y abre el modo online', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on&online=on');
    const boton = page.getByTestId('home-start-online');
    await expect(boton).toBeVisible();
    await expect(boton).toContainText('Jugar online');
    await boton.click();
    await expect(page.getByTestId('home-page')).toHaveCount(0);
    await expect(page.getByText('Modo online').first()).toBeVisible();
  });

  test('el video se narra con voz, se puede apagar y al terminar invita: «Ven y prueba, te reto a una batalla naval»', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on&online=on');
    const video = page.getByTestId('home-demo-video');
    await video.scrollIntoViewIfNeeded();
    await expect(page.getByTestId('home-demo-narration')).toBeChecked();

    // Se simula el avance del video: la narración sigue a los subtítulos
    await page.evaluate(() => {
      const v = document.querySelector('[data-testid="home-demo-video"]') as HTMLVideoElement;
      (window as unknown as { __v: HTMLVideoElement }).__v = v;
      Object.defineProperty(v, 'currentTime', { configurable: true, writable: true, value: 3 });
      v.dispatchEvent(new Event('timeupdate'));
    });
    let dicho = await page.evaluate(() => (window as unknown as { __battleship_spoken__?: string[] }).__battleship_spoken__ ?? []);
    expect(dicho.at(-1)).toContain('Bienvenido, General');

    await page.evaluate(() => {
      const v = (window as unknown as { __v: HTMLVideoElement }).__v;
      (v as unknown as { currentTime: number }).currentTime = 36;
      v.dispatchEvent(new Event('timeupdate'));
    });
    dicho = await page.evaluate(() => (window as unknown as { __battleship_spoken__?: string[] }).__battleship_spoken__ ?? []);
    expect(dicho.at(-1)).toContain('Fuego en A7');

    // Apagada la narración no se dice nada más
    await page.getByTestId('home-demo-narration').uncheck();
    const antes = dicho.length;
    await page.evaluate(() => {
      const v = (window as unknown as { __v: HTMLVideoElement }).__v;
      (v as unknown as { currentTime: number }).currentTime = 55;
      v.dispatchEvent(new Event('timeupdate'));
    });
    expect(await page.evaluate(() => ((window as unknown as { __battleship_spoken__?: string[] }).__battleship_spoken__ ?? []).length)).toBe(antes);

    // Al terminar: invitación final con botón para jugar online
    await page.getByTestId('home-demo-narration').check();
    await page.evaluate(() => (window as unknown as { __v: HTMLVideoElement }).__v.dispatchEvent(new Event('ended')));
    const cta = page.getByTestId('home-demo-cta');
    await expect(cta).toBeVisible();
    await expect(cta).toContainText('Ven y prueba');
    await expect(cta).toContainText('Te reto a una batalla naval');
    dicho = await page.evaluate(() => (window as unknown as { __battleship_spoken__?: string[] }).__battleship_spoken__ ?? []);
    expect(dicho.at(-1)).toContain('Ven y prueba');
    await page.getByTestId('home-demo-cta-play').click();
    await expect(page.getByTestId('home-page')).toHaveCount(0);
  });
});
