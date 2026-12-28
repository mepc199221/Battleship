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

  test('con el modo online activo y SIN sesión la portada pide «Iniciar sesión / Registrarte» y oculta los modos de juego', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on&online=on');
    await expect(page.getByTestId('home-login')).toBeVisible();
    await expect(page.getByTestId('home-start-online')).toHaveCount(0);
    await expect(page.getByTestId('home-start-cpu')).toHaveCount(0);
    await expect(page.getByTestId('home-start-versus')).toHaveCount(0);
    await expect(page.getByTestId('home-start-historia')).toBeVisible(); // la historia se puede probar sin cuenta
    await page.getByTestId('home-login').click();
    await expect(page.getByTestId('home-page')).toHaveCount(0);
  });

  test('con el modo online activo y CON sesión la portada ofrece «Jugar online» y abre el modo online', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('ba_online_session', JSON.stringify({ access_token: 'a', refresh_token: 'b', usuario: 'u' })));
    await page.goto('/?test_mode=true&inicio=on&online=on');
    await expect(page.getByTestId('home-login')).toHaveCount(0);
    const boton = page.getByTestId('home-start-online');
    await expect(boton).toBeVisible();
    await expect(boton).toContainText('Jugar online');
    await expect(page.getByTestId('home-start-cpu')).toBeVisible();
    await boton.click();
    await expect(page.getByTestId('home-page')).toHaveCount(0);
    await expect(page.getByText('Modo online').first()).toBeVisible();
  });

  test('el video base no se reproduce solo, sin narración del navegador; al terminar invita: «Ven y prueba, te reto a una batalla naval»', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on&online=on');
    const video = page.getByTestId('home-demo-video');
    await video.scrollIntoViewIfNeeded();
    await expect(page.getByTestId('home-demo-narration')).toHaveCount(0);
    await expect(video).not.toHaveAttribute('muted', /.*/);
    await expect(video).not.toHaveAttribute('autoplay', /.*/);
    expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
    await expect(page.getByTestId('home-demo-voz-audio')).toHaveCount(0); // sin pista de audio aparte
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

  test('un solo video con la voz mezclada: sin selector, sin audio aparte y las fuentes responden con rango', async ({ page, request }) => {
    await page.goto('/?test_mode=true&inicio=on&online=on');
    await expect(page.getByTestId('home-demo-voz')).toHaveCount(0);
    await expect(page.getByTestId('home-demo-voz-audio')).toHaveCount(0);
    for (const ruta of ['/demo/partida.mp4', '/demo/partida.webm', '/demo/partida.es.vtt', '/demo/poster.jpg']) {
      const r = await request.get(ruta, { headers: { range: 'bytes=0-1023' } });
      expect([200, 206], ruta).toContain(r.status());
    }
  });

  test('el webm carga en un Chromium real y dura lo esperado (el audio se mide con scripts/qc_videos.mjs)', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on&online=on');
    const r = await page.evaluate(async () => {
      const v = document.createElement('video');
      v.src = './demo/partida.webm';
      v.muted = false;
      await new Promise((ok, ko) => {
        v.onloadedmetadata = () => ok(null);
        v.onerror = () => ko(new Error('error de carga'));
      });
      return { duracion: v.duration };
    });
    expect(r.duracion).toBeGreaterThan(45);
    expect(r.duracion).toBeLessThan(60);
  });
});
