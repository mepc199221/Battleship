/**
 * Cliente HTTP compartido del modo online. Todas las pantallas lo usan para hablar con `api/`.
 * Contrato: docs/online/CONTRATOS.md. Errores estables: `{ error: { code, message } }`.
 */
import { access_token_guardado, cerrar_sesion_caducada, hay_sesion_guardada, jwt_caducado, renovar_sesion } from './auth/renovar';

export interface api_error_body {
  /** `retry_after_s` (chat y salas) o `reintentar_en` (auth, en segundos) acompañan a los 429. */
  error: {
    code: string;
    message: string;
    retry_after_s?: number;
    reintentar_en?: number;
  };
}

export class api_error extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
    /** Segundos de espera de un 429 (`retry_after_s` del servidor o `reintentar_en` de auth). */
    public readonly retry_after_s?: number,
  ) {
    super(message);
    this.name = 'api_error';
  }
}

export type http_method = 'GET' | 'POST' | 'DELETE';

/** Transporte inyectable: en producción usa `fetch`, en pruebas y desarrollo sin backend se reemplaza por un doble. */
export interface http_transport {
  request<T>(method: http_method, path: string, body?: unknown): Promise<T>;
}

let access_token: string | null = null;

export function set_access_token(token: string | null): void {
  access_token = token;
}

export function get_access_token(): string | null {
  return access_token;
}

export function api_base_url(): string {
  const base = (import.meta.env?.VITE_API_BASE_URL as string | undefined) ?? '';
  return base.replace(/\/$/, '');
}

/** Rutas donde un 401 no significa «token caducado» (credenciales, alta o la propia renovación). */
const sin_renovacion = ['/api/auth/login', '/api/auth/register', '/api/auth/refresh'];
/** Códigos de 401 que sí son de sesión: `credenciales_invalidas` (clave actual mal escrita) no lo es. */
const codigos_sesion = ['unauthenticated', 'invalid_token', 'unknown_error'];

/**
 * Renueva la sesión (single-flight). `true` si hay token nuevo en memoria; `false` si no. Si el servidor rechaza el
 * refresh token se borra la sesión y se emite `ba:sesion-caducada`; ante un fallo transitorio se conserva.
 */
async function renovar(): Promise<boolean> {
  const r = await renovar_sesion(api_base_url());
  if (r.resultado === 'ok') {
    access_token = r.access_token;
    return true;
  }
  if (r.resultado === 'invalida') {
    access_token = null;
    cerrar_sesion_caducada();
  }
  return false;
}

/**
 * Al cargar la app: si la sesión guardada trae un access token claramente caducado, se renueva ya (así la portada
 * refleja la realidad antes de la primera llamada). Sin sesión o con token vigente no hace nada.
 */
export async function renovar_si_caducada(): Promise<void> {
  const guardado = access_token_guardado();
  if (guardado && jwt_caducado(guardado)) await renovar();
}

async function pedir<T>(method: http_method, path: string, body: unknown, ya_renovado: boolean): Promise<T> {
  const renovable = !sin_renovacion.includes(path) && hay_sesion_guardada();
  // Proactivo: el access token ya caducó (se lee solo su `exp`): se renueva antes de la primera llamada.
  if (!ya_renovado && renovable && access_token && jwt_caducado(access_token)) {
    if (await renovar()) ya_renovado = true;
  }
  const usado = access_token;
  const response = await fetch(`${api_base_url()}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(access_token ? { Authorization: `Bearer ${access_token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data: unknown;
  try {
    data = text ? (JSON.parse(text) as unknown) : undefined;
  } catch {
    data = undefined; // cuerpo que no es JSON (p. ej. 502 de la plataforma): se informa por el estado
  }
  if (!response.ok) {
    const error = (data as api_error_body | undefined)?.error;
    // 401 de sesión: una sola renovación y un solo reintento (seguro: el servidor rechazó antes de procesar nada).
    if (response.status === 401 && !ya_renovado && renovable && codigos_sesion.includes(error?.code ?? 'unknown_error')) {
      // Si otra llamada ya renovó mientras esta volaba, basta reintentar con el token nuevo (no se gasta otro refresh token).
      if ((access_token && access_token !== usado) || (await renovar())) return pedir<T>(method, path, body, true);
    }
    const wait = error?.retry_after_s ?? error?.reintentar_en;
    throw new api_error(error?.code ?? 'unknown_error', error?.message ?? 'Error inesperado', response.status, typeof wait === 'number' ? wait : undefined);
  }
  return data as T;
}

export const fetch_transport: http_transport = {
  request: <T>(method: http_method, path: string, body?: unknown) => pedir<T>(method, path, body, false),
};

let transport: http_transport = fetch_transport;

/** Sustituye el transporte (dobles de prueba o servidor simulado). Devuelve el anterior. */
export function set_transport(next: http_transport): http_transport {
  const previous = transport;
  transport = next;
  return previous;
}

export const api = {
  get: <T>(path: string) => transport.request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => transport.request<T>('POST', path, body ?? {}),
  delete: <T>(path: string, body?: unknown) => transport.request<T>('DELETE', path, body),
};
