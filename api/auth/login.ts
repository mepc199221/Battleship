import { dependencias_reales } from '../_lib/auth_supabase.js';
import { crear_handlers_auth } from '../_lib/auth_servicio.js';

/** POST /api/auth/login `{ usuario, clave }` → `{ access_token, refresh_token }` */
export default crear_handlers_auth(dependencias_reales).login;
