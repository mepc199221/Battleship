// Prototipo del día 1 (tarea 1.1 de online-auth-perfil): ¿acepta Supabase el correo técnico
// <usuario>@jugadores.interno? Crea un usuario con auth.admin.createUser y entra con signInWithPassword.
// SOLO contra el proyecto QA. Variables: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, VITE_SUPABASE_ANON_KEY
// y, opcional, AUTH_EMAIL_DOMAIN. Imprime resultados sin mostrar claves. Limpia el usuario al terminar.
import { createClient } from '@supabase/supabase-js';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, VITE_SUPABASE_ANON_KEY } = process.env;
const dominio = process.env.AUTH_EMAIL_DOMAIN || 'jugadores.interno';
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !VITE_SUPABASE_ANON_KEY) {
  console.error('Faltan SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY o VITE_SUPABASE_ANON_KEY (usa las del proyecto QA).');
  process.exit(1);
}
const opciones = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, opciones);
const anonimo = createClient(SUPABASE_URL, VITE_SUPABASE_ANON_KEY, opciones);

const correo = `prueba_dia1@${dominio}`;
const clave = `P-${Math.random().toString(36).slice(2)}-${Date.now()}`;
let id;
try {
  const { data, error } = await admin.auth.admin.createUser({ email: correo, password: clave, email_confirm: true, user_metadata: { usuario: 'prueba_dia1' } });
  if (error) throw new Error(`createUser rechazado: ${error.code ?? ''} ${error.message}`);
  id = data.user.id;
  console.log(`createUser OK (dominio ${dominio})`);
  const { data: s, error: e2 } = await anonimo.auth.signInWithPassword({ email: correo, password: clave });
  if (e2 || !s.session) throw new Error(`signInWithPassword rechazado: ${e2?.code ?? ''} ${e2?.message ?? ''}`);
  console.log('signInWithPassword OK: el dominio funciona. Fija AUTH_EMAIL_DOMAIN=' + dominio);
} catch (e) {
  console.error(String(e.message ?? e));
  console.error('Si es el dominio, documenta este error en docs/online/SETUP.md y fija un dominio propio en AUTH_EMAIL_DOMAIN.');
  process.exitCode = 1;
} finally {
  if (id) {
    const { error } = await admin.auth.admin.deleteUser(id);
    console.log(error ? 'No se pudo borrar el usuario de prueba: bórralo a mano.' : 'Usuario de prueba borrado.');
  }
}
