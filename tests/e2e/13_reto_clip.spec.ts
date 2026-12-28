import { expect, test, type Page } from '@playwright/test';

const HOME = '/?test_mode=true&inicio=on';
const activa = (page: Page, n: number) => expect(page.getByTestId(`clips-slide-${n}`)).toHaveAttribute('data-activa', 'true');
const pausado = (page: Page, n: number) => page.getByTestId(`clips-video-${n}`).evaluate((v: HTMLVideoElement) => v.paused);

/** Simula Web Share de archivos y guarda lo compartido en window.__compartido. */
const con_web_share = (page: Page) =>
  page.addInitScript(() => {
    (navigator as unknown as { canShare: (d: { files?: File[] }) => boolean }).canShare = (d) => Array.isArray(d.files) && d.files.length > 0;
    (navigator as unknown as { share: (d: { files: File[]; text: string; title: string }) => Promise<void> }).share = async (d) => {
      (window as unknown as { __compartido: unknown }).__compartido = { archivos: d.files.map((f) => ({ nombre: f.name, tipo: f.type, bytes: f.size })), texto: d.text, titulo: d.title };
    };
  });

test.describe('Portada: carrusel de clips para compartir (reto + modo historia)', () => {
  test('estructura accesible, sin autoplay, solo la diapositiva visible carga, y las fuentes responden', async ({ page, request }) => {
    const errores: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
    page.on('pageerror', (e) => errores.push(e.message));
    await page.goto(HOME);
    const c = page.getByTestId('clips-carrusel');
    await expect(c).toBeVisible();
    await expect(c).toHaveAttribute('aria-roledescription', 'carrusel');
    await expect(page.getByRole('heading', { name: 'Reta a tus amigos', level: 2 })).toBeVisible();
    await expect(page.getByTestId('clips-slide-1')).toHaveAttribute('aria-label', '1 de 2');
    await expect(page.getByTestId('clips-slide-2')).toHaveAttribute('aria-label', '2 de 2');
    await expect(page.getByTestId('clips-slide-1')).toHaveAttribute('aria-roledescription', 'diapositiva');
    await expect(page.getByTestId('clips-prev')).toHaveAttribute('aria-label', 'Clip anterior');
    await expect(page.getByTestId('clips-next')).toHaveAttribute('aria-label', 'Clip siguiente');
    await expect(page.getByTestId('clips-dot-1')).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('clips-video-1')).toHaveAttribute('poster', /reto_vertical\.jpg/);
    await expect(page.getByTestId('clips-video-2')).toHaveAttribute('poster', /historia_vertical\.jpg/);
    await expect(page.getByTestId('clips-video-1')).toHaveAttribute('preload', 'metadata');
    await expect(page.getByTestId('clips-video-2')).toHaveAttribute('preload', 'none');
    for (const n of [1, 2]) {
      await expect(page.getByTestId(`clips-video-${n}`)).not.toHaveAttribute('autoplay', /.*/);
      expect(await pausado(page, n)).toBe(true);
    }
    for (const ruta of ['reto_vertical.mp4', 'reto_vertical.webm', 'reto_vertical.jpg', 'historia_vertical.mp4', 'historia_vertical.webm', 'historia_vertical.jpg']) {
      const r = await request.get(`/demo/${ruta}`, { headers: { Range: 'bytes=0-99' } });
      expect([200, 206], ruta).toContain(r.status());
      expect((await r.body()).length).toBeGreaterThan(50);
    }
    for (const [f, mb] of [['reto_vertical.mp4', 4], ['historia_vertical.mp4', 8], ['historia_vertical.webm', 8]] as const) {
      const h = await request.head(`/demo/${f}`);
      expect(Number(h.headers()['content-length']), f).toBeLessThanOrEqual(mb * 1024 * 1024);
    }
    await expect(page.getByTestId('clips-download-1')).toHaveAttribute('download', 'reto_batalla_naval.mp4');
    await expect(page.getByTestId('clips-download-2')).toHaveAttribute('download', 'reto_modo_historia.mp4');
    expect(errores).toEqual([]);
  });

  test('siguiente, anterior, puntos y teclado ← →', async ({ page }) => {
    await page.goto(HOME);
    await expect(page.getByTestId('clips-prev')).toBeDisabled();
    await page.getByTestId('clips-next').click();
    await activa(page, 2);
    await expect(page.getByTestId('clips-dot-2')).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('clips-video-2')).toHaveAttribute('preload', 'metadata');
    await expect(page.getByTestId('clips-video-1')).toHaveAttribute('preload', 'none');
    await expect(page.getByTestId('clips-next')).toBeDisabled();
    await page.getByTestId('clips-prev').click();
    await activa(page, 1);
    await page.getByTestId('clips-dot-2').click();
    await activa(page, 2);
    await page.getByTestId('clips-dot-1').click();
    await activa(page, 1);
    await page.getByTestId('clips-pista').focus();
    await page.keyboard.press('ArrowRight');
    await activa(page, 2);
    await page.keyboard.press('ArrowLeft');
    await activa(page, 1);
  });

  test('deslizar con el puntero cambia de diapositiva (y el desplazamiento nativo también)', async ({ page }) => {
    await page.goto(HOME);
    await page.getByTestId('clips-pista').scrollIntoViewIfNeeded();
    const caja = (await page.getByTestId('clips-pista').boundingBox())!;
    const y = caja.y + 60;
    await page.mouse.move(caja.x + caja.width - 40, y);
    await page.mouse.down();
    await page.mouse.move(caja.x + 40, y, { steps: 6 });
    await page.mouse.up();
    await activa(page, 2);
    await page.mouse.move(caja.x + 40, y);
    await page.mouse.down();
    await page.mouse.move(caja.x + caja.width - 40, y, { steps: 6 });
    await page.mouse.up();
    await activa(page, 1);
    // desplazamiento nativo (scroll-snap): sin JS de gestos
    await page.getByTestId('clips-pista').evaluate((p: HTMLElement) => p.scrollTo({ left: p.clientWidth, behavior: 'instant' }));
    await activa(page, 2);
  });

  test('solo la diapositiva visible reproduce: al cambiar, la otra se pausa', async ({ page }) => {
    await page.goto(HOME);
    await page.getByTestId('clips-play-1').click();
    await expect.poll(() => pausado(page, 1)).toBe(false);
    await expect(page.getByTestId('clips-play-1')).toHaveAttribute('aria-label', /^Pausar clip/);
    await page.getByTestId('clips-next').click();
    await activa(page, 2);
    await expect.poll(() => pausado(page, 1)).toBe(true);
    expect(await pausado(page, 2)).toBe(true); // nunca arranca solo
    await page.getByTestId('clips-play-2').click();
    await expect.poll(() => pausado(page, 2)).toBe(false);
    await page.getByTestId('clips-play-2').click();
    await expect.poll(() => pausado(page, 2)).toBe(true);
    await page.getByTestId('clips-play-2').click();
    await page.getByTestId('clips-prev').click();
    await expect.poll(() => pausado(page, 2)).toBe(true);
  });

  test('«Compartir» usa Web Share con el MP4 y el texto de reto propio de cada clip', async ({ page }) => {
    await con_web_share(page);
    await page.goto(HOME);
    const leer = () => page.evaluate(() => (window as unknown as { __compartido?: { archivos: { nombre: string; tipo: string; bytes: number }[]; texto: string } }).__compartido);
    await page.getByTestId('clips-share-1').click();
    await expect.poll(leer).toBeTruthy();
    let c = (await leer())!;
    expect(c.archivos[0].nombre).toBe('reto_batalla_naval.mp4');
    expect(c.archivos[0].tipo).toBe('video/mp4');
    expect(c.archivos[0].bytes).toBeGreaterThan(1_000_000);
    expect(c.texto).toContain('Te reto a una batalla naval');
    await page.evaluate(() => delete (window as unknown as { __compartido?: unknown }).__compartido);
    await page.getByTestId('clips-next').click();
    await page.getByTestId('clips-share-2').click();
    await expect.poll(leer).toBeTruthy();
    c = (await leer())!;
    expect(c.archivos[0].nombre).toBe('reto_modo_historia.mp4');
    expect(c.archivos[0].bytes).toBeGreaterThan(1_000_000);
    expect(c.texto).toContain('conquistar los mares');
    expect(c.texto).toContain('Entra aquí: http');
  });

  test('sin Web Share de archivos: abre WhatsApp (wa.me) con el reto y la URL; si se bloquea, descarga el MP4', async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { open: (u: string) => unknown }).open = (u) => {
        (window as unknown as { __abierto: string }).__abierto = u;
        return {};
      };
    });
    await page.goto(HOME);
    await page.getByTestId('clips-next').click();
    await page.getByTestId('clips-share-2').click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __abierto?: string }).__abierto)).toBeTruthy();
    const url = (await page.evaluate(() => (window as unknown as { __abierto: string }).__abierto)) as string;
    expect(url).toMatch(/^https:\/\/wa\.me\/\?text=/);
    const texto = decodeURIComponent(url.split('text=')[1]);
    expect(texto).toContain('conquistar los mares');
    expect(texto).toContain('http');
    await expect(page.getByTestId('clips-status-2')).toContainText('WhatsApp');
  });

  test('sin Web Share y con ventanas bloqueadas, «Compartir» descarga el MP4', async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { open: () => null }).open = () => null;
    });
    await page.goto(HOME);
    const descarga = page.waitForEvent('download');
    await page.getByTestId('clips-share-1').click();
    expect((await descarga).suggestedFilename()).toBe('reto_batalla_naval.mp4');
    await expect(page.getByTestId('clips-status-1')).toContainText('adjúntalo en WhatsApp');
  });

  test('390 px sin desborde y, en escritorio, el clip mide como máximo ~300 px y va centrado', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(HOME);
    await page.getByTestId('clips-carrusel').scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
    const caja = (await page.getByTestId('clips-carrusel').boundingBox())!;
    expect(caja.x + caja.width).toBeLessThanOrEqual(391);
    await page.getByTestId('clips-next').click();
    await activa(page, 2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
    await page.setViewportSize({ width: 1440, height: 900 });
    const v = (await page.getByTestId('clips-pista').boundingBox())!;
    expect(v.width).toBeLessThanOrEqual(301);
    const s = (await page.getByTestId('clips-carrusel').boundingBox())!;
    expect(Math.abs(v.x + v.width / 2 - (s.x + s.width / 2))).toBeLessThan(2);
  });

  test('los dos clips decodifican audio y cuadros en un Chromium real', async ({ page }) => {
    await page.goto(HOME);
    for (const [n, dur] of [[1, [15, 20.5]], [2, [20, 28.5]]] as const) {
      if (n === 2) await page.getByTestId('clips-next').click();
      const r = await page.getByTestId(`clips-video-${n}`).evaluate(async (v: HTMLVideoElement) => {
        v.muted = false;
        await v.play();
        await new Promise((ok) => setTimeout(ok, 2500));
        const m = v as HTMLVideoElement & { webkitAudioDecodedByteCount: number; webkitVideoDecodedByteCount: number };
        const o = { t: v.currentTime, audio: m.webkitAudioDecodedByteCount, video: m.webkitVideoDecodedByteCount, ancho: v.videoWidth, alto: v.videoHeight, dur: v.duration };
        v.pause();
        return o;
      });
      expect(r.ancho).toBe(1080);
      expect(r.alto).toBe(1920);
      expect(r.dur).toBeGreaterThan(dur[0]);
      expect(r.dur).toBeLessThan(dur[1]);
      expect(r.t).toBeGreaterThan(1);
      expect(r.audio).toBeGreaterThan(0);
      expect(r.video).toBeGreaterThan(0);
    }
  });
});
