import { expect, test } from '@playwright/test';
import { limpiar_evento_servidor } from '../../api/_lib/privacidad_auth';

const secretos = ['Zorro-azul-42', 'Nueva-clave-77', 'cf-token-secreto-123', 'capitan_7', 'capitan_7@jugadores.interno'];

test.describe('limpiar_evento_servidor (beforeSend de las funciones)', () => {
  test('un evento sintético de register con clave y token sale limpio', () => {
    const evento = {
      message: 'fallo en register',
      user: { id: 'uuid-interno', username: 'capitan_7', email: 'capitan_7@jugadores.interno', ip_address: '1.2.3.4' },
      request: {
        url: 'https://qa.example/api/auth/register?clave=Zorro-azul-42&usuario=capitan_7',
        headers: { authorization: 'Bearer eyJhbGciOi.eyJzdWIiOi.firma', cookie: 'a=b' },
        data: { usuario: 'capitan_7', clave: 'Zorro-azul-42', turnstile_token: 'cf-token-secreto-123' },
      },
      extra: {
        body: { clave_actual: 'Zorro-azul-42', clave_nueva: 'Nueva-clave-77', password: 'Zorro-azul-42' },
        crudo: '{"usuario":"capitan_7","clave":"Zorro-azul-42","turnstile_token":"cf-token-secreto-123"}',
        formulario: 'usuario=capitan_7&clave=Zorro-azul-42&cf-turnstile-response=cf-token-secreto-123',
      },
      breadcrumbs: [
        { category: 'http', data: { clave: 'Zorro-azul-42', url: '/api/auth/login?password=Zorro-azul-42' }, message: 'POST con capitan_7@jugadores.interno' },
      ],
      exception: { values: [{ type: 'Error', value: 'no se pudo crear capitan_7@jugadores.interno' }] },
    };
    const limpio = limpiar_evento_servidor(evento);
    const texto = JSON.stringify(limpio);
    for (const s of secretos) expect(texto, s).not.toContain(s);
    expect(limpio.user).toEqual({ id: 'uuid-interno' });
    expect(texto).not.toContain('1.2.3.4');
    expect(texto).toContain('uuid-interno');
    expect(limpio.message).toBe('fallo en register');
  });

  test('no modifica el evento original', () => {
    const original = { request: { data: { clave: 'Zorro-azul-42' } } };
    limpiar_evento_servidor(original);
    expect(original.request.data.clave).toBe('Zorro-azul-42');
  });

  test('sin usuario identificado no inventa uno', () => {
    expect(limpiar_evento_servidor<{ message: string; user?: unknown }>({ message: 'x' }).user).toBeUndefined();
  });
});
