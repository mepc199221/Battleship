import { dependencias_reales } from '../_lib/auth_supabase.js';
import { crear_handlers_auth } from '../_lib/auth_servicio.js';

/** POST /api/auth/logout-all (cierra todas las sesiones, incluida la actual) */
export default crear_handlers_auth(dependencias_reales).logout_all;
