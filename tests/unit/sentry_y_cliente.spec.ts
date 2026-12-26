import { expect, test } from '@playwright/test';
import { resolver_entorno } from '../../src/services/entorno_app';
import { debe_iniciar_sentry, iniciar_sentry } from '../../src/services/sentry_client';
import { limpiar_evento, limpiar_texto } from '../../src/services/sentry_privacidad';
import { crear_cliente_supabase, obtener_supabase, supabase_configurado } from '../../src/services/supabase_client';

const base = { dsn: 'https://publica@sentry.invalid/1', desarrollo: false, test_mode: false, automatizado: false };

test.describe('condiciones de inicio de Sentry', () => {
  test('inicia solo con DSN fuera de desarrollo, de test mode y de navegador automatizado', () => {
    expect(debe_iniciar_sentry(base)).toBe(true);
    expect(debe_iniciar_sentry({ ...base, dsn: undefined })).toBe(false);
    expect(debe_iniciar_sentry({ ...base, dsn: '' })).toBe(false);
    expect(debe_iniciar_sentry({ ...base, desarrollo: true })).toBe(false);
    expect(debe_iniciar_sentry({ ...base, test_mode: true })).toBe(false);
    expect(debe_iniciar_sentry({ ...base, automatizado: true })).toBe(false);
  });

  test('sin DSN (estas pruebas) iniciar_sentry no hace nada ni falla', async () => {
    expect(await iniciar_sentry()).toBe(false);
  });
});

test.describe('privacidad de los eventos', () => {
  test('elimina correos, cabeceras de autorización, cookies, tokens y datos de usuario', () => {
    const jwt = ['ey', 'JhbGciOiJIUzI1NiJ9', '.ey', 'JzdWIiOiIxMjMifQ', '.firmafirmafirma'].join('');
    const evento = {
      message: 'Fallo de ana.perez@example.com al entrar',
      user: { id: 'u-123', email: 'ana.perez@example.com', username: 'Ana', ip_address: '1.2.3.4' },
      request: {
        url: `https://app.example/auth?access_token=${jwt}&correo=ana.perez@example.com&ok=1`,
        headers: { Authorization: `Bearer ${jwt}`, Cookie: 'sb=abc', 'User-Agent': 'x' },
        data: { email: 'ana.perez@example.com', name: 'Ana', nickname: 'ana', sala: 'ABC123' },
      },
      exception: { values: [{ type: 'Error', value: `token ${jwt} inválido para beto@mail.org` }] },
      breadcrumbs: [{ message: 'GET /x?token=secreto123&a=1' }],
      extra: { lista: ['otro@x.io', 5, null] },
    };
    const limpio = limpiar_evento(evento);
    const texto = JSON.stringify(limpio);
    expect(texto).not.toMatch(/@example\.com|@mail\.org|@x\.io/);
    expect(texto).not.toContain(jwt);
    expect(texto).not.toContain('secreto123');
    expect(texto).not.toContain('sb=abc');
    expect(texto).not.toContain('1.2.3.4');
    expect(limpio.user).toEqual({ id: 'u-123' });
    expect(limpio.request.headers['User-Agent']).toBe('x'); // lo no personal se conserva
    expect(limpio.request.data.sala).toBe('ABC123');
    expect(limpio.request.url).toContain('ok=1');
    expect(limpio.breadcrumbs[0].message).toContain('a=1');
  });

  test('sin sesión el evento no lleva usuario', () => {
    expect(limpiar_evento({ message: 'x', user: { email: 'a@b.co' } }).user).toBeUndefined();
  });

  test('limpiar_texto quita Bearer y correos sueltos', () => {
    expect(limpiar_texto('Authorization: Bearer abc.def-ghi para a@b.com')).not.toMatch(/abc\.def|a@b\.com/);
    expect(limpiar_texto('node_modules/@sentry/node/build/x.js')).toBe('node_modules/@sentry/node/build/x.js');
  });
});

test.describe('entorno', () => {
  test('mapeo rama/Vercel → entorno', () => {
    expect(resolver_entorno({ app_env: 'qa' })).toBe('qa');
    expect(resolver_entorno({ vercel_env: 'production', rama: 'main' })).toBe('production');
    expect(resolver_entorno({ vercel_env: 'preview', rama: 'main-online' })).toBe('qa');
    expect(resolver_entorno({ vercel_env: 'preview', rama: 'online/fundacion' })).toBe('qa');
    expect(resolver_entorno({})).toBe('local');
  });
});

test.describe('cliente de Supabase', () => {
  test('sin variables no se crea y el modo online queda oculto', () => {
    expect(crear_cliente_supabase(undefined, undefined)).toBeNull();
    expect(crear_cliente_supabase('http://127.0.0.1:54321', '')).toBeNull();
    expect(supabase_configurado()).toBe(false);
    expect(obtener_supabase()).toBeNull();
  });

  test('con variables se crea', () => {
    expect(crear_cliente_supabase('http://127.0.0.1:54321', 'clave-anonima-falsa')).not.toBeNull();
  });
});

test.describe('cliente de Realtime con la sesión', () => {
  test('crear_cliente_realtime exige token y configuración, y devuelve un cliente con ellos', async () => {
    const { crear_cliente_realtime } = await import('../../src/services/supabase_client');
    expect(crear_cliente_realtime('', 'http://127.0.0.1:54321', 'anon')).toBeNull();
    expect(crear_cliente_realtime('tok', undefined, undefined)).toBeNull();
    expect(crear_cliente_realtime('tok', 'http://127.0.0.1:54321', 'anon')).not.toBeNull();
  });
});
