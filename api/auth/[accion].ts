import { dependencias_reales } from '../_lib/auth_supabase.js';
import { crear_handlers_auth } from '../_lib/auth_servicio.js';
import { despachar } from '../_lib/despacho.js';

const h = crear_handlers_auth(dependencias_reales);

/**
 * Una sola función para /api/auth/* (cupo de Vercel). Cada handler valida su método HTTP:
 * POST /api/auth/register · login · refresh · change-password · logout-all.
 */
export default despachar({
  register: h.register,
  login: h.login,
  refresh: h.refresh,
  'change-password': h.change_password,
  'logout-all': h.logout_all,
});
