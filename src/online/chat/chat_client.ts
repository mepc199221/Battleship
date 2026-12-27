import { api, type http_transport } from '../http';
import type { chat_message } from './types';

const shared_transport: http_transport = {
  request<T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
    if (method === 'GET') return api.get<T>(path);
    if (method === 'POST') return api.post<T>(path, body);
    return api.delete<T>(path, body);
  },
};

export interface chat_client {
  send(code: string, body: string): Promise<{ message: chat_message }>;
  /** Últimos 50 mensajes en orden cronológico (ajuste: `GET /api/rooms/chat?code=`). */
  history(code: string): Promise<chat_message[]>;
  report(code: string, message_id: string, reason: string): Promise<unknown>;
}

export function create_chat_client(transport: http_transport = shared_transport): chat_client {
  return {
    send: (code, body) => transport.request('POST', '/api/rooms/chat', { code, body }),
    history: async (code) => (await transport.request<{ messages: chat_message[] }>('GET', `/api/rooms/chat?code=${encodeURIComponent(code)}`)).messages,
    report: (code, message_id, reason) => transport.request('POST', '/api/rooms/chat/report', { code, message_id, reason }),
  };
}
