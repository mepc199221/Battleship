import { dependencias_reales } from './_lib/auth_supabase.js';
import { crear_handlers_auth } from './_lib/auth_servicio.js';

/** DELETE /api/account `{ usuario, clave_actual }` → borra solo la cuenta del JWT y sus datos en cascada. */
export default crear_handlers_auth(dependencias_reales).delete_account;
