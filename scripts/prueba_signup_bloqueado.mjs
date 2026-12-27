// Tarea 1.2 de online-auth-perfil: con el alta pública desactivada, supabase.auth.signUp con la clave
// anónima debe fallar y no crear cuenta. SOLO contra QA. Variables: VITE_SUPABASE_URL (o SUPABASE_URL) y VITE_SUPABASE_ANON_KEY.
import { createClient } from '@supabase/supabase-js';

const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const anon = process.env.VITE_SUPABASE_ANON_KEY;
if (!url || !anon) {
  console.error('Faltan VITE_SUPABASE_URL (o SUPABASE_URL) y VITE_SUPABASE_ANON_KEY.');
  process.exit(1);
}
const cliente = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
const { data, error } = await cliente.auth.signUp({ email: `intruso_${Date.now()}@jugadores.interno`, password: `X-${Math.random().toString(36).slice(2)}-clave` });
if (error && !data.session) {
  console.log(`OK: el registro directo fue rechazado (${error.code ?? error.status}).`);
} else {
  console.error('FALLO: signUp con la clave anónima NO fue rechazado. Desactiva el alta pública y borra el usuario creado.');
  process.exit(1);
}
