import { expect, test } from '@playwright/test';
import { ApiError } from '../../api/_lib/errores';
import { verificar_turnstile, type fetch_inyectable } from '../../api/_lib/turnstile';

function doble(respuesta: { ok?: boolean; cuerpo?: unknown; lanza?: boolean }) {
  const llamadas: { url: string; cuerpo: string }[] = [];
  const f: fetch_inyectable = async (url, init) => {
    llamadas.push({ url, cuerpo: init.body });
    if (respuesta.lanza) throw new Error('red caída');
    return { ok: respuesta.ok ?? true, json: async () => respuesta.cuerpo };
  };
  return { f, llamadas };
}
async function codigo(p: Promise<unknown>): Promise<string | null> {
  try {
    await p;
    return null;
  } catch (e) {
    return e instanceof ApiError ? e.code : 'otro';
  }
}

test.describe('verificar_turnstile (fetch simulado)', () => {
  test('token aprobado: no lanza y envía secreto, token e IP', async () => {
    const d = doble({ cuerpo: { success: true } });
    await verificar_turnstile('tok-bueno', { secreto: 'secreto-prueba', fetch: d.f, ip: '1.2.3.4' });
    expect(d.llamadas).toHaveLength(1);
    expect(d.llamadas[0].url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    const p = new URLSearchParams(d.llamadas[0].cuerpo);
    expect(p.get('secret')).toBe('secreto-prueba');
    expect(p.get('response')).toBe('tok-bueno');
    expect(p.get('remoteip')).toBe('1.2.3.4');
  });
  test('sin token o token vacío o no texto → antibot_invalido sin llamar a Turnstile', async () => {
    const d = doble({ cuerpo: { success: true } });
    for (const t of [undefined, null, '', '   ', 123, 'x'.repeat(3000)]) {
      expect(await codigo(verificar_turnstile(t, { secreto: 's', fetch: d.f })), String(t)).toBe('antibot_invalido');
    }
    expect(d.llamadas).toHaveLength(0);
  });
  test('token rechazado → antibot_invalido', async () => {
    const d = doble({ cuerpo: { success: false, 'error-codes': ['invalid-input-response'] } });
    expect(await codigo(verificar_turnstile('tok', { secreto: 's', fetch: d.f }))).toBe('antibot_invalido');
  });
  test('falla cerrado: Turnstile caído, HTTP de error o respuesta rara → antibot_invalido', async () => {
    expect(await codigo(verificar_turnstile('tok', { secreto: 's', fetch: doble({ lanza: true }).f }))).toBe('antibot_invalido');
    expect(await codigo(verificar_turnstile('tok', { secreto: 's', fetch: doble({ ok: false, cuerpo: { success: true } }).f }))).toBe('antibot_invalido');
    expect(await codigo(verificar_turnstile('tok', { secreto: 's', fetch: doble({ cuerpo: null }).f }))).toBe('antibot_invalido');
    expect(await codigo(verificar_turnstile('tok', { secreto: 's', fetch: doble({ cuerpo: { success: 'true' } }).f }))).toBe('antibot_invalido');
  });
  test('sin secreto configurado → config_error (y lee TURNSTILE_SECRET_KEY del entorno)', async () => {
    const previo = process.env.TURNSTILE_SECRET_KEY;
    delete process.env.TURNSTILE_SECRET_KEY;
    expect(await codigo(verificar_turnstile('tok', { fetch: doble({ cuerpo: { success: true } }).f }))).toBe('config_error');
    process.env.TURNSTILE_SECRET_KEY = 'desde-entorno';
    const d = doble({ cuerpo: { success: true } });
    await verificar_turnstile('tok', { fetch: d.f });
    expect(new URLSearchParams(d.llamadas[0].cuerpo).get('secret')).toBe('desde-entorno');
    if (previo === undefined) delete process.env.TURNSTILE_SECRET_KEY;
    else process.env.TURNSTILE_SECRET_KEY = previo;
  });
  test('ANTIBOT_REGISTRO=off solo vale sin secreto: cualquier otro valor sigue cerrado y con secreto la verificación es obligatoria', async () => {
    const previo = process.env.TURNSTILE_SECRET_KEY;
    delete process.env.TURNSTILE_SECRET_KEY;
    expect(await codigo(verificar_turnstile(undefined, { sin_antibot: 'off' }))).toBeNull();
    expect(await codigo(verificar_turnstile(undefined, { sin_antibot: 'on' }))).toBe('config_error');
    expect(await codigo(verificar_turnstile(undefined, { sin_antibot: '' }))).toBe('config_error');
    // con secreto configurado la variable se ignora: sin token válido se rechaza
    expect(await codigo(verificar_turnstile(undefined, { secreto: 's', sin_antibot: 'off', fetch: doble({ cuerpo: { success: true } }).f }))).toBe('antibot_invalido');
    if (previo !== undefined) process.env.TURNSTILE_SECRET_KEY = previo;
  });
});
