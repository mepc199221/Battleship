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

  test('el video lleva audio propio (mp4 y webm), no se reproduce solo y al terminar invita: «Ven y prueba, te reto a una batalla naval»', async ({ page, request }) => {
    await page.goto('/?test_mode=true&inicio=on&online=on');
    const video = page.getByTestId('home-demo-video');
    await video.scrollIntoViewIfNeeded();
    // sin narración del navegador ni casilla para apagarla; el video no está silenciado y no arranca solo
    await expect(page.getByTestId('home-demo-narration')).toHaveCount(0);
    await expect(video).not.toHaveAttribute('muted', /.*/);
    await expect(video).not.toHaveAttribute('autoplay', /.*/);
    expect(await video.evaluate((v: HTMLVideoElement) => v.muted && v.defaultMuted)).toBe(false);
    expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
    // las dos fuentes existen y responden 200 con un tamaño razonable
    for (const [tipo, minimo] of [['mp4', 500_000], ['webm', 500_000]] as const) {
      await expect(video.locator(`source[type="video/${tipo}"]`)).toHaveCount(1);
      const r = await request.get(`/demo/partida.${tipo}`);
      expect(r.status()).toBe(200);
      expect((await r.body()).length).toBeGreaterThan(minimo);
    }
    // el panel final aparece en el evento «ended»
    await expect(page.getByTestId('home-demo-cta')).toHaveCount(0);
    await video.evaluate((v) => v.dispatchEvent(new Event('ended')));
    const cta = page.getByTestId('home-demo-cta');
    await expect(cta).toBeVisible();
    await expect(cta).toContainText('Ven y prueba');
    await expect(cta).toContainText('Te reto a una batalla naval');
    await expect(page.getByTestId('home-demo-replay')).toBeVisible();
    await page.getByTestId('home-demo-cta-play').click();
    await expect(page.getByTestId('home-page')).toHaveCount(0);
  });
});
