import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { ApiError } from './errores.js';
import { cliente_admin } from './supabase_admin.js';
import { verificar_turnstile } from './turnstile.js';
import { dominio_correo_por_defecto } from './auth_usuario.js';
import type { almacen_intentos, registro_intentos } from './limite_intentos.js';
import type { cliente_auth, dependencias_auth } from './auth_servicio.js';

/** Implementación real de `cliente_auth` sobre supabase-js. No se usa en pruebas (allí hay dobles). */
export function crear_cliente_auth(admin: SupabaseClient, anonimo: () => SupabaseClient): cliente_auth {
  return {
    async iniciar_sesion(correo, clave) {
      const { data, error } = await anonimo().auth.signInWithPassword({ email: correo, password: clave });
      if (error || !data.session) return null;
      return { access_token: data.session.access_token, refresh_token: data.session.refresh_token };
    },
    async renovar_sesion(refresh_token) {
      const { data, error } = await anonimo().auth.refreshSession({ refresh_token });
      if (error || !data.session) return null;
      return { access_token: data.session.access_token, refresh_token: data.session.refresh_token };
    },
    async crear_usuario(correo, clave, usuario) {
      const { data, error } = await admin.auth.admin.createUser({
        email: correo,
        password: clave,
        email_confirm: true,
        user_metadata: { usuario },
      });
      if (error) {
        if (error.code === 'email_exists' || error.status === 422) return 'duplicado';
        throw new ApiError('internal_error', 'No se pudo crear la cuenta.');
      }
      return { user_id: data.user.id };
    },
    async correo_de(user_id) {
      const { data, error } = await admin.auth.admin.getUserById(user_id);
      return error || !data.user?.email ? null : data.user.email;
    },
    async actualizar_clave(user_id, clave) {
      const { error } = await admin.auth.admin.updateUserById(user_id, { password: clave });
      if (error) throw new ApiError('internal_error', 'No se pudo cambiar la clave.');
    },
    async cerrar_sesiones(jwt, alcance) {
      const { error } = await admin.auth.admin.signOut(jwt, alcance);
      if (error) throw new ApiError('internal_error', 'No se pudieron cerrar las sesiones.');
    },
    async borrar_usuario(user_id) {
      const { error } = await admin.auth.admin.deleteUser(user_id);
      if (error) throw new ApiError('internal_error', 'No se pudo borrar la cuenta.');
    },
  };
}

interface fila_intentos {
  key: string;
  kind: registro_intentos['kind'];
  failed: number;
  locked_until: string | null;
  updated_at: string;
}

/** Almacén sobre la tabla `auth_attempts` (solo accesible con la clave de servicio). */
export function crear_almacen_supabase(admin: SupabaseClient): almacen_intentos {
  return {
    async obtener(key) {
      const { data, error } = await admin.from('auth_attempts').select('key, kind, failed, locked_until, updated_at').eq('key', key).maybeSingle();
      if (error) throw new ApiError('internal_error', 'Error interno del servidor.');
      const f = data as fila_intentos | null;
      if (!f) return null;
      return {
        key: f.key,
        kind: f.kind,
        failed: f.failed,
        locked_until: f.locked_until ? Date.parse(f.locked_until) : null,
        updated_at: Date.parse(f.updated_at),
      };
    },
    async guardar(r) {
      const { error } = await admin.from('auth_attempts').upsert({
        key: r.key,
        kind: r.kind,
        failed: r.failed,
        locked_until: r.locked_until === null ? null : new Date(r.locked_until).toISOString(),
        updated_at: new Date(r.updated_at).toISOString(),
      });
      if (error) throw new ApiError('internal_error', 'Error interno del servidor.');
    },
  };
}

let anonimo_en_cache: SupabaseClient | null = null;
function cliente_anonimo(): SupabaseClient {
  if (anonimo_en_cache) return anonimo_en_cache;
  const url = process.env.SUPABASE_URL;
  const clave = process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !clave) throw new ApiError('config_error', 'Falta configuración del servidor: SUPABASE_URL, VITE_SUPABASE_ANON_KEY.');
  anonimo_en_cache = createClient(url, clave, { auth: { persistSession: false, autoRefreshToken: false } });
  return anonimo_en_cache;
}

/** Dependencias de producción: variables de entorno, Supabase real y Turnstile real. */
export function dependencias_reales(): dependencias_auth {
  const sal = process.env.AUTH_IP_SALT;
  if (!sal) throw new ApiError('config_error', 'Falta configuración del servidor: AUTH_IP_SALT.');
  const admin = cliente_admin();
  return {
    auth: crear_cliente_auth(admin, cliente_anonimo),
    almacen: crear_almacen_supabase(admin),
    verificar_antibot: (token, ip) => verificar_turnstile(token, { ip: ip === 'desconocida' ? undefined : ip }),
    ahora: () => Date.now(),
    sal_ip: sal,
    dominio: process.env.AUTH_EMAIL_DOMAIN || dominio_correo_por_defecto,
  };
}
