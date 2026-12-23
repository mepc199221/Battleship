import { dependencias_reales } from '../_lib/auth_supabase.js';
import { crear_handlers_auth } from '../_lib/auth_servicio.js';

/** POST /api/auth/change-password `{ clave_actual, clave_nueva }` (cierra las demás sesiones) */
export default crear_handlers_auth(dependencias_reales).change_password;
