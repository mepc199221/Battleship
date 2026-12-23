import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { ApiError } from './errores.js';

const variables_requeridas = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'] as const;

let cliente_en_cache: SupabaseClient | null = null;

/**
 * Cliente con la service role: salta RLS. Solo para uso dentro de `api/`; nunca importar desde `src/`.
 * Si falta una variable lanza `config_error` nombrando solo la variable (jamás su valor).
 */
export function crear_cliente_admin(env: Record<string, string | undefined> = process.env): SupabaseClient {
  const faltan = variables_requeridas.filter((v) => !env[v]);
  if (faltan.length) throw new ApiError('config_error', `Falta configuración del servidor: ${faltan.join(', ')}.`);
  return createClient(env.SUPABASE_URL as string, env.SUPABASE_SERVICE_ROLE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function cliente_admin(): SupabaseClient {
  cliente_en_cache ??= crear_cliente_admin();
  return cliente_en_cache;
}
