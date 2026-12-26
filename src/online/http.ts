/**
 * Cliente HTTP compartido del modo online. Todas las pantallas lo usan para hablar con `api/`.
 * Contrato: docs/online/CONTRATOS.md. Errores estables: `{ error: { code, message } }`.
 */
export interface api_error_body {
  /** `retry_after_s` (chat y salas) o `reintentar_en` (auth, en segundos) acompañan a los 429. */
  error: { code: string; message: string; retry_after_s?: number; reintentar_en?: number };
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
  const base = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
  return base.replace(/\/$/, '');
}

export const fetch_transport: http_transport = {
  async request<T>(method: http_method, path: string, body?: unknown): Promise<T> {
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
      const wait = error?.retry_after_s ?? error?.reintentar_en;
      throw new api_error(error?.code ?? 'unknown_error', error?.message ?? 'Error inesperado', response.status, typeof wait === 'number' ? wait : undefined);
    }
    return data as T;
  },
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
