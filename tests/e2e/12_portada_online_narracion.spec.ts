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

  test('el video base no se reproduce solo, sin narración del navegador; al terminar invita: «Ven y prueba, te reto a una batalla naval»', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on&online=on');
    const video = page.getByTestId('home-demo-video');
    await video.scrollIntoViewIfNeeded();
    await expect(page.getByTestId('home-demo-narration')).toHaveCount(0);
    await expect(video).not.toHaveAttribute('muted', /.*/);
    await expect(video).not.toHaveAttribute('autoplay', /.*/);
    expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
    expect(await page.getByTestId('home-demo-voz-audio').evaluate((a: HTMLAudioElement) => a.paused)).toBe(true);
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

  test('selector «Voz del narrador»: 15 voces agrupadas por país, la predeterminada es México · Jorge y la elección se guarda', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    const sel = page.getByTestId('home-demo-voz');
    await expect(page.getByLabel('Voz del narrador')).toBeVisible();
    await expect(sel.locator('option')).toHaveCount(15);
    await expect(sel.locator('optgroup')).toHaveCount(8);
    await expect(sel).toHaveValue('es-MX-JorgeNeural');
    const audio = page.getByTestId('home-demo-voz-audio');
    await expect(audio).toHaveAttribute('src', /voces\/es-MX-JorgeNeural\.mp3$/);
    await sel.selectOption('es-AR-ElenaNeural');
    await expect(audio).toHaveAttribute('src', /voces\/es-AR-ElenaNeural\.mp3$/);
    await sel.selectOption('es-ES-HelenaSAPI');
    await expect(audio).toHaveAttribute('src', /voces\/es-ES-HelenaSAPI\.mp3$/);
    expect(await page.evaluate(() => localStorage.getItem('battleship.voz_demo'))).toBe('es-ES-HelenaSAPI');
    await page.reload();
    await expect(page.getByTestId('home-demo-voz')).toHaveValue('es-ES-HelenaSAPI');
  });

  test('todas las fuentes responden (con rango) y voces.json coincide con el selector', async ({ page, request }) => {
    await page.goto('/?test_mode=true&inicio=on');
    const ids = await page.getByTestId('home-demo-voz').locator('option').evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value));
    const rutas = ['/demo/partida_base.mp4', '/demo/partida_base.webm', '/demo/partida.es.vtt', '/demo/poster.jpg', ...ids.map((i) => `/demo/voces/${i}.mp3`)];
    for (const ruta of rutas) {
      const r = await request.get(ruta, { headers: { Range: 'bytes=0-99' } });
      expect([200, 206], ruta).toContain(r.status());
      expect((await r.body()).length, ruta).toBeGreaterThan(50);
      const completo = await request.head(ruta);
      expect(Number(completo.headers()['content-length'] ?? 1), ruta).toBeGreaterThan(1000);
    }
    const meta = await (await request.get('/demo/voces/voces.json')).json();
    expect(meta.voces.map((v: { id: string }) => v.id).sort()).toEqual([...ids].sort());
    expect(meta.voces.filter((v: { predeterminada: boolean }) => v.predeterminada).map((v: { id: string }) => v.id)).toEqual(['es-MX-JorgeNeural']);
  });

  test('al reproducir, la voz sigue al video (play, seek, pausa) y un fallo de la voz solo muestra un aviso', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    const video = page.getByTestId('home-demo-video');
    await video.scrollIntoViewIfNeeded();
    await video.evaluate((v: HTMLVideoElement) => {
      v.muted = true;
      return v.play();
    });
    const audio = page.getByTestId('home-demo-voz-audio');
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 15000 }).toBeGreaterThan(0.8);
    await expect.poll(() => audio.evaluate((a: HTMLAudioElement) => !a.paused), { timeout: 10000 }).toBe(true);
    const deriva = () => page.evaluate(() => {
      const v = document.querySelector('[data-testid="home-demo-video"]') as HTMLVideoElement;
      const a = document.querySelector('[data-testid="home-demo-voz-audio"]') as HTMLAudioElement;
      return Math.abs(a.currentTime - v.currentTime);
    });
    expect(await deriva()).toBeLessThan(0.6);
    // salto en el tiempo
    await video.evaluate((v: HTMLVideoElement) => {
      v.currentTime = 20;
    });
    await expect.poll(deriva, { timeout: 10000 }).toBeLessThan(0.6);
    expect(await audio.evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThan(19.5);
    // pausa
    await video.evaluate((v: HTMLVideoElement) => v.pause());
    await expect.poll(() => audio.evaluate((a: HTMLAudioElement) => a.paused)).toBe(true);
    // fallo de la voz: aviso discreto y el video sigue
    await page.route('**/demo/voces/es-CL-LorenzoNeural.mp3', (r) => r.abort());
    await page.getByTestId('home-demo-voz').selectOption('es-CL-LorenzoNeural');
    await expect(page.getByTestId('home-demo-voz-aviso')).toBeVisible();
    expect(await video.evaluate((v: HTMLVideoElement) => v.error)).toBeNull();
  });
});
