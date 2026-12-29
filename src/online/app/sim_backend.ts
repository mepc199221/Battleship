/**
 * Servidor simulado COMPLETO del modo online (auth, amistades, salas, chat, retos, ranking, historial y presencia),
 * en un solo enrutador por prefijo. Une los dobles existentes (`mock_friends_api`, `mock_rooms_server`) y añade lo que
 * les falta para usarse juntos: cuentas con sesión, retos, resultados de partida y presencia.
 *
 * Imita las rutas y los códigos de error REALES (docs/online/CONTRATOS.md y `api/`): p. ej. no sirve `GET /api/profile`
 * (el backend real no la tiene) y usa `credenciales_invalidas`/`unauthenticated`. Rutas solo del simulador: `/api/sim/*`.
 *
 * Se usa de dos maneras: en la página (desarrollo sin `VITE_API_BASE_URL`, con `transport()`) y en el proceso de pruebas
 * E2E, donde `handle()` atiende las peticiones `/api/*` de varios navegadores (un único servidor compartido).
 */
import { api_error, get_access_token, type http_method, type http_transport } from '../http';
import { normalize_usuario, validate_clave, validate_usuario } from '../auth/validation';
import { crear_mock_artefactos_api, type mock_artefactos_api } from '../artefactos/mock_artefactos_api';
import { create_mock_friends_api, type mock_friend_row, type mock_friends_api } from '../friends/mock_friends_api';
import type { presence_status } from '../friends/types';
import { create_mock_rooms_server, type mock_options, type mock_rooms_server, type mock_user } from '../rooms/mock_rooms_api';
import type { room_state } from '../rooms/types';

interface sim_user {
  id: string;
  usuario: string;
  clave: string;
  friend_code: string;
  general_seed: string;
}

interface sim_match {
  room: string;
  winner: string;
  loser: string;
  shots: Record<string, number>;
  hits: Record<string, number>;
  finished_at: number;
}

export interface sim_challenge {
  code: string;
  from_id: string;
  from_nickname: string;
  /** Solo si la sala es `artefactos` (como el aviso real). */
  rules?: 'artefactos';
}

export interface sim_options {
  rooms?: mock_options;
  now?: () => number;
  /** Fallos de acceso seguidos antes del bloqueo (3 en el contrato). */
  max_failures?: number;
}

export interface sim_backend {
  /** Atiende una petición con el token `Bearer` indicado (o `null`). Lanza `api_error` con los códigos reales. */
  handle(token: string | null, method: http_method, path: string, body?: unknown): Promise<unknown>;
  /** Transporte para usar en la página: toma el token de `get_access_token()`. */
  transport(): http_transport;
  rooms: mock_rooms_server;
  /** Crea una cuenta sin pasar por el registro (atajo de desarrollo y pruebas). */
  seed_user(usuario: string, clave: string): string;
  user_id_of(usuario: string): string | null;
  /** Monedero y artefactos simulados de una persona (solo desarrollo y pruebas: p. ej. `acreditar` Anclas). */
  artefactos_de(usuario: string): mock_artefactos_api | null;
}

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const presence_ttl_ms = 60_000;
const page_size = 20;

const fail = (status: number, code: string, message: string, retry_after_s?: number): never => {
  throw new api_error(code, message, status, retry_after_s);
};

export function create_sim_backend(options: sim_options = {}): sim_backend {
  const now = options.now ?? Date.now;
  const max_failures = options.max_failures ?? 3;
  // El Desvío de las salas simuladas sale del inventario de la tienda simulada de cada persona.
  const desvio_de = (id: string) => artefactos_by_user.get(id);
  const rooms = create_mock_rooms_server({
    ...options.rooms,
    inventory: {
      qty: (id) => desvio_de(id)?.state.inventory.get('desvio') ?? 0,
      consume: (id) => {
        const api = desvio_de(id);
        if (api) api.state.inventory.set('desvio', Math.max(0, (api.state.inventory.get('desvio') ?? 0) - 1));
      },
    },
  });
  const users: sim_user[] = [];
  const sessions = new Map<string, string>(); // token → id
  const accounts: Array<{ user_id: string; nickname: string; code: string; general_seed: string }> = [];
  const friend_rows: mock_friend_row[] = [];
  const friends_by_user = new Map<string, mock_friends_api>();
  const failures = new Map<string, { failed: number; locked_until: number }>();
  const inbox = new Map<string, sim_challenge[]>();
  const invited = new Map<string, { host: string; friend: string }>(); // código de sala reservada → anfitrión e invitado
  const matches: sim_match[] = [];
  const presence = new Map<string, { status: presence_status; at: number }>();
  let counter = 0;

  const code_of = (): string => Array.from({ length: 8 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');

  function add_user(usuario: string, clave: string): sim_user {
    const user: sim_user = { id: `u_${usuario}`, usuario, clave, friend_code: code_of(), general_seed: usuario };
    users.push(user);
    accounts.push({ user_id: user.id, nickname: usuario, code: user.friend_code, general_seed: usuario });
    return user;
  }

  function open_session(user: sim_user) {
    counter += 1;
    const access_token = `sim-at-${user.usuario}-${counter}`;
    sessions.set(access_token, user.id);
    return { access_token, refresh_token: `sim-rt-${user.usuario}-${counter}` };
  }

  function require_user(token: string | null): sim_user {
    const id = token ? sessions.get(token) : undefined;
    const user = users.find((u) => u.id === id);
    if (!user) return fail(401, 'unauthenticated', 'Necesitas iniciar sesión.');
    return user;
  }

  const as_room_user = (u: sim_user): mock_user => ({ id: u.id, nickname: u.usuario });

  // Artefactos simulados por persona (saldo de arranque solo para probar la tienda en desarrollo).
  const artefactos_by_user = new Map<string, mock_artefactos_api>();
  function artefactos_for(user: sim_user): mock_artefactos_api {
    let api = artefactos_by_user.get(user.id);
    if (!api) {
      api = crear_mock_artefactos_api({ saldo_inicial: 300, ahora: now });
      artefactos_by_user.set(user.id, api);
    }
    return api;
  }

  function friends_for(user: sim_user): mock_friends_api {
    let api = friends_by_user.get(user.id);
    if (!api) {
      const me = accounts.find((a) => a.user_id === user.id)!;
      api = create_mock_friends_api({ me, accounts, shared_rows: friend_rows });
      friends_by_user.set(user.id, api);
    }
    return api;
  }

  const are_friends = (a: string, b: string): boolean =>
    friend_rows.some((r) => r.status === 'accepted' && ((r.requester === a && r.addressee === b) || (r.requester === b && r.addressee === a)));

  const friend_ids_of = (id: string): string[] =>
    friend_rows.filter((r) => r.status === 'accepted' && (r.requester === id || r.addressee === id)).map((r) => (r.requester === id ? r.addressee : r.requester));

  /* ───────────── auth ───────────── */

  function register(body: Record<string, unknown>) {
    const usuario = normalize_usuario(String(body.usuario ?? ''));
    const clave = String(body.clave ?? '');
    const token = typeof body.turnstile_token === 'string' ? body.turnstile_token : '';
    if (!token) fail(400, 'antibot_invalido', 'Verificación anti-bots inválida');
    if (!validate_usuario(usuario).ok) fail(400, 'usuario_invalido', 'Usuario no válido');
    if (!validate_clave(clave, usuario).ok) fail(400, 'clave_invalida', 'Clave no válida');
    if (users.some((u) => u.usuario === usuario)) fail(409, 'usuario_en_uso', 'Ese usuario ya está en uso');
    return open_session(add_user(usuario, clave));
  }

  function login(body: Record<string, unknown>) {
    const usuario = normalize_usuario(String(body.usuario ?? ''));
    const clave = String(body.clave ?? '');
    const state = failures.get(usuario) ?? { failed: 0, locked_until: 0 };
    const wait = Math.ceil((state.locked_until - now()) / 1000);
    if (wait > 0) fail(429, 'demasiados_intentos', `Demasiados intentos. Reintenta en ${wait} s.`, wait);
    const user = users.find((u) => u.usuario === usuario);
    if (!user || user.clave !== clave) {
      state.failed += 1;
      if (state.failed >= max_failures) state.locked_until = now() + Math.min(2 ** (state.failed - 1), 900) * 1000;
      failures.set(usuario, state);
      return fail(401, 'credenciales_invalidas', 'Usuario o clave incorrectos');
    }
    failures.delete(usuario);
    return open_session(user);
  }

  /* ───────────── resultados, ranking, historial ───────────── */

  function record_match(code: string, shooter: sim_user): void {
    const view = rooms.handle(as_room_user(shooter), 'GET', `/api/rooms/state?code=${code}`) as room_state;
    if (view.status !== 'finished' || !view.winner_id || !view.opponent) return;
    if (view.rules === 'artefactos') {
      // Historial aparte: no entra en el ranking ni en «Mi récord».
      for (const [mine, theirs] of [[view.me.id, view.opponent.id], [view.opponent.id, view.me.id]]) {
        const owner = users.find((u) => u.id === mine);
        const rival = users.find((u) => u.id === theirs);
        if (!owner || !rival) continue;
        const list = artefactos_for(owner).state.partidas;
        if (list.some((p) => p.room_id === code)) continue;
        const own = view.shots.filter((x) => x.shooter_id === mine);
        const other = view.shots.filter((x) => x.shooter_id === theirs);
        list.push({ room_id: code, won: view.winner_id === mine, finished_at: now(), shots: own.length, hits: own.filter((x) => x.result !== 'water').length, opponent_shots: other.length, opponent_hits: other.filter((x) => x.result !== 'water').length, opponent_nickname: rival.usuario });
      }
      return;
    }
    const shots: Record<string, number> = {};
    const hits: Record<string, number> = {};
    for (const s of view.shots) {
      shots[s.shooter_id] = (shots[s.shooter_id] ?? 0) + 1;
      if (s.result !== 'water') hits[s.shooter_id] = (hits[s.shooter_id] ?? 0) + 1;
    }
    const loser = view.winner_id === view.me.id ? view.opponent.id : view.me.id;
    if (matches.some((m) => m.room === code)) return;
    matches.push({ room: code, winner: view.winner_id, loser, shots, hits, finished_at: now() });
  }

  function stats_of(id: string) {
    // Igual que el servidor real: no cuentan las partidas con menos de 5 disparos totales (ranking_min_disparos).
    const mine = matches.filter((m) => (m.winner === id || m.loser === id) && Object.values(m.shots).reduce((a, b) => a + b, 0) >= 5);
    const shots = mine.reduce((n, m) => n + (m.shots[id] ?? 0), 0);
    const hits = mine.reduce((n, m) => n + (m.hits[id] ?? 0), 0);
    return {
      wins: mine.filter((m) => m.winner === id).length,
      losses: mine.filter((m) => m.loser === id).length,
      accuracy: shots === 0 ? 0 : Math.round((hits / shots) * 1000) / 10,
    };
  }

  const nickname_of = (id: string) => users.find((u) => u.id === id)?.usuario ?? null;

  function ranking(user: sim_user) {
    const ids = [user.id, ...friend_ids_of(user.id)];
    return {
      rows: ids.map((id) => {
        const u = users.find((x) => x.id === id)!;
        return { user_id: u.id, nickname: u.usuario, general_seed: u.general_seed, ...stats_of(id), is_self: id === user.id };
      }),
    };
  }

  /** Ranking global del modo historia (simulado): unos veteranos fijos y yo con 0 puntos hasta que haya progreso real. */
  function ranking_global() {
    const base = [
      { nickname: 'almirante', puntos_totales: 4200, estrellas_totales: 21, conquistados: 9 },
      { nickname: 'lucia', puntos_totales: 900, estrellas_totales: 4, conquistados: 2 },
    ];
    const entries = base.map((e, i) => ({ rank: i + 1, ...e, is_me: false }));
    return { entries, me: null, total_jugadores: entries.length };
  }

  function history(user: sim_user, cursor: string | null) {
    const mine = matches.filter((m) => m.winner === user.id || m.loser === user.id).sort((a, b) => b.finished_at - a.finished_at);
    const start = cursor ? Number(cursor) : 0;
    if (!Number.isInteger(start) || start < 0) fail(400, 'invalid_cursor', 'El cursor de paginación no es válido.');
    const matches_page = mine.slice(start, start + page_size).map((m) => {
      const opponent = m.winner === user.id ? m.loser : m.winner;
      const shots = m.shots[user.id] ?? 0;
      const hits = m.hits[user.id] ?? 0;
      return {
        id: m.room,
        opponent_id: opponent,
        opponent_nickname: nickname_of(opponent) ?? 'rival',
        result: m.winner === user.id ? 'win' : 'loss',
        shots,
        hits,
        accuracy: shots === 0 ? 0 : Math.round((hits / shots) * 1000) / 10,
        finished_at: new Date(m.finished_at).toISOString(),
      };
    });
    return { matches: matches_page, next_cursor: start + page_size < mine.length ? String(start + page_size) : null };
  }

  function export_match(user: sim_user, id: string | null) {
    const m = matches.find((x) => x.room === id);
    if (!m || (m.winner !== user.id && m.loser !== user.id)) return fail(403, 'not_in_match', 'No participaste en esa partida.');
    const opponent = nickname_of(m.winner === user.id ? m.loser : m.winner) ?? 'rival';
    const md = [`# Partida online contra ${opponent}`, '', `- Resultado: ${m.winner === user.id ? 'Victoria' : 'Derrota'}`, `- Disparos: ${m.shots[user.id] ?? 0} (impactos ${m.hits[user.id] ?? 0})`, ''].join('\n');
    return { filename: `partida-online-${m.room}.md`, markdown: md };
  }

  /* ───────────── enrutador ───────────── */

  async function handle(token: string | null, method: http_method, full_path: string, body?: unknown): Promise<unknown> {
    const [path, query = ''] = full_path.split('?');
    const params = new URLSearchParams(query);
    const input = (body ?? {}) as Record<string, unknown>;
    const route = `${method} ${path}`;

    if (route === 'POST /api/auth/register') return register(input);
    if (route === 'POST /api/auth/login') return login(input);

    const user = require_user(token);

    // Auth con sesión
    if (route === 'POST /api/auth/change-password') {
      if (input.clave_actual !== user.clave) fail(401, 'credenciales_invalidas', 'Usuario o clave incorrectos');
      const nueva = String(input.clave_nueva ?? '');
      if (!validate_clave(nueva, user.usuario).ok) fail(400, 'clave_invalida', 'Clave no válida');
      user.clave = nueva;
      for (const [t, id] of sessions) if (id === user.id && t !== token) sessions.delete(t);
      return { ok: true };
    }
    if (route === 'POST /api/auth/logout-all') {
      for (const [t, id] of sessions) if (id === user.id) sessions.delete(t);
      return { ok: true };
    }
    if (route === 'DELETE /api/account') {
      if (normalize_usuario(String(input.usuario ?? '')) !== user.usuario) fail(400, 'confirmacion_invalida', 'El usuario escrito no coincide');
      if (input.clave_actual !== user.clave) fail(401, 'credenciales_invalidas', 'Usuario o clave incorrectos');
      for (const [t, id] of sessions) if (id === user.id) sessions.delete(t);
      users.splice(users.indexOf(user), 1);
      accounts.splice(accounts.findIndex((a) => a.user_id === user.id), 1);
      for (let i = friend_rows.length - 1; i >= 0; i -= 1) if (friend_rows[i].requester === user.id || friend_rows[i].addressee === user.id) friend_rows.splice(i, 1);
      friends_by_user.delete(user.id);
      artefactos_by_user.delete(user.id);
      return { ok: true };
    }

    // Amistades (rutas del contrato)
    if (path === '/api/friends' || path.startsWith('/api/friends/')) return friends_for(user).request(method, full_path, body);

    // Artefactos (tienda, inventario, saldo y bonificación simulados)
    if (path.startsWith('/api/artefactos/')) return artefactos_for(user).request(method, full_path, body);

    // Retos
    if (route === 'POST /api/rooms/challenge') {
      const friend_id = String(input.friend_id ?? '');
      if (!friend_id) fail(400, 'invalid_request', 'Indica el amigo al que retar.');
      if (friend_id === user.id || !are_friends(user.id, friend_id)) fail(403, 'not_friends', 'Solo puedes retar a amigos.');
      const rules = input.rules;
      if (rules !== undefined && rules !== 'clasica' && rules !== 'artefactos') fail(400, 'invalid_request', 'La regla de la sala no es válida.');
      const { code } = rooms.handle(as_room_user(user), 'POST', '/api/rooms', rules ? { rules } : {}) as { code: string };
      invited.set(code, { host: user.id, friend: friend_id });
      const list = inbox.get(friend_id) ?? [];
      list.push({ code, from_id: user.id, from_nickname: user.usuario, ...(rules === 'artefactos' ? { rules: 'artefactos' as const } : {}) });
      inbox.set(friend_id, list);
      return { code };
    }
    if (route === 'GET /api/sim/challenges') {
      const list = inbox.get(user.id) ?? [];
      inbox.set(user.id, []);
      return { challenges: list };
    }

    // Salas y chat
    if (path.startsWith('/api/rooms')) {
      if (route === 'GET /api/rooms/info') {
        const reserved = invited.get(String(params.get('code') ?? '').toUpperCase());
        if (reserved && user.id !== reserved.friend && user.id !== reserved.host) fail(404, 'room_not_found', 'No existe ninguna sala con ese código.');
      }
      if (route === 'POST /api/rooms/join') {
        const reserved = invited.get(String(input.code ?? '').toUpperCase());
        if (reserved && user.id !== reserved.friend && user.id !== reserved.host) fail(403, 'not_invited', 'Esta sala es solo para el jugador invitado.');
      }
      const result = rooms.handle(as_room_user(user), method, full_path, body);
      if (route === 'POST /api/rooms') return result;
      if (route === 'POST /api/rooms/shoot' && (result as { game_over?: boolean }).game_over) record_match(String(input.code).toUpperCase(), user);
      return result;
    }

    // Ranking e historial
    if (route === 'GET /api/ranking') return ranking(user);
    if (route === 'GET /api/historia/ranking') return ranking_global();
    if (route === 'GET /api/matches') return history(user, params.get('cursor'));
    if (route === 'GET /api/matches/export') return export_match(user, params.get('id'));

    // Presencia simulada (el real usa canales de Supabase Realtime `presence:user:<id>`)
    if (route === 'POST /api/sim/presence') {
      presence.set(user.id, { status: input.status as presence_status, at: now() });
      return { ok: true };
    }
    if (route === 'DELETE /api/sim/presence') {
      presence.delete(user.id);
      return { ok: true };
    }
    if (route === 'GET /api/sim/presence') {
      const statuses: Record<string, presence_status> = {};
      for (const id of friend_ids_of(user.id)) {
        const p = presence.get(id);
        if (p && now() - p.at < presence_ttl_ms) statuses[id] = p.status;
      }
      return { statuses };
    }

    return fail(404, 'not_found', 'Ruta desconocida.');
  }

  return {
    handle,
    transport() {
      return {
        async request<T>(method: http_method, path: string, body?: unknown): Promise<T> {
          await Promise.resolve();
          return (await handle(get_access_token(), method, path, body)) as T;
        },
      };
    },
    rooms,
    seed_user(usuario, clave) {
      return add_user(normalize_usuario(usuario), clave).id;
    },
    artefactos_de(usuario) {
      const u = users.find((x) => x.usuario === normalize_usuario(usuario));
      return u ? artefactos_for(u) : null;
    },
    user_id_of: (usuario) => users.find((u) => u.usuario === normalize_usuario(usuario))?.id ?? null,
  };
}
