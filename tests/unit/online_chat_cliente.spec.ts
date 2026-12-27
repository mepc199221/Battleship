import { expect, test } from '@playwright/test';
import { create_chat_client } from '../../src/online/chat/chat_client';
import { api_error, type http_transport } from '../../src/online/http';

test.describe('cliente de chat con las formas reales', () => {
  test('usa las rutas y cuerpos del contrato', async () => {
    const calls: Array<[string, string, unknown]> = [];
    const transport: http_transport = {
      async request<T>(method: string, path: string, body?: unknown) {
        calls.push([method, path, body]);
        if (method === 'GET') return { messages: [{ id: '1', sender_id: 'u1', body: '<img onerror=x>', created_at: '2026-01-01T00:00:00.000Z' }] } as T;
        return { ok: true } as T;
      },
    } as http_transport;
    const client = create_chat_client(transport);
    const history = await client.history('AB CD');
    await client.send('ABCD', 'hola');
    await client.report('ABCD', 'm1', 'Spam');
    expect(history[0].body).toBe('<img onerror=x>'); // el cliente no toca el texto; el render lo escapa
    expect(calls).toEqual([
      ['GET', '/api/rooms/chat?code=AB%20CD', undefined],
      ['POST', '/api/rooms/chat', { code: 'ABCD', body: 'hola' }],
      ['POST', '/api/rooms/chat/report', { code: 'ABCD', message_id: 'm1', reason: 'Spam' }],
    ]);
  });

  test('rate_limited expone retry_after_s del error', () => {
    const e = new api_error('rate_limited', 'Espere 3 s', 429, 3);
    expect(e.retry_after_s).toBe(3);
  });
});
