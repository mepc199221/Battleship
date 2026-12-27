import { expect, test } from '@playwright/test';

test.describe('Portada: «Reta a tus amigos» (clip vertical para WhatsApp)', () => {
  test('el bloque existe, el clip no se reproduce solo y las fuentes responden (con rango)', async ({ page, request }) => {
    await page.goto('/?test_mode=true&inicio=on');
    await expect(page.getByTestId('home-reto')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Reta a tus amigos' })).toBeVisible();
    const video = page.getByTestId('home-reto-video');
    await expect(video).toHaveAttribute('controls', '');
    await expect(video).toHaveAttribute('playsinline', '');
    await expect(video).toHaveAttribute('poster', /reto_vertical\.jpg/);
    await expect(video).not.toHaveAttribute('autoplay', /.*/);
    expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
    for (const ruta of ['/demo/reto_vertical.mp4', '/demo/reto_vertical.webm', '/demo/reto_vertical.jpg']) {
      const r = await request.get(ruta, { headers: { Range: 'bytes=0-99' } });
      expect([200, 206], ruta).toContain(r.status());
      expect((await r.body()).length).toBeGreaterThan(50);
    }
    const mp4 = await request.head('/demo/reto_vertical.mp4');
    expect(Number(mp4.headers()['content-length'])).toBeLessThanOrEqual(4 * 1024 * 1024);
    await expect(page.getByTestId('home-reto-download')).toHaveAttribute('download', 'reto_batalla_naval.mp4');
    await expect(page.getByTestId('home-reto-whatsapp')).toHaveAttribute('href', /^https:\/\/wa\.me\/\?text=.*batalla%20naval/);
  });

  test('«Compartir clip» usa Web Share con un File MP4 y el mensaje del reto cuando canShare lo permite', async ({ page }) => {
    await page.addInitScript(() => {
      (navigator as unknown as { canShare: (d: { files?: File[] }) => boolean }).canShare = (d) => Array.isArray(d.files) && d.files.length > 0;
      (navigator as unknown as { share: (d: { files: File[]; text: string; title: string }) => Promise<void> }).share = async (d) => {
        (window as unknown as { __compartido: unknown }).__compartido = { archivos: d.files.map((f) => ({ nombre: f.name, tipo: f.type, bytes: f.size })), texto: d.text, titulo: d.title };
      };
    });
    await page.goto('/?test_mode=true&inicio=on');
    await page.getByTestId('home-reto-clip').click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __compartido?: unknown }).__compartido)).toBeTruthy();
    const c = (await page.evaluate(() => (window as unknown as { __compartido: { archivos: { nombre: string; tipo: string; bytes: number }[]; texto: string } }).__compartido)) as { archivos: { nombre: string; tipo: string; bytes: number }[]; texto: string };
    expect(c.archivos).toHaveLength(1);
    expect(c.archivos[0].nombre).toBe('reto_batalla_naval.mp4');
    expect(c.archivos[0].tipo).toBe('video/mp4');
    expect(c.archivos[0].bytes).toBeGreaterThan(1_000_000);
    expect(c.texto).toContain('Te reto a una batalla naval');
  });

  test('sin soporte de compartir archivos, «Compartir clip» descarga el MP4 y explica cómo adjuntarlo', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    const descarga = page.waitForEvent('download');
    await page.getByTestId('home-reto-clip').click();
    expect((await descarga).suggestedFilename()).toBe('reto_batalla_naval.mp4');
    await expect(page.getByTestId('home-reto-clip-status')).toContainText('adjúntalo en WhatsApp');
  });

  test('sin desborde horizontal a 390 px', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?test_mode=true&inicio=on');
    await page.getByTestId('home-reto').scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
    const caja = await page.getByTestId('home-reto').boundingBox();
    expect(caja!.x + caja!.width).toBeLessThanOrEqual(391);
  });

  test('el clip decodifica audio y cuadros en un Chromium real (usa la fuente que el navegador soporte)', async ({ page }) => {
    await page.goto('/?test_mode=true&inicio=on');
    const r = await page.getByTestId('home-reto-video').evaluate(async (v: HTMLVideoElement) => {
      v.muted = false;
      await v.play();
      await new Promise((ok) => setTimeout(ok, 2500));
      const m = v as HTMLVideoElement & { webkitAudioDecodedByteCount: number; webkitVideoDecodedByteCount: number };
      return { fuente: v.currentSrc.split('.').pop(), t: v.currentTime, audio: m.webkitAudioDecodedByteCount, video: m.webkitVideoDecodedByteCount, ancho: v.videoWidth, alto: v.videoHeight, dur: v.duration };
    });
    expect(r.ancho).toBe(1080);
    expect(r.alto).toBe(1920);
    expect(r.dur).toBeGreaterThan(15);
    expect(r.dur).toBeLessThan(20.5);
    expect(r.t).toBeGreaterThan(1);
    expect(r.audio).toBeGreaterThan(0);
    expect(r.video).toBeGreaterThan(0);
  });
});
