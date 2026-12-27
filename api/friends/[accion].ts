import { crear_cliente_usuario, crear_servicio_amigos, type fabrica_cliente } from '../_lib/amigos.js';
import { ApiError } from '../_lib/errores.js';
import { crear_handler, type contexto_api, type metodo_http } from '../_lib/handler.js';

/**
 * Un solo archivo para todas las rutas /api/friends/* (el plan gratuito de Vercel limita el número de funciones).
 * `/api/friends` se reescribe a `/api/friends/list` en vercel.json. La identidad sale del JWT; las RPC la reciben por auth.uid().
 */
let fabrica: fabrica_cliente = (jwt) => crear_cliente_usuario(jwt);

/** Solo para pruebas: sustituye el cliente Supabase por un doble. Devuelve la fábrica anterior. */
export function fijar_fabrica_cliente(nueva: fabrica_cliente): fabrica_cliente {
  const anterior = fabrica;
  fabrica = nueva;
  return anterior;
}

const regex_uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function objeto(cuerpo: unknown): Record<string, unknown> {
  if (cuerpo === null || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) throw new ApiError('invalid_request', 'Cuerpo de la petición no válido.');
  return cuerpo as Record<string, unknown>;
}
function texto(valor: unknown, campo: string): string {
  if (typeof valor !== 'string' || !valor.trim() || valor.length > 200) throw new ApiError('invalid_request', `Campo no válido: ${campo}.`);
  return valor.trim();
}
function uuid(valor: unknown, campo: string): string {
  if (typeof valor !== 'string' || !regex_uuid.test(valor)) throw new ApiError('invalid_request', `Campo no válido: ${campo}.`);
  return valor;
}

type servicio = ReturnType<typeof crear_servicio_amigos>;
const acciones: Record<string, { metodo: metodo_http; ejecutar(s: servicio, ctx: contexto_api): Promise<unknown> }> = {
  list: { metodo: 'GET', ejecutar: (s) => s.resumen() },
  invite: {
    metodo: 'GET',
    ejecutar: (s, ctx) => s.invitacion(texto(Array.isArray(ctx.query.code) ? ctx.query.code[0] : ctx.query.code, 'code')),
  },
  request: { metodo: 'POST', ejecutar: (s, ctx) => s.solicitar(texto(objeto(ctx.body).target, 'target')) },
  respond: {
    metodo: 'POST',
    ejecutar: (s, ctx) => {
      const b = objeto(ctx.body);
      if (typeof b.accept !== 'boolean') throw new ApiError('invalid_request', 'Campo no válido: accept.');
      return s.responder(uuid(b.id, 'id'), b.accept);
    },
  },
  cancel: { metodo: 'POST', ejecutar: (s, ctx) => s.cancelar(uuid(objeto(ctx.body).id, 'id')) },
  remove: { metodo: 'POST', ejecutar: (s, ctx) => s.eliminar(uuid(objeto(ctx.body).user_id, 'user_id')) },
  block: { metodo: 'POST', ejecutar: (s, ctx) => s.bloquear(uuid(objeto(ctx.body).user_id, 'user_id')) },
  unblock: { metodo: 'POST', ejecutar: (s, ctx) => s.desbloquear(uuid(objeto(ctx.body).user_id, 'user_id')) },
};

export default crear_handler({
  metodos: ['GET', 'POST'],
  async ejecutar(ctx) {
    const nombre = Array.isArray(ctx.query.accion) ? ctx.query.accion[0] : ctx.query.accion;
    const accion = nombre && Object.hasOwn(acciones, nombre) ? acciones[nombre] : undefined;
    if (!accion) throw new ApiError('not_found', 'Ruta no encontrada.', 404);
    if ((ctx.req.method ?? 'GET').toUpperCase() !== accion.metodo) throw new ApiError('method_not_allowed', 'Método HTTP no permitido.');
    const cabecera = ctx.req.headers.authorization;
    const jwt = /^Bearer\s+(\S+)$/i.exec(String(Array.isArray(cabecera) ? cabecera[0] : cabecera).trim())?.[1] ?? '';
    return accion.ejecutar(crear_servicio_amigos(fabrica(jwt)), ctx);
  },
});
