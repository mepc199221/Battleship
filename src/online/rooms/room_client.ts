import { api, type http_transport } from '../http';
import { adapt_state, type adapter_context } from './state_adapter';
import type { fleet_payload_ship, room_info, room_rules, room_state, shoot_response } from './types';

/** Transporte por defecto: el cliente HTTP compartido (respeta `set_transport`). */
const shared_transport: http_transport = {
  request<T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
    if (method === 'GET') return api.get<T>(path);
    if (method === 'POST') return api.post<T>(path, body);
    return api.delete<T>(path, body);
  },
};

export interface room_client {
  /** `rules` por defecto `clasica`. */
  create_room(rules?: room_rules): Promise<{ code: string }>;
  /** Regla de una sala por código (para que el invitado la vea antes de unirse). */
  get_room_info(code: string): Promise<room_info>;
  join_room(code: string): Promise<unknown>;
  /** `item`: artículo de partida (solo salas `artefactos`; `items_not_allowed` en clásicas, `not_owned` si no lo posee). */
  submit_fleet(code: string, ships: fleet_payload_ship[], item?: string): Promise<unknown>;
  shoot(code: string, cell: string): Promise<shoot_response>;
  abandon(code: string): Promise<unknown>;
  rematch(code: string): Promise<{ rematch_code?: string | null }>;
  get_state(code: string): Promise<room_state>;
  heartbeat(code: string): Promise<unknown>;
  tick(code: string): Promise<unknown>;
  /** Reta a un amigo: crea una sala reservada a él (`POST /api/rooms/challenge`). */
  challenge(friend_id: string, rules?: room_rules): Promise<{ code: string }>;
}

/** `context` se lee en cada petición (apodos de sesión y amigos) para traducir el estado real. */
export function create_room_client(transport: http_transport = shared_transport, context: () => adapter_context = () => ({})): room_client {
  const post = <T>(path: string, body: unknown) => transport.request<T>('POST', path, body);
  return {
    create_room: (rules) => post('/api/rooms', rules ? { rules } : {}),
    get_room_info: (code) => transport.request<room_info>('GET', `/api/rooms/info?code=${encodeURIComponent(code)}`),
    join_room: (code) => post('/api/rooms/join', { code }),
    submit_fleet: (code, ships, item) => post('/api/rooms/ready', { code, ships, ...(item ? { item } : {}) }),
    shoot: (code, cell) => post('/api/rooms/shoot', { code, cell }),
    abandon: (code) => post('/api/rooms/abandon', { code }),
    rematch: (code) => post('/api/rooms/rematch', { code }),
    get_state: async (code) => adapt_state(await transport.request<unknown>('GET', `/api/rooms/state?code=${encodeURIComponent(code)}`), context()),
    heartbeat: (code) => post('/api/rooms/heartbeat', { code }),
    tick: (code) => post('/api/rooms/tick', { code }),
    challenge: (friend_id, rules) => post('/api/rooms/challenge', { friend_id, ...(rules ? { rules } : {}) }),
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
