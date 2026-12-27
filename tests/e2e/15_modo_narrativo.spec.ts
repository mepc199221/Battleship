import { expect, test, type Page } from '@playwright/test';
import { start_battle_by_clicks, test_mode_url } from './helpers';

interface voz_mock {
  name: string;
  lang: string;
  voiceURI: string;
  /** error: dispara `error` al hablar; mudo: nunca dispara `start`. */
  falla?: 'error' | 'mudo';
}

const voces_mixtas: voz_mock[] = [
  { name: 'Alex', lang: 'en-US', voiceURI: 'v-en' },
  { name: 'Voz España', lang: 'es-ES', voiceURI: 'v-es' },
  { name: 'Paulina', lang: 'es-MX', voiceURI: 'v-mx' },
  { name: 'Microsoft Dalia Online (Natural)', lang: 'es-MX', voiceURI: 'v-dalia' },
  { name: 'Hortense', lang: 'fr-FR', voiceURI: 'v-fr' },
];

/** speechSynthesis simulado: registra lo que se habla, las cancelaciones y deja fallar voces concretas. */
async function mockear_voz(page: Page, voces: voz_mock[]): Promise<void> {
  await page.addInitScript((lista) => {
    const w = window as unknown as Record<string, unknown>;
    w.__BATTLESHIP_REAL_SPEECH__ = true;
    const tts = { hablado: [] as { text: string; uri: string }[], cancelaciones: 0 };
    w.__tts = tts;
    class Utterance {
      text: string;
      lang = '';
      rate = 1;
      pitch = 1;
      voice: { voiceURI: string } | null = null;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    w.SpeechSynthesisUtterance = Utterance;
    const synth = window.speechSynthesis;
    Object.defineProperty(synth, 'getVoices', { value: () => lista, configurable: true });
    Object.defineProperty(synth, 'cancel', { value: () => void (tts.cancelaciones += 1), configurable: true });
    Object.defineProperty(synth, 'speak', {
      configurable: true,
      value: (u: Utterance) => {
        const uri = u.voice?.voiceURI ?? '';
        tts.hablado.push({ text: u.text, uri });
        const mock = lista.find((v) => v.voiceURI === uri);
        if (mock?.falla === 'error') setTimeout(() => u.onerror?.({ error: 'synthesis-failed' }), 10);
        else if (mock?.falla !== 'mudo') {
          setTimeout(() => u.onstart?.(), 10);
          setTimeout(() => u.onend?.(), 300);
        }
      },
    });
  }, voces);
}

const hablado = (page: Page) => page.evaluate(() => (window as unknown as { __tts: { hablado: { text: string; uri: string }[] } }).__tts.hablado);
const cancelaciones = (page: Page) => page.evaluate(() => (window as unknown as { __tts: { cancelaciones: number } }).__tts.cancelaciones);
const narrado_test = (page: Page) => page.evaluate(() => (window as unknown as { __battleship_spoken__?: string[] }).__battleship_spoken__ ?? []);

async function dar_orden(page: Page, texto = 'orden sin sentido'): Promise<void> {
  await page.getByTestId('command-input').fill(texto);
  await page.getByTestId('command-submit').click();
}

test.describe('Modo narrativo', () => {
  test('el selector solo lista voces en español, Latinoamérica y naturales primero', async ({ page }) => {
    await mockear_voz(page, voces_mixtas);
    await page.goto(test_mode_url);
    const opciones = (await page.getByTestId('voice-hq-select').locator('option').allTextContents()).join('|');
    expect(opciones).toContain('Paulina');
    expect(opciones).toContain('Dalia');
    expect(opciones).toContain('España');
    expect(opciones).not.toContain('Alex');
    expect(opciones).not.toContain('Hortense');
    const orden = await page.getByTestId('voice-hq-select').locator('option').evaluateAll((els) => els.map((e) => (e as HTMLOptionElement).value));
    expect(orden).toEqual(['', 'v-dalia', 'v-mx', 'v-es']);
    await expect(page.getByTestId('tts-toggle')).toContainText('Modo narrativo: ON');
  });

  test('una voz que da error al probarla se descarta y se habla con otra', async ({ page }) => {
    await mockear_voz(page, [
      { name: 'Rota', lang: 'es-MX', voiceURI: 'v-rota', falla: 'error' },
      { name: 'Paulina', lang: 'es-US', voiceURI: 'v-ok' },
    ]);
    await page.goto(test_mode_url);
    await page.getByTestId('voice-hq-select').selectOption('v-rota');
    await page.getByTestId('voice-hq-preview').click();
    await expect(page.getByTestId('voice-hq-select').locator('option[value="v-rota"]')).toHaveCount(0);
    await expect(page.getByTestId('voice-hq-select')).toHaveValue('');
    expect((await hablado(page)).map((h) => h.uri)).toEqual(['v-rota', 'v-ok']);
    expect(await page.evaluate(() => localStorage.getItem('battleship.voz_hq'))).toBeNull();
  });

  test('una voz que nunca arranca (sin start en 1,5 s) también se descarta', async ({ page }) => {
    await mockear_voz(page, [
      { name: 'Muda', lang: 'es-MX', voiceURI: 'v-muda', falla: 'mudo' },
      { name: 'Paulina', lang: 'es-US', voiceURI: 'v-ok' },
    ]);
    await page.goto(test_mode_url);
    await page.getByTestId('voice-hq-select').selectOption('v-muda');
    await page.getByTestId('voice-hq-preview').click();
    await expect(page.getByTestId('voice-hq-select').locator('option[value="v-muda"]')).toHaveCount(0, { timeout: 5_000 });
    await expect.poll(async () => (await hablado(page)).map((h) => h.uri)).toEqual(['v-muda', 'v-ok']);
  });

  test('silenciar la narración corta el habla y no toca la música; silenciar la música no toca la narración', async ({ page }) => {
    await mockear_voz(page, voces_mixtas);
    await start_battle_by_clicks(page);
    const musica = page.getByTestId('music-player');
    await expect(musica).toHaveAttribute('data-muted', 'false');

    // Narración: se silencia, corta la frase en curso y no habla más.
    await dar_orden(page);
    await expect.poll(async () => (await hablado(page)).length).toBeGreaterThan(0);
    const antes = (await hablado(page)).length;
    const cortes = await cancelaciones(page);
    await page.getByTestId('narrative-mute').click();
    await expect(page.getByTestId('narrative-mute')).toHaveAttribute('aria-pressed', 'true');
    expect(await cancelaciones(page)).toBeGreaterThan(cortes);
    await dar_orden(page);
    await page.waitForTimeout(200);
    expect((await hablado(page)).length).toBe(antes);
    await expect(musica).toHaveAttribute('data-muted', 'false');
    await expect(page.getByTestId('music-mute')).toHaveAttribute('aria-pressed', 'false');

    // Reactivar la narración.
    await page.getByTestId('narrative-mute').click();
    await expect(page.getByTestId('narrative-mute')).toHaveAttribute('aria-pressed', 'false');
    await dar_orden(page);
    await expect.poll(async () => (await hablado(page)).length).toBeGreaterThan(antes);

    // Música: se silencia sin afectar a la narración.
    const cortes_2 = await cancelaciones(page);
    const total = (await hablado(page)).length;
    await page.getByTestId('music-mute').click();
    await expect(page.getByTestId('music-mute')).toHaveAttribute('aria-pressed', 'true');
    await expect(musica).toHaveAttribute('data-muted', 'true');
    await expect(page.getByTestId('narrative-mute')).toHaveAttribute('aria-pressed', 'false');
    expect(await cancelaciones(page)).toBe(cortes_2);
    await dar_orden(page);
    await expect.poll(async () => (await hablado(page)).length).toBeGreaterThan(total);
    await expect(page.getByTestId('sound-toggle')).toContainText('Sonido: ON');
  });

  test('los dos silencios y el modo narrativo se recuerdan al recargar', async ({ page }) => {
    await mockear_voz(page, voces_mixtas);
    await page.goto(test_mode_url);
    await page.getByTestId('narrative-mute').click();
    await page.getByTestId('music-mute').click();
    await page.reload();
    await expect(page.getByTestId('narrative-mute')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('narrative-mute')).toContainText('silenciada');
    await expect(page.getByTestId('music-mute')).toHaveAttribute('aria-pressed', 'true');

    await page.getByTestId('tts-toggle').click();
    await expect(page.getByTestId('tts-toggle')).toContainText('Modo narrativo: OFF');
    await expect(page.getByTestId('narrative-mute')).toHaveCount(0);
    await expect(page.getByTestId('voice-hq-select')).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('tts-toggle')).toContainText('Modo narrativo: OFF');
    await expect(page.getByTestId('tts-toggle')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('music-mute')).toHaveAttribute('aria-pressed', 'true');
    await dar_orden(page);
    expect(await hablado(page)).toHaveLength(0);
    expect(await narrado_test(page)).toHaveLength(0);
  });

  test('sin voces en español el modo narrativo se deshabilita con un aviso y el juego sigue', async ({ page }) => {
    await mockear_voz(page, [
      { name: 'Alex', lang: 'en-US', voiceURI: 'v-en' },
      { name: 'Hortense', lang: 'fr-FR', voiceURI: 'v-fr' },
    ]);
    await page.goto(test_mode_url);
    await expect(page.getByTestId('narrative-unavailable')).toContainText('Su dispositivo no tiene voces en español: el modo narrativo no está disponible');
    await expect(page.getByTestId('tts-toggle')).toBeDisabled();
    await expect(page.getByTestId('tts-toggle')).toContainText('no disponible');
    await expect(page.getByTestId('voice-hq-select')).toHaveCount(0);
    await expect(page.getByTestId('narrative-mute')).toHaveCount(0);
    await expect(page.getByTestId('music-mute')).toBeVisible();
    await dar_orden(page);
    expect(await hablado(page)).toHaveLength(0);
    await start_battle_by_clicks(page);
    await expect(page.getByTestId('screen-battle')).toBeVisible();
  });

  test('sin speechSynthesis la pantalla no falla', async ({ page }) => {
    await page.addInitScript(() => {
      delete (window as unknown as Record<string, unknown>).speechSynthesis;
    });
    const errores: string[] = [];
    page.on('pageerror', (e) => errores.push(e.message));
    await page.goto(test_mode_url);
    await expect(page.getByTestId('narrative-unavailable')).toBeVisible();
    await expect(page.getByTestId('music-mute')).toBeVisible();
    await page.getByTestId('music-mute').click();
    await dar_orden(page);
    expect(errores).toEqual([]);
  });

  test.describe('móvil', () => {
    test.use({ viewport: { width: 390, height: 844 } });
    test('a 390 px los controles no desbordan y se activan con teclado', async ({ page }) => {
      await mockear_voz(page, voces_mixtas);
      await page.goto(test_mode_url);
      const desborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(desborde).toBeLessThanOrEqual(0);
      const caja = await page.getByTestId('voice-controls').boundingBox();
      expect(caja!.x + caja!.width).toBeLessThanOrEqual(390);
      await page.getByTestId('music-mute').focus();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('music-mute')).toHaveAttribute('aria-pressed', 'true');
      await page.getByTestId('narrative-mute').focus();
      await page.keyboard.press('Space');
      await expect(page.getByTestId('narrative-mute')).toHaveAttribute('aria-pressed', 'true');
    });
  });
});
