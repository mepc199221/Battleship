import { expect, test } from '@playwright/test';
import { set_access_token } from '../../src/online/http';
import { mock_auth_api } from '../../src/online/auth/mock_auth_api';
import { rate_limit_error, error_message } from '../../src/online/auth/errors';
import { api_error } from '../../src/online/http';
import { normalize_usuario, password_rules, validate_clave, validate_usuario } from '../../src/online/auth/validation';

test.describe('validación de usuario', () => {
  test('acepta 3-14 caracteres [a-z0-9_] y normaliza a minúsculas', () => {
    for (const u of ['abc', 'Capitan_7', 'a_b_c_d_e_f_g_h', 'x'.repeat(14), 'USER_01']) {
      if (u.length > 14) continue;
      expect(validate_usuario(u).ok, u).toBe(true);
    }
    expect(normalize_usuario('  Capitan_7 ')).toBe('capitan_7');
  });
  test('rechaza longitud y caracteres no permitidos con la regla incumplida', () => {
    expect(validate_usuario('ab')).toMatchObject({ ok: false, message: expect.stringContaining('al menos 3') });
    expect(validate_usuario('x'.repeat(15))).toMatchObject({ ok: false, message: expect.stringContaining('máximo 14') });
    for (const u of ['con espacio', 'ñandu', 'tilde_é', 'a-b-c', 'a@b.com']) {
      expect(validate_usuario(u), u).toMatchObject({ ok: false, message: expect.stringContaining('letras sin tildes') });
    }
    expect(validate_usuario('')).toMatchObject({ ok: false });
  });
});

test.describe('validación de clave', () => {
  test('acepta 8-72 caracteres no comunes', () => {
    expect(validate_clave('Zorro-Azul-42', 'capitan').ok).toBe(true);
    expect(validate_clave('x'.repeat(72)).ok).toBe(true);
  });
  test('rechaza corta, larga, común e igual al usuario', () => {
    expect(validate_clave('1234567')).toMatchObject({ ok: false, message: expect.stringContaining('al menos 8') });
    expect(validate_clave('x'.repeat(73))).toMatchObject({ ok: false, message: expect.stringContaining('máximo 72') });
    expect(validate_clave('12345678')).toMatchObject({ ok: false, message: expect.stringContaining('común') });
    expect(validate_clave('Password')).toMatchObject({ ok: false, message: expect.stringContaining('común') });
    expect(validate_clave('capitan_77', 'Capitan_77')).toMatchObject({ ok: false, message: expect.stringContaining('igual al usuario') });
  });
  test('las reglas del medidor reflejan cada condición', () => {
    const ids = (c: string, u = '') => Object.fromEntries(password_rules(c, u).map((r) => [r.id, r.ok]));
    expect(ids('')).toEqual({ longitud: false, no_comun: false, distinta_usuario: false });
    expect(ids('Zorro-Azul-42', 'x')).toEqual({ longitud: true, no_comun: true, distinta_usuario: true });
    expect(ids('12345678')).toMatchObject({ longitud: true, no_comun: false });
    expect(ids('abcdefgh', 'abcdefgh')).toMatchObject({ distinta_usuario: false });
  });
});

test.describe('mensajes de error', () => {
  test('usuario inexistente y clave incorrecta dan el mismo mensaje y código', async () => {
    const mock = new mock_auth_api({ latency_ms: 0 });
    mock.seed_user('capitan', 'Zorro-Azul-42');
    const fail = async (usuario: string, clave: string) => {
      try {
        await mock.request('POST', '/api/auth/login', { usuario, clave });
      } catch (e) {
        return e as api_error;
      }
      throw new Error('debía fallar');
    };
    const a = await fail('noexiste', 'Zorro-Azul-42');
    const b = await fail('capitan', 'otra-clave-mala');
    expect([a.code, a.status, a.message]).toEqual([b.code, b.status, b.message]);
    expect(error_message(a, 'login')).toBe(error_message(b, 'login'));
    expect(error_message(a, 'login')).toBe('Usuario o clave incorrectos');
  });
  test('429 informa la espera', () => {
    expect(error_message(new rate_limit_error('x', 8), 'login')).toBe('Demasiados intentos. Reintenta en 8 s.');
    expect(error_message(new api_error('x', 'Reintenta en 12 s', 429), 'login')).toContain('12 s');
  });
});

test.describe('doble de la API de autenticación', () => {
  test.afterEach(() => set_access_token(null));

  test('registro, perfil, duplicado sin distinguir mayúsculas y borrado libera el usuario', async () => {
    const mock = new mock_auth_api({ latency_ms: 0 });
    const t = await mock.request<{ access_token: string }>('POST', '/api/auth/register', { usuario: 'Capitan_7', clave: 'Zorro-Azul-42', turnstile_token: 'ok' });
    set_access_token(t.access_token);
    const perfil = await mock.request<{ usuario: string; friend_code: string }>('GET', '/api/profile');
    expect(perfil.usuario).toBe('capitan_7');
    expect(perfil.friend_code).toHaveLength(8);
    await expect(mock.request('POST', '/api/auth/register', { usuario: 'CAPITAN_7', clave: 'Zorro-Azul-42', turnstile_token: 'ok' })).rejects.toMatchObject({ code: 'usuario_en_uso' });
    await expect(mock.request('POST', '/api/auth/register', { usuario: 'otro_usr', clave: 'Zorro-Azul-42' })).rejects.toMatchObject({ code: 'antibot_invalido' });
    await mock.request('DELETE', '/api/account', { usuario: 'capitan_7', clave_actual: 'Zorro-Azul-42' });
    expect(mock.user_exists('capitan_7')).toBe(false);
  });

  test('3 fallos bloquean aunque la clave sea correcta y devuelven espera', async () => {
    let now = 1_000_000;
    const mock = new mock_auth_api({ latency_ms: 0, now: () => now });
    mock.seed_user('capitan', 'Zorro-Azul-42');
    for (let i = 0; i < 3; i += 1) await expect(mock.request('POST', '/api/auth/login', { usuario: 'capitan', clave: 'mala' })).rejects.toMatchObject({ status: 401 });
    await expect(mock.request('POST', '/api/auth/login', { usuario: 'capitan', clave: 'Zorro-Azul-42' })).rejects.toMatchObject({ status: 429, retry_in: expect.any(Number) });
    now += 20_000;
    await expect(mock.request('POST', '/api/auth/login', { usuario: 'capitan', clave: 'Zorro-Azul-42' })).resolves.toMatchObject({ access_token: expect.any(String) });
  });
  test('rechaza claves de más de 72 bytes aunque tengan pocos caracteres (como el servidor)', () => {
    expect(validate_clave('Aa1!' + '🔒'.repeat(25))).toMatchObject({ ok: false, message: expect.stringContaining('bytes') });
    expect(validate_clave('ñ'.repeat(36)).ok).toBe(true);
  });
});
