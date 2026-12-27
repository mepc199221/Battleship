import { ApiError, serializar_error } from './errores.js';
import type { peticion_api, respuesta_api } from './handler.js';

type handler_api = (req: peticion_api, res: respuesta_api) => Promise<void>;

/**
 * Una sola función serverless para varias rutas (ahorra cupo de Vercel): elige el handler por
 * `req.query.accion` (parámetro de `[accion].ts`). Cada handler hace su propia autenticación.
 */
export function despachar(tabla: Record<string, handler_api>): handler_api {
  return async (req, res) => {
    const nombre = Array.isArray(req.query?.accion) ? req.query?.accion[0] : req.query?.accion;
    const handler = nombre && Object.hasOwn(tabla, nombre) ? tabla[nombre] : undefined;
    if (!handler) {
      res.status(404).json(serializar_error(new ApiError('not_found', 'Ruta no encontrada.', 404)));
      return;
    }
    await handler(req, res);
  };
}
