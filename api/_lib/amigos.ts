import { createClient } from '@supabase/supabase-js';
import { ApiError } from './errores.js';

/** Resultado mínimo de una RPC (compatible con supabase-js). */
export interface rpc_resultado {
  data: unknown;
  error: { message: string } | null;
}

/** Cliente inyectable: en producción es supabase-js con el JWT del usuario; en pruebas, un doble. */
export interface cliente_rpc {
  rpc(nombre: string, args?: Record<string, unknown>): PromiseLike<rpc_resultado>;
}

export type fabrica_cliente = (jwt: string) => cliente_rpc;

/** Errores estables de las RPC (`raise exception '<código>'`) → HTTP + mensaje en español. */
const errores_sql: Record<string, { estado: number; mensaje: string }> = {
  self_request: { estado: 400, mensaje: 'No puedes agregarte a ti mismo' },
  not_found: { estado: 404, mensaje: 'No encontramos a ese jugador' },
  already_friends: { estado: 409, mensaje: 'Ya son amigos' },
  already_pending: { estado: 409, mensaje: 'Ya hay una solicitud pendiente con esa persona' },
  too_many_pending: { estado: 429, mensaje: 'Tienes demasiadas solicitudes pendientes' },
  user_blocked: { estado: 409, mensaje: 'Bloqueaste a esa persona; desbloquéala primero' },
  request_not_found: { estado: 404, mensaje: 'La solicitud no existe o no puedes gestionarla' },
  friendship_not_found: { estado: 404, mensaje: 'Esa persona no está en tu lista de amigos' },
  profile_required: { estado: 403, mensaje: 'Crea tu perfil antes de usar amigos' },
  unauthenticated: { estado: 401, mensaje: 'Inicia sesión para continuar' },
};

export const codigos_amigos = Object.keys(errores_sql);

/** Cliente real con la anon key y el JWT del usuario: las RPC ven `auth.uid()` y RLS se aplica. */
export function crear_cliente_usuario(jwt: string, env: Record<string, string | undefined> = process.env): cliente_rpc {
  const url = env.SUPABASE_URL ?? env.VITE_SUPABASE_URL;
  const anon = env.SUPABASE_ANON_KEY ?? env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anon) throw new ApiError('config_error', 'Falta configuración del servidor: SUPABASE_URL, SUPABASE_ANON_KEY.');
  return createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  }) as unknown as cliente_rpc;
}

async function llamar(db: cliente_rpc, nombre: string, args?: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await db.rpc(nombre, args);
  if (!error) return data;
  const conocido = errores_sql[error.message.trim()];
  if (conocido) throw new ApiError(error.message.trim(), conocido.mensaje, conocido.estado);
  throw new ApiError('internal_error', 'Error interno del servidor.');
}

export interface persona {
  user_id: string;
  nickname: string;
  general_seed: string;
}
export interface solicitud {
  id: string;
  user: persona;
}
export interface resumen_amigos {
  my_code: string;
  my_nickname: string;
  friends: persona[];
  incoming: solicitud[];
  outgoing: solicitud[];
  blocked: persona[];
}

interface fila_lista {
  friendship_id: string;
  direction: 'friend' | 'incoming' | 'outgoing' | 'blocked';
  user_id: string;
  nickname: string;
  general_seed: string;
}

export function crear_servicio_amigos(db: cliente_rpc) {
  return {
    async resumen(): Promise<resumen_amigos> {
      const [tarjeta, filas] = await Promise.all([llamar(db, 'my_friend_card'), llamar(db, 'list_friendships')]);
      const t = tarjeta as { nickname: string; friend_code: string };
      const salida: resumen_amigos = { my_code: t.friend_code, my_nickname: t.nickname, friends: [], incoming: [], outgoing: [], blocked: [] };
      for (const f of (filas ?? []) as fila_lista[]) {
        const p: persona = { user_id: f.user_id, nickname: f.nickname, general_seed: f.general_seed };
        if (f.direction === 'friend') salida.friends.push(p);
        else if (f.direction === 'blocked') salida.blocked.push(p);
        else salida[f.direction].push({ id: f.friendship_id, user: p });
      }
      return salida;
    },
    async invitacion(codigo: string) {
      const r = (await llamar(db, 'lookup_invite', { code_or_nickname: codigo })) as { nickname: string; friend_code: string; general_seed: string; is_self: boolean };
      return { code: r.friend_code, nickname: r.nickname, general_seed: r.general_seed, is_self: r.is_self };
    },
    async solicitar(objetivo: string) {
      const r = (await llamar(db, 'send_friend_request', { code_or_nickname: objetivo })) as { friendship_id: string; status: 'pending' | 'accepted' };
      return { result: r.status === 'accepted' ? ('accepted' as const) : ('sent' as const), id: r.friendship_id };
    },
    async responder(id: string, aceptar: boolean) {
      await llamar(db, 'respond_friend_request', { request_id: id, accept: aceptar });
      return { ok: true };
    },
    async cancelar(id: string) {
      await llamar(db, 'cancel_friend_request', { request_id: id });
      return { ok: true };
    },
    async eliminar(user_id: string) {
      await llamar(db, 'remove_friend', { user_id });
      return { ok: true };
    },
    async bloquear(user_id: string) {
      await llamar(db, 'block_user', { user_id });
      return { ok: true };
    },
    async desbloquear(user_id: string) {
      await llamar(db, 'unblock_user', { user_id });
      return { ok: true };
    },
  };
}
