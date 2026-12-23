import { api_error, get_access_token, type http_method, type http_transport } from '../http';
import { rate_limit_error } from './errors';
import { normalize_usuario, validate_clave, validate_usuario } from './validation';
import type { player_profile } from './types';

/**
 * Doble de la API de autenticación para desarrollo y pruebas sin backend.
 * Implementa `http_transport`: se inyecta con `set_transport(...)` o con la prop `transport` de `AuthProvider`.
 * Lee el token con `get_access_token()` igual que lo haría el servidor con el encabezado `Authorization`.
 */
interface mock_user {
  usuario: string;
  clave: string;
  friend_code: string;
  general_seed: string;
}

interface mock_db {
  users: mock_user[];
  sessions: Record<string, string>; // access_token → usuario
  failed: Record<string, number>;
  locked_until: Record<string, number>;
}

export interface mock_auth_options {
  /** Latencia simulada en ms (por defecto 120). */
  latency_ms?: number;
  /** Si se da una clave, la base sobrevive a recargas (localStorage). */
  persist_key?: string;
  /** Token de Turnstile aceptado; cualquier otro (o ninguno) da `antibot_invalido`. Por defecto acepta cualquier texto no vacío. */
  accepted_turnstile?: string;
  /** Fallos seguidos antes de bloquear (3 en el contrato). */
  max_failures?: number;
  now?: () => number;
}

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function random_code(len: number): string {
  let out = '';
  for (let i = 0; i < len; i += 1) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return out;
}

export class mock_auth_api implements http_transport {
  /** Registro de llamadas para las pruebas: `método ruta`. */
  public readonly calls: string[] = [];
  /** Último cuerpo recibido por ruta (para comprobar qué se envía). */
  public readonly last_body: Record<string, unknown> = {};
  private db: mock_db = { users: [], sessions: {}, failed: {}, locked_until: {} };
  private counter = 0;
  private readonly options: Required<Pick<mock_auth_options, 'latency_ms' | 'max_failures'>> & mock_auth_options;

  constructor(options: mock_auth_options = {}) {
    this.options = { latency_ms: 120, max_failures: 3, ...options };
    this.load();
  }

  /** Crea una cuenta directamente (atajo de pruebas). */
  seed_user(usuario: string, clave: string, general_seed = usuario): void {
    this.db.users.push({ usuario: normalize_usuario(usuario), clave, friend_code: random_code(8), general_seed });
    this.save();
  }

  user_exists(usuario: string): boolean {
    return this.db.users.some((u) => u.usuario === normalize_usuario(usuario));
  }

  active_sessions(): number {
    return Object.keys(this.db.sessions).length;
  }

  async request<T>(method: http_method, path: string, body?: unknown): Promise<T> {
    this.calls.push(`${method} ${path}`);
    this.last_body[`${method} ${path}`] = body;
    if (this.options.latency_ms > 0) await new Promise((r) => setTimeout(r, this.options.latency_ms));
    this.load();
    try {
      return this.route(method, path, (body ?? {}) as Record<string, unknown>) as T;
    } finally {
      this.save(); // también tras un error: los intentos fallidos deben persistir
    }
  }

  private now(): number {
    return (this.options.now ?? Date.now)();
  }

  private route(method: http_method, path: string, body: Record<string, unknown>): unknown {
    if (method === 'POST' && path === '/api/auth/register') return this.register(body);
    if (method === 'POST' && path === '/api/auth/login') return this.login(body);
    const user = this.current_user();
    if (method === 'GET' && path === '/api/profile') return this.profile_of(this.require(user));
    if (method === 'POST' && path === '/api/profile/general') {
      const u = this.require(user);
      const seed = typeof body.general_seed === 'string' ? body.general_seed.trim() : '';
      if (seed.length < 1 || seed.length > 40) throw new api_error('semilla_invalida', 'Semilla no válida', 400);
      u.general_seed = seed;
      return this.profile_of(u);
    }
    if (method === 'POST' && path === '/api/auth/change-password') return this.change_password(this.require(user), body);
    if (method === 'POST' && path === '/api/auth/logout-all') {
      const u = this.require(user);
      for (const [token, name] of Object.entries(this.db.sessions)) if (name === u.usuario) delete this.db.sessions[token];
      return {};
    }
    if (method === 'DELETE' && path === '/api/account') return this.delete_account(this.require(user), body);
    throw new api_error('not_found', 'Ruta no encontrada', 404);
  }

  private current_user(): mock_user | null {
    const token = get_access_token();
    const name = token ? this.db.sessions[token] : undefined;
    return this.db.users.find((u) => u.usuario === name) ?? null;
  }

  private require(user: mock_user | null): mock_user {
    if (!user) throw new api_error('unauthenticated', 'Necesitas iniciar sesión.', 401);
    return user;
  }

  private profile_of(u: mock_user): player_profile {
    return { usuario: u.usuario, friend_code: u.friend_code, general_seed: u.general_seed, gmail_enmascarado: null };
  }

  private open_session(u: mock_user) {
    this.counter += 1;
    const access_token = `mock-at-${u.usuario}-${this.now()}-${this.counter}`;
    this.db.sessions[access_token] = u.usuario;
    return { access_token, refresh_token: `mock-rt-${u.usuario}-${this.counter}` };
  }

  private register(body: Record<string, unknown>) {
    const usuario = normalize_usuario(String(body.usuario ?? ''));
    const clave = String(body.clave ?? '');
    const token = typeof body.turnstile_token === 'string' ? body.turnstile_token : '';
    if (!token || (this.options.accepted_turnstile && token !== this.options.accepted_turnstile)) {
      throw new api_error('antibot_invalido', 'Verificación anti-bots inválida', 400);
    }
    if (!validate_usuario(usuario).ok) throw new api_error('usuario_invalido', 'Usuario no válido', 400);
    if (!validate_clave(clave, usuario).ok) throw new api_error('clave_invalida', 'Clave no válida', 400);
    if (this.user_exists(usuario)) throw new api_error('usuario_en_uso', 'Ese usuario ya está en uso', 409);
    const u: mock_user = { usuario, clave, friend_code: random_code(8), general_seed: usuario };
    this.db.users.push(u);
    return this.open_session(u);
  }

  private login(body: Record<string, unknown>) {
    const usuario = normalize_usuario(String(body.usuario ?? ''));
    const clave = String(body.clave ?? '');
    const wait = Math.ceil(((this.db.locked_until[usuario] ?? 0) - this.now()) / 1000);
    if (wait > 0) throw new rate_limit_error(`Demasiados intentos. Reintenta en ${wait} s.`, wait);
    const u = this.db.users.find((x) => x.usuario === usuario);
    if (!u || u.clave !== clave) {
      const failed = (this.db.failed[usuario] ?? 0) + 1;
      this.db.failed[usuario] = failed;
      if (failed >= this.options.max_failures) {
        const seconds = Math.min(2 ** failed, 900);
        this.db.locked_until[usuario] = this.now() + seconds * 1000;
      }
      // Mismo código y texto para usuario inexistente y clave incorrecta.
      throw new api_error('credenciales_invalidas', 'Usuario o clave incorrectos', 401);
    }
    delete this.db.failed[usuario];
    delete this.db.locked_until[usuario];
    return this.open_session(u);
  }

  private change_password(u: mock_user, body: Record<string, unknown>) {
    if (body.clave_actual !== u.clave) throw new api_error('credenciales_invalidas', 'Usuario o clave incorrectos', 401);
    const nueva = String(body.clave_nueva ?? '');
    if (!validate_clave(nueva, u.usuario).ok) throw new api_error('clave_invalida', 'Clave no válida', 400);
    u.clave = nueva;
    // Cierra las demás sesiones y conserva la actual.
    const current = get_access_token();
    for (const [token, name] of Object.entries(this.db.sessions)) if (name === u.usuario && token !== current) delete this.db.sessions[token];
    return {};
  }

  private delete_account(u: mock_user, body: Record<string, unknown>) {
    if (normalize_usuario(String(body.usuario ?? '')) !== u.usuario) throw new api_error('confirmacion_invalida', 'Confirmación no válida', 400);
    if (body.clave_actual !== u.clave) throw new api_error('credenciales_invalidas', 'Usuario o clave incorrectos', 401);
    this.db.users = this.db.users.filter((x) => x !== u);
    for (const [token, name] of Object.entries(this.db.sessions)) if (name === u.usuario) delete this.db.sessions[token];
    return {};
  }

  private load(): void {
    const key = this.options.persist_key;
    if (!key || typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) this.db = JSON.parse(raw) as mock_db;
    } catch {
      /* base corrupta: se conserva la de memoria */
    }
  }

  private save(): void {
    const key = this.options.persist_key;
    if (!key || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(key, JSON.stringify(this.db));
    } catch {
      /* sin almacenamiento: solo memoria */
    }
  }
}
