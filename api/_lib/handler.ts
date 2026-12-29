import { verificar_jwt_async } from './auth.js';
import { ApiError, serializar_error } from './errores.js';
import { con_traza, reportar_error } from './sentry.js';

export type metodo_http = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface peticion_api {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
  /** Cuerpo sin interpretar (texto exacto recibido): lo rellena el envoltorio de `api/artefactos` para verificar firmas de webhooks. */
  rawBody?: string;
}

export interface respuesta_api {
  status(codigo: number): respuesta_api;
  json(cuerpo: unknown): unknown;
  setHeader(nombre: string, valor: string): unknown;
}

export interface contexto_api {
  /** Id del usuario sacado del JWT. Es la única fuente de identidad. */
  user_id: string;
  req: peticion_api;
  body: unknown;
  query: Record<string, string | string[] | undefined>;
}

/** Permite devolver un estado distinto de 200. */
export class ConEstado {
  constructor(readonly estado: number, readonly cuerpo: unknown) {}
}

export interface opciones_handler {
  metodos: metodo_http[];
  /** Por defecto true: exige JWT de Supabase. */
  autenticar?: boolean;
  ejecutar(ctx: contexto_api): Promise<unknown>;
}

/** Envoltorio común: método, autenticación, errores con formato estable y reporte a Sentry. */
export function crear_handler(opciones: opciones_handler) {
  return async function handler(req: peticion_api, res: respuesta_api): Promise<void> {
    let user_id: string | undefined;
    try {
      const metodo = (req.method ?? 'GET').toUpperCase();
      if (!opciones.metodos.includes(metodo as metodo_http)) {
        res.setHeader('Allow', opciones.metodos.join(', '));
        throw new ApiError('method_not_allowed', 'Método HTTP no permitido.');
      }
      if (opciones.autenticar !== false) {
        user_id = (await verificar_jwt_async(req.headers.authorization)).user_id;
      }
      // En Vercel `req.body` es un getter que lanza si el JSON es inválido (truncado, NaN, Infinity, binario): es 400, no 500.
      let body: unknown;
      try {
        body = req.body;
      } catch {
        throw new ApiError('invalid_request', 'Cuerpo no válido.');
      }
      const resultado = await con_traza(req.headers, `${metodo} api`, () =>
        opciones.ejecutar({ user_id: user_id ?? '', req, body, query: req.query ?? {} }),
      );
      if (resultado instanceof ConEstado) res.status(resultado.estado).json(resultado.cuerpo);
      else res.status(200).json(resultado ?? { ok: true });
    } catch (error) {
      const conocido = error instanceof ApiError ? error : null;
      // Los apagados por configuración (recargas, tasa) son esperados: no se reportan.
      const esperado = conocido?.code === 'recargas_no_disponibles' || conocido?.code === 'tasa_no_disponible';
      if (!esperado && (!conocido || conocido.estado >= 500)) await reportar_error(error, user_id).catch(() => undefined);
      const final = conocido ?? new ApiError('internal_error', 'Error interno del servidor.');
      res.status(final.estado).json(serializar_error(final));
    }
  };
}
