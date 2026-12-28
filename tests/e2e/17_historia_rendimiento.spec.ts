import { expect, test, type CDPSession, type Page } from '@playwright/test';

/**
 * Medición de rendimiento de la escena 3D del modo historia (tarea 6.3). Chromium con WebGL por SOFTWARE
 * (SwiftShader): es bastante más lento que una GPU real, así que los FPS medidos son un límite inferior.
 * Los umbrales son holgados a propósito para no ser frágiles con la carga de la máquina de CI.
 */
const pais_nivel_3 = 'United States of America';

test.use({
  launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  // Sin `reducedMotion: 'reduce'` (el de la configuración global): se mide la calidad alta real.
  reducedMotion: 'no-preference',
});

interface medicion {
  fps_medio: number;
  fps_p5: number;
  cuadros: number;
  heap_mb: number | null;
  max_objetos: number;
  max_materiales: number;
  max_geometrias_gpu: number;
  calidad_final: string;
  inicio: Record<string, number> | null;
}

/** Memoria de JS usada (MB) tras forzar el recolector de basura. */
async function heap_mb(cdp: CDPSession): Promise<number> {
  await cdp.send('HeapProfiler.collectGarbage');
  const { metrics } = await cdp.send('Performance.getMetrics');
  return (metrics.find((x) => x.name === 'JSHeapUsedSize')?.value ?? 0) / 1048576;
}

async function medir_ruta(page: Page, extra: string, cpu = 1): Promise<{ m: medicion; fugas: Record<string, number> | null; heap_antes: number; heap_despues: number; gl: string }> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  await page.goto(`/?test_mode=true&inicio=on&historia_rapida=1&historia_desbloquear=todos${extra}`);
  await page.getByTestId('home-start-historia').click();
  await page.getByTestId('historia-select-pais').selectOption(pais_nivel_3);
  await page.getByTestId('historia-zarpar').click();
  await expect(page.getByTestId('historia-escena')).toHaveAttribute('data-render', '3d');
  await page.waitForFunction(() => window.__historia__ !== undefined);
  const heap_antes = await heap_mb(cdp);
  const gl = await page.evaluate(() => {
    const c = document.createElement('canvas').getContext('webgl2');
    const ext = c?.getExtension('WEBGL_debug_renderer_info');
    return ext && c ? String(c.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'desconocido';
  });
  const m = await page.evaluate(
    () =>
      new Promise<medicion>((resolve) => {
        const h = window.__historia__!;
        h.autojugar(true);
        const deltas: number[] = [];
        let max_objetos = 0;
        let max_materiales = 0;
        let max_geo = 0;
        let inicio: Record<string, number> | null = null;
        let previo = performance.now();
        const t0 = previo;
        const tic = (ahora: number) => {
          if (ahora - t0 > 1500) deltas.push(ahora - previo); // se descarta el calentamiento (shaders)
          previo = ahora;
          const e = h.estadisticas();
          if (e) {
            inicio ??= { ...e };
            max_objetos = Math.max(max_objetos, e.objetos);
            max_materiales = Math.max(max_materiales, e.materiales_escena);
            max_geo = Math.max(max_geo, e.geometrias_gpu);
          }
          if (document.querySelector('[data-testid="historia-fin"]')) {
            const orden = [...deltas].sort((a, b) => a - b);
            const suma = deltas.reduce((a, b) => a + b, 0);
            const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
            resolve({
              fps_medio: (deltas.length * 1000) / suma,
              fps_p5: 1000 / orden[Math.floor(orden.length * 0.95)],
              cuadros: deltas.length,
              heap_mb: mem ? mem.usedJSHeapSize / 1048576 : null,
              max_objetos,
              max_materiales,
              max_geometrias_gpu: max_geo,
              calidad_final: document.querySelector('[data-testid="historia-escena"]')?.getAttribute('data-calidad') ?? '',
              inicio,
            });
            return;
          }
          requestAnimationFrame(tic);
        };
        requestAnimationFrame(tic);
      }),
  );
  await page.getByTestId('historia-volver').click();
  await expect(page.getByTestId('screen-historia')).toBeVisible();
  const fugas = await page.evaluate(() => (window as unknown as { __historia_fugas__?: Record<string, number> }).__historia_fugas__ ?? null);
  const heap_despues = await heap_mb(cdp);
  return { m, fugas, heap_antes, heap_despues, gl };
}

test.describe('rendimiento de la escena 3D (WebGL por software)', () => {
  test.setTimeout(120_000);

  for (const calidad of ['alta', 'reducida'] as const) {
    test(`ruta del nivel 3, calidad ${calidad}: FPS y recursos`, async ({ page }) => {
      const { m, fugas, heap_antes, heap_despues, gl } = await medir_ruta(page, `&historia_calidad=${calidad}`, Number(process.env.CPU_X ?? 1));
      const informe = { calidad, gl, ...m, heap_antes_mb: heap_antes, heap_despues_mb: heap_despues, fugas };
      test.info().annotations.push({ type: 'medicion', description: JSON.stringify(informe) });
      console.log(`MEDICION ${JSON.stringify(informe)}`);
      // Umbrales holgados: con SwiftShader y la máquina cargada solo se exige que la escena siga viva.
      expect(m.cuadros).toBeGreaterThan(30);
      expect(m.fps_medio).toBeGreaterThan(5);
      // Sin fugas: todo lo creado se libera al salir.
      expect(fugas).not.toBeNull();
      expect(fugas!.geometrias_sin_liberar).toBe(0);
      expect(fugas!.materiales_sin_liberar).toBe(0);
      expect(fugas!.objetos_escena).toBe(0);
      expect(fugas!.geometrias_gpu).toBe(0);
      // Los objetos de la escena no crecen sin límite durante la ruta.
      expect(m.max_objetos).toBeLessThan(400);
      // Memoria de JS: tras salir y recolectar no debe quedar mucho más que al empezar (margen amplio).
      expect(heap_despues).toBeLessThan(heap_antes + 30);
    });
  }

  test('con un equipo lento (cuadros de ~60 ms) la calidad baja sola a reducida y la ruta sigue jugable', async ({ page }) => {
    // Determinista: cada cuadro de animación gasta 60 ms de CPU (~15 FPS), como un móvil flojo.
    await page.addInitScript(() => {
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) =>
        raf((t) => {
          const fin = performance.now() + 60;
          while (performance.now() < fin) {
            /* espera activa */
          }
          cb(t);
        });
    });
    const { m, gl } = await medir_ruta(page, '', Number(process.env.CPU_LENTA ?? 1));
    const informe = { escenario: 'equipo lento simulado, ajuste automatico', gl, ...m };
    test.info().annotations.push({ type: 'medicion', description: JSON.stringify(informe) });
    console.log(`MEDICION ${JSON.stringify(informe)}`);
    expect(m.calidad_final).toBe('reducida');
  });

  test('con prefers-reduced-motion la escena empieza en calidad reducida', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/?test_mode=true&inicio=on&historia_desbloquear=todos');
    await page.getByTestId('home-start-historia').click();
    await page.getByTestId('historia-select-pais').selectOption(pais_nivel_3);
    await page.getByTestId('historia-zarpar').click();
    await expect(page.getByTestId('historia-escena')).toHaveAttribute('data-calidad', 'reducida');
    const e = await page.evaluate(() => window.__historia__!.estadisticas());
    expect(e?.pixel_ratio).toBeLessThan(1);
  });
});
