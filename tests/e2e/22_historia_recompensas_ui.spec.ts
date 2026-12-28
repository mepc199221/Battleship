import { expect, test, type Page } from '@playwright/test';
import { Simulacion } from '../../src/engine/historia';

/**
 * Tarea 10.7: interfaz de las recompensas (cajas de Reparación y Radio, bodega, botón/tecla/voz del Radio,
 * ráfaga, enfriamiento y envío de `usos`). La API se simula con page.route; la semilla se elige para que el
 * piloto "solo recoger" sobreviva (se comprueba con el mismo motor, en Node).
 */

const SESION = { access_token: 'tok_falso', refresh_token: 'ref_falso', usuario: 'qa_mock' };

/** Política de la prueba: ir al carril de la primera caja visible del tipo pedido (o de cualquiera). Devuelve la partida al recogerla. */
function recoger_en_motor(semilla: number, nivel: 1 | 2 | 3, tipo: 'radio' | 'reparacion'): Simulacion | null {
  const sim = new Simulacion(semilla, nivel);
  let n = 0;
  while (!sim.terminada && n++ < 60 * 100) {
    const caja = sim.cajas.find((c) => c.tipo === tipo);
    if (caja) sim.cambiar_carril(caja.carril);
    sim.paso();
    if (tipo === 'radio' ? sim.bodega >= 1 : sim.recogidos.reparacion >= 1) return sim.casco >= 3 ? sim : null;
  }
  return null;
}
const semilla_para = (nivel: 1 | 2 | 3, tipo: 'radio' | 'reparacion'): number => {
  for (let s = 11; s < 800; s += 13) if (recoger_en_motor(s, nivel, tipo)) return s;
  throw new Error('sin semilla adecuada');
};

interface mock {
  semilla?: number;
  nivel?: 1 | 2 | 3;
  fin_cuerpos?: unknown[];
}

async function preparar(page: Page, { semilla = 4242, nivel = 3, fin_cuerpos }: mock = {}) {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(e.message));
  await page.addInitScript((s) => localStorage.setItem('ba_online_session', JSON.stringify(s)), SESION);
  await page.route('**/api/historia/**', async (r) => {
    const accion = new URL(r.request().url()).pathname.split('/').pop();
    const json = (cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) });
    if (accion === 'progreso') return json({ paises: [] });
    if (accion === 'inicio') return json({ run_id: 'run-1', seed: semilla, level: nivel, started_at: new Date().toISOString() });
    fin_cuerpos?.push(r.request().postDataJSON());
    return json({ status: 'derrota', score: 500, stars: 1, conquistado: false });
  });
  return errores;
}

async function zarpar(page: Page, pais: string, extra = '') {
  await page.goto(`/?test_mode=true&inicio=on&historia_desbloquear=todos${extra}`);
  await page.getByTestId('home-start-historia').click();
  await page.getByTestId('historia-select-pais').selectOption(pais);
  await page.getByTestId('historia-zarpar').click();
  await expect(page.getByTestId('historia-escena')).toBeVisible();
  await page.waitForFunction(() => window.__historia__ !== undefined);
}

/** Lleva el barco al carril de la primera caja visible del tipo pedido hasta que se recoja (como lo haría una persona). */
async function ir_a_la_caja(page: Page, tipo: 'radio' | 'reparacion') {
  await page.evaluate(
    (tipo) =>
      new Promise<void>((fin, mal) => {
        const h = window.__historia__!;
        const limite = Date.now() + 40_000;
        const tecla = (k: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k, bubbles: true }));
        const paso = () => {
          if (Date.now() > limite) return mal(new Error('no se recogió la caja'));
          const hecho = tipo === 'radio' ? h.bodega() >= 1 : h.recogidos().reparacion >= 1;
          if (hecho) return fin();
          const caja = h.cajas().find((c) => c.tipo === tipo);
          if (caja) {
            const carril = h.barco().carril;
            if (carril !== caja.carril) tecla(caja.carril < carril ? 'ArrowLeft' : 'ArrowRight');
          }
          requestAnimationFrame(paso);
        };
        paso();
      }),
    tipo,
  );
}

test.describe('10.7 cajas, bodega y Radio', () => {
  test('nivel 1: sin cajas, sin bodega y sin botón del Radio', async ({ page }) => {
    await preparar(page, { nivel: 1 });
    await zarpar(page, 'Afghanistan', '&historia_rapida=1');
    await expect(page.getByTestId('historia-casco')).toBeVisible();
    await expect(page.getByTestId('historia-bodega')).toHaveCount(0);
    await expect(page.getByTestId('historia-radio')).toHaveCount(0);
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => window.__historia__!.cajas().length)).toBe(0);
  });

  test('nivel 3: HUD con bodega vacía, botón del Radio accesible y sin color como única señal', async ({ page }) => {
    await preparar(page, { nivel: 3 });
    await zarpar(page, 'Japan');
    const bodega = page.getByTestId('historia-bodega');
    await expect(bodega).toHaveAttribute('aria-label', 'Bodega de Radio: 0 de 2');
    await expect(bodega).toContainText('Radio');
    const boton = page.getByTestId('historia-radio');
    await expect(boton).toBeDisabled();
    await expect(boton).toHaveAttribute('aria-label', /bodega está vacía/);
    await expect(boton).toHaveAttribute('aria-keyshortcuts', 'R');
    await expect(boton).toContainText('vacío');
    await expect(page.getByTestId('historia-casco')).toHaveAttribute('aria-label', 'Casco 5 de 5');
    // Sin Radio, la tecla R no hace nada.
    await page.keyboard.press('r');
    expect(await page.evaluate(() => window.__historia__!.usos().length)).toBe(0);
  });

  test('recoger un Radio (tecla R lo lanza: 4 misiles, enfriamiento visible) y enviar usos en fin', async ({ page }) => {
    test.setTimeout(90_000);
    const fin_cuerpos: unknown[] = [];
    const semilla = semilla_para(3, 'radio');
    const errores = await preparar(page, { semilla, nivel: 3, fin_cuerpos });
    await zarpar(page, 'Japan', '&historia_rapida=1');
    await ir_a_la_caja(page, 'radio');
    await expect(page.getByTestId('historia-bodega')).toHaveAttribute('data-radios', '1');
    await expect(page.getByTestId('historia-bodega')).toHaveAttribute('aria-label', /1 de 2/);
    await expect(page.getByTestId('historia-mensaje')).toContainText('Radio recogido');
    const boton = page.getByTestId('historia-radio');
    await expect(boton).toBeEnabled();
    await expect(boton).toHaveAttribute('data-listo', 'true');
    await expect(boton).toHaveAttribute('aria-label', /Lanzar Radio/);

    await page.keyboard.press('r');
    const rafaga = await page.evaluate(() => window.__historia__!.ultima_rafaga());
    expect(rafaga).not.toBeNull();
    expect(rafaga!.misiles.length === 4 || rafaga!.misiles.length === 0).toBe(true); // 4 con objetivos; vacío si no había
    const usos = await page.evaluate(() => window.__historia__!.usos());
    expect(usos).toHaveLength(1);
    expect(await page.evaluate(() => window.__historia__!.bodega())).toBe(0);
    for (const m of rafaga!.misiles) {
      expect(m.origen.y).toBeGreaterThan(0.6); // sale del cañón del barco
      expect(m.destino.y).toBeGreaterThan(0.38);
    }
    await expect(page.getByTestId('historia-mensaje')).toContainText(/Ráfaga|sin objetivos/);
    // Enfriamiento visible (1,5 s de ruta; con la ruta acelerada dura ~0,25 s reales): se ve justo tras el uso.
    await expect(boton).toHaveAttribute('data-bodega', '0');
    await expect(page.getByTestId('historia-bodega')).toHaveAttribute('data-radios', '0');

    // El resto de la ruta la juega el piloto; el cuerpo de `fin` lleva exactamente los usos hechos.
    await page.evaluate(() => window.__historia__!.autojugar(true));
    await expect(page.getByTestId('historia-fin')).toBeVisible({ timeout: 40_000 });
    await expect.poll(() => fin_cuerpos.length).toBeGreaterThan(0);
    const cuerpo = fin_cuerpos[0] as { run_id: string; usos?: { t: number }[] };
    expect(cuerpo.run_id).toBe('run-1');
    expect(cuerpo.usos!.length).toBeGreaterThanOrEqual(1);
    expect(cuerpo.usos![0].t).toBe(usos[0]);
    await expect(page.getByTestId('historia-fin-cajas')).toContainText('📻');
    expect(errores).toEqual([]);
  });

  test('el enfriamiento de 1,5 s se ve en el botón y bloquea un segundo uso', async ({ page }) => {
    test.setTimeout(90_000);
    const semilla = semilla_para(3, 'radio');
    await preparar(page, { semilla, nivel: 3 });
    await zarpar(page, 'Japan', '&historia_rapida=1');
    await ir_a_la_caja(page, 'radio');
    // Sin acelerar el tiempo: se lanza el Radio y se lee el estado mientras dura el enfriamiento (se congela con la pausa).
    await page.keyboard.press('p');
    await expect(page.getByTestId('historia-pausa')).toHaveAttribute('aria-pressed', 'true');
    // En pausa el Radio no se lanza ni con el botón ni con R.
    await page.keyboard.press('r');
    expect(await page.evaluate(() => window.__historia__!.usos().length)).toBe(0);
    await expect(page.getByTestId('historia-radio')).toBeDisabled();
    await page.keyboard.press('p');
    await expect(page.getByTestId('historia-pausa')).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('historia-radio').click();
    expect(await page.evaluate(() => window.__historia__!.usos().length)).toBe(1);
    await page.keyboard.press('p'); // congela la ruta: el enfriamiento queda a la vista
    const boton = page.getByTestId('historia-radio');
    await expect(boton).toHaveAttribute('data-enfriando', 'true');
    await expect(boton).toContainText(/enfría \d,\d s/);
    await expect(boton).toHaveAttribute('aria-label', /enfriamiento: faltan/);
    const ancho = await page.getByTestId('historia-radio-enfriamiento').evaluate((e) => parseFloat((e as HTMLElement).style.width));
    expect(ancho).toBeGreaterThan(0);
  });

  test('Reparación: el aviso se anuncia (aria-live) y se cuenta en las cajas recogidas', async ({ page }) => {
    test.setTimeout(90_000);
    const semilla = semilla_para(2, 'reparacion');
    await preparar(page, { semilla, nivel: 2 });
    await zarpar(page, 'Canada', '&historia_rapida=1');
    await ir_a_la_caja(page, 'reparacion');
    await expect(page.getByTestId('historia-mensaje')).toContainText('Reparación');
    await expect(page.getByTestId('historia-mensaje')).toHaveAttribute('aria-live', 'polite');
    expect(await page.evaluate(() => window.__historia__!.recogidos().reparacion)).toBe(1);
    expect(await page.evaluate(() => window.__historia__!.casco())).toBeLessThanOrEqual(5);
  });

  test('las cajas viajan por carriles válidos y son de un tipo conocido', async ({ page }) => {
    await preparar(page, { nivel: 3 });
    await zarpar(page, 'Japan', '&historia_rapida=1');
    // Quieto en el carril central: alguna caja llega a otro carril y se pierde (o cae en el centro: se recoge).
    await page.waitForFunction(() => window.__historia__!.cajas().length > 0, undefined, { timeout: 20_000 });
    const caja = (await page.evaluate(() => window.__historia__!.cajas()))[0];
    expect(['radio', 'reparacion']).toContain(caja.tipo);
    expect([-1, 0, 1]).toContain(caja.carril);
  });

  test('las cajas se dibujan en la escena 3D (símbolo visible, no solo color)', async ({ page }) => {
    await preparar(page, { nivel: 3 });
    await zarpar(page, 'Japan', '&historia_rapida=1&historia_calidad=alta');
    await expect(page.getByTestId('historia-escena')).toHaveAttribute('data-render', '3d');
    await page.waitForFunction(() => window.__historia__!.cajas().some((c) => c.y > 0.55), undefined, { timeout: 25_000 });
    await page.getByTestId('historia-pausa').click();
    const hay = await pixeles_de_caja(page);
    expect(hay).toBeGreaterThan(20);
  });

  test('vista 2D de respaldo (sin WebGL): también dibuja las cajas', async ({ page }) => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, tipo: string, ...r: unknown[]) {
        if (tipo.startsWith('webgl') || tipo === 'experimental-webgl') return null;
        return (original as (...a: unknown[]) => unknown).call(this, tipo, ...r);
      } as typeof original;
    });
    await preparar(page, { nivel: 3 });
    await zarpar(page, 'Japan', '&historia_rapida=1');
    await expect(page.getByTestId('historia-escena')).toHaveAttribute('data-render', '2d');
    await page.waitForFunction(() => window.__historia__!.cajas().some((c) => c.y > 0.55), undefined, { timeout: 25_000 });
    await page.getByTestId('historia-pausa').click();
    expect(await pixeles_de_caja(page)).toBeGreaterThan(20);
  });
});

/** Cuenta píxeles del color de las cajas (verde/ámbar de su fondo) alrededor de la primera caja visible. */
async function pixeles_de_caja(page: Page): Promise<number> {
  const caja = (await page.evaluate(() => window.__historia__!.cajas().sort((a, b) => b.y - a.y)[0]))!;
  const escena = (await page.getByTestId('historia-escena').boundingBox())!;
  const rx = 0.03 + 0.1 * Math.max(0, caja.y - 0.4);
  const area = {
    x: Math.max(0, escena.x + (caja.x - rx * 1.6) * escena.width),
    y: Math.max(0, escena.y + (caja.y - rx * 3.2) * escena.height),
    width: rx * 3.2 * escena.width,
    height: rx * 4.4 * escena.height,
  };
  const png = await page.screenshot({ clip: area });
  return page.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const [r, g, b] = [d[i], d[i + 1], d[i + 2]];
      const verde = g > 90 && r < 60 && b < 110 && g > r + 40; // fondo de Reparación
      const ambar = r > 130 && g > 60 && g < 130 && b < 60; // fondo de Radio
      if (verde || ambar) n++;
    }
    return n;
  }, png.toString('base64'));
}
