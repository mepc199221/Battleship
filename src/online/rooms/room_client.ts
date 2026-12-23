import { api, type http_transport } from '../http';
import type { fleet_payload_ship, room_state, shoot_response } from './types';

/** Transporte por defecto: el cliente HTTP compartido (respeta `set_transport`). */
const shared_transport: http_transport = {
  request<T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
    if (method === 'GET') return api.get<T>(path);
    if (method === 'POST') return api.post<T>(path, body);
    return api.delete<T>(path, body);
  },
};

export interface room_client {
  create_room(): Promise<{ code: string }>;
  join_room(code: string): Promise<unknown>;
  submit_fleet(code: string, ships: fleet_payload_ship[]): Promise<unknown>;
  shoot(code: string, cell: string): Promise<shoot_response>;
  abandon(code: string): Promise<unknown>;
  rematch(code: string): Promise<{ rematch_code?: string | null }>;
  get_state(code: string): Promise<room_state>;
  heartbeat(code: string): Promise<unknown>;
  tick(code: string): Promise<unknown>;
}

export function create_room_client(transport: http_transport = shared_transport): room_client {
  const post = <T>(path: string, body: unknown) => transport.request<T>('POST', path, body);
  return {
    create_room: () => post('/api/rooms', {}),
    join_room: (code) => post('/api/rooms/join', { code }),
    submit_fleet: (code, ships) => post('/api/rooms/ready', { code, ships }),
    shoot: (code, cell) => post('/api/rooms/shoot', { code, cell }),
    abandon: (code) => post('/api/rooms/abandon', { code }),
    rematch: (code) => post('/api/rooms/rematch', { code }),
    get_state: (code) => transport.request('GET', `/api/rooms/state?code=${encodeURIComponent(code)}`),
    heartbeat: (code) => post('/api/rooms/heartbeat', { code }),
    tick: (code) => post('/api/rooms/tick', { code }),
  };
}

const code_pattern = /^[A-Z0-9]{4,10}$/;

/**
 * Extrae el código de sala de lo que escribe o pega el jugador: el código solo o un enlace
 * (`https://…/sala/ABC123`, `…?sala=ABC123`). Devuelve null si no parece un código.
 */
export function parse_room_code(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  const from_path = /\/sala\/([A-Za-z0-9]+)/.exec(text);
  const from_query = /[?&]sala=([A-Za-z0-9]+)/.exec(text);
  const candidate = (from_path?.[1] ?? from_query?.[1] ?? text).toUpperCase();
  return code_pattern.test(candidate) ? candidate : null;
}

/** Enlace compartible de una sala. */
export function room_link(code: string, origin: string = typeof window === 'undefined' ? '' : window.location.origin): string {
  return `${origin}/sala/${code}`;
}
