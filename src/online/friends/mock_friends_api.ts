import { api_error, type http_method, type http_transport } from '../http';
import type { friend, friend_request, friends_overview, invite_info } from './types';

interface account {
  user_id: string;
  nickname: string;
  code: string;
  general_seed: string;
}
export interface mock_friend_row {
  id: string;
  requester: string;
  addressee: string;
  status: 'pending' | 'accepted' | 'blocked';
}
type row = mock_friend_row;

export interface mock_friends_state {
  me: account;
  accounts: account[];
  rows: row[];
}

export interface mock_friends_api extends http_transport {
  /** Cuentas del doble, útiles para simular presencia. */
  accounts: account[];
  /** Solicitud recibida de otra cuenta (simula que otro jugador te invita). */
  receive_request(from_user_id: string): void;
  calls: Array<{ method: http_method; path: string; body?: unknown }>;
  /** Hace fallar la próxima petición con un error de red (o con el código indicado). */
  fail_next(code?: string): void;
  latency_ms: number;
}

const seed = (nickname: string, code: string): account => ({
  user_id: `u_${nickname}`,
  nickname,
  code,
  general_seed: nickname,
});

export const mock_accounts: account[] = [
  seed('comandante', 'ABC123'),
  seed('lucia', 'LUC111'),
  seed('marco', 'MAR222'),
  seed('sofia', 'SOF333'),
  seed('bruno', 'BRU444'),
  seed('elena', 'ELE555'),
];

const to_friend = (a: account): friend => ({ user_id: a.user_id, nickname: a.nickname, general_seed: a.general_seed });
const err = (code: string, status = 400) => new api_error(code, code, status);

/**
 * Doble de la API de amistades: implementa `http_transport` con las reglas de la spec (auto-amistad, duplicados,
 * bloqueo con respuesta uniforme, límite de 20 pendientes, solicitudes cruzadas = aceptación).
 */
export function create_mock_friends_api(
  initial?: {
    me?: account;
    accounts?: account[];
    friends?: string[];
    incoming?: string[];
    outgoing?: string[];
    /** Filas compartidas entre varias identidades (servidor simulado multiusuario): no se siembran amistades. */
    shared_rows?: mock_friend_row[];
  },
): mock_friends_api {
  const accounts = initial?.accounts ?? mock_accounts;
  const me = initial?.me ?? accounts[0];
  const rows: row[] = initial?.shared_rows ?? [];
  const next_id = () => `f${rows.reduce((max, r) => Math.max(max, Number(r.id.slice(1))), 0) + 1}`;
  const add = (requester: string, addressee: string, status: row['status']): string => {
    const id = next_id();
    rows.push({ id, requester, addressee, status });
    return id;
  };
  const by_id = (id: string) => accounts.find((a) => a.user_id === id)!;
  const find_pair = (a: string, b: string) =>
    rows.find((r) => (r.requester === a && r.addressee === b) || (r.requester === b && r.addressee === a));

  if (!initial?.shared_rows) {
    for (const id of initial?.friends ?? ['u_lucia', 'u_marco', 'u_sofia']) add(me.user_id, id, 'accepted');
    for (const id of initial?.incoming ?? ['u_bruno']) add(id, me.user_id, 'pending');
    for (const id of initial?.outgoing ?? []) add(me.user_id, id, 'pending');
  }

  let next_failure: string | null | undefined;

  function overview(): friends_overview {
    const mine = rows.filter((r) => r.requester === me.user_id || r.addressee === me.user_id);
    const other = (r: row) => by_id(r.requester === me.user_id ? r.addressee : r.requester);
    const req = (r: row): friend_request => ({ id: r.id, user: to_friend(other(r)) });
    return {
      my_code: me.code,
      my_nickname: me.nickname,
      friends: mine.filter((r) => r.status === 'accepted').map((r) => to_friend(other(r))),
      incoming: mine.filter((r) => r.status === 'pending' && r.addressee === me.user_id).map(req),
      outgoing: mine.filter((r) => r.status === 'pending' && r.requester === me.user_id).map(req),
      // Solo ve los bloqueos propios; el bloqueado nunca sabe que lo bloquearon.
      blocked: mine.filter((r) => r.status === 'blocked' && r.requester === me.user_id).map((r) => to_friend(other(r))),
    };
  }

  function request(target: string) {
    const t = target.trim().toLowerCase();
    const found = accounts.find((a) => a.code.toLowerCase() === t || a.nickname.toLowerCase() === t);
    if (!found) throw err('not_found', 404);
    if (found.user_id === me.user_id) throw err('self_request');
    const pair = find_pair(me.user_id, found.user_id);
    if (pair?.status === 'blocked') throw err('not_found', 404); // mismo mensaje que un código inexistente
    if (pair?.status === 'accepted') throw err('already_friends', 409);
    if (pair?.status === 'pending') {
      if (pair.addressee === me.user_id) {
        pair.status = 'accepted'; // solicitudes cruzadas = aceptación, nunca dos filas
        return { result: 'accepted' as const, id: pair.id };
      }
      throw err('already_pending', 409);
    }
    if (rows.filter((r) => r.requester === me.user_id && r.status === 'pending').length >= 20) throw err('too_many_pending', 429);
    return { result: 'sent' as const, id: add(me.user_id, found.user_id, 'pending') };
  }

  const api_mock: mock_friends_api = {
    accounts,
    calls: [],
    latency_ms: 0,
    receive_request(from) {
      if (!find_pair(me.user_id, from)) add(from, me.user_id, 'pending');
    },
    fail_next(code) {
      next_failure = code ?? null;
    },
    async request<T>(method: http_method, path: string, body?: unknown): Promise<T> {
      api_mock.calls.push({ method, path, body });
      if (api_mock.latency_ms) await new Promise((r) => setTimeout(r, api_mock.latency_ms));
      if (next_failure !== undefined) {
        const code = next_failure;
        next_failure = undefined;
        if (code === null) throw new TypeError('Failed to fetch');
        throw err(code, 500);
      }
      const b = (body ?? {}) as Record<string, unknown>;
      const url = new URL(path, 'http://mock');
      const route = `${method} ${url.pathname}`;
      switch (route) {
        case 'GET /api/friends':
          return overview() as T;
        case 'GET /api/friends/invite': {
          const a = accounts.find((x) => x.code === url.searchParams.get('code'));
          if (!a) throw err('not_found', 404);
          const info: invite_info = { code: a.code, nickname: a.nickname, general_seed: a.general_seed, is_self: a.user_id === me.user_id };
          return info as T;
        }
        case 'POST /api/friends/request':
          return request(String(b.target ?? '')) as T;
        case 'POST /api/friends/respond': {
          const r = rows.find((x) => x.id === b.id);
          // Contrato: inexistente o ajena es indistinguible (`request_not_found`).
          if (!r || r.status !== 'pending' || r.addressee !== me.user_id) throw err('request_not_found', 404);
          if (b.accept) r.status = 'accepted';
          else rows.splice(rows.indexOf(r), 1);
          return { ok: true } as T;
        }
        case 'POST /api/friends/cancel': {
          const r = rows.find((x) => x.id === b.id);
          if (!r || r.status !== 'pending' || r.requester !== me.user_id) throw err('request_not_found', 404);
          rows.splice(rows.indexOf(r), 1);
          return { ok: true } as T;
        }
        case 'POST /api/friends/remove': {
          const r = find_pair(me.user_id, String(b.user_id));
          if (r?.status !== 'accepted') throw err('friendship_not_found', 404);
          rows.splice(rows.indexOf(r), 1);
          return { ok: true } as T;
        }
        case 'POST /api/friends/block': {
          const r = find_pair(me.user_id, String(b.user_id));
          if (r) rows.splice(rows.indexOf(r), 1); // bloquear elimina la amistad previa
          add(me.user_id, String(b.user_id), 'blocked');
          return { ok: true } as T;
        }
        case 'POST /api/friends/unblock': {
          const r = rows.find((x) => x.status === 'blocked' && x.requester === me.user_id && x.addressee === b.user_id);
          if (r) rows.splice(rows.indexOf(r), 1);
          return { ok: true } as T;
        }
        default:
          throw err('not_found', 404);
      }
    },
  };
  return api_mock;
}
