import { expect, test } from '@playwright/test';
import { limpiar_evento, limpiar_texto } from '../../src/services/sentry_privacidad';

test.describe('beforeSend del cliente: datos del modo online', () => {
  test('claves y tokens de Turnstile no salen en datos, cabeceras ni URL', () => {
    const evento = {
      request: {
        url: 'https://app/api/auth/login?turnstile_token=tok-secreto-1&clave=Secreta-123',
        headers: { 'cf-turnstile-response': 'tok-secreto-2' },
        data: { usuario: 'capitan_7', clave: 'Secreta-123', clave_nueva: 'Otra-Clave-9', turnstile_token: 'tok-secreto-3' },
      },
      extra: { cuerpo: '{"usuario":"capitan_7","clave":"Secreta-123","turnstile_token":"tok-secreto-4"}' },
    };
    const texto = JSON.stringify(limpiar_evento(evento));
    for (const secreto of ['Secreta-123', 'Otra-Clave-9', 'tok-secreto-1', 'tok-secreto-2', 'tok-secreto-3', 'tok-secreto-4']) expect(texto).not.toContain(secreto);
  });

  test('el correo técnico @jugadores.interno se elimina de cualquier texto', () => {
    const evento = { message: 'fallo de capitan_7@jugadores.interno', breadcrumbs: [{ message: 'login capitan_7@jugadores.interno' }], extra: { lista: ['x@jugadores.interno'] } };
    expect(JSON.stringify(limpiar_evento(evento))).not.toContain('jugadores.interno');
    expect(limpiar_texto('a@jugadores.interno')).not.toContain('jugadores.interno');
  });

  test('los cuerpos de chat se eliminan de la petición, las migas y los mensajes', () => {
    const evento = {
      request: { url: 'https://app/api/rooms/chat', data: { code: 'ABCD', body: 'hola secreto' }, query_string: 'x=1' },
      breadcrumbs: [{ category: 'fetch', data: { url: '/api/rooms/chat', body: 'hola secreto' } }],
      extra: { message: { id: '1', sender_id: 'u1', body: 'hola secreto', created_at: '2026-01-01T00:00:00Z' }, crudo: '{"code":"ABCD","body":"hola secreto"}' },
    };
    const limpio = limpiar_evento(evento);
    expect(JSON.stringify(limpio)).not.toContain('hola secreto');
    expect(limpio.extra.message.id).toBe('1');
    expect(limpio.request.url).toBe('https://app/api/rooms/chat');
  });
});
