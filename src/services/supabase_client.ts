import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cliente: SupabaseClient | null | undefined;

/** Crea el cliente público (URL + clave anónima). Devuelve `null` si faltan variables: el modo online queda oculto. */
export function crear_cliente_supabase(url?: string, clave_anonima?: string): SupabaseClient | null {
  if (!url || !clave_anonima) return null;
  return createClient(url, clave_anonima);
}

export function supabase_configurado(): boolean {
  const env = import.meta.env ?? {};
  return Boolean(env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY);
}

/** Cliente único de la aplicación, o `null` sin configuración (el juego local no cambia). */
export function obtener_supabase(): SupabaseClient | null {
  if (cliente === undefined) {
    const env = import.meta.env ?? {};
    cliente = crear_cliente_supabase(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY);
  }
  return cliente;
}
