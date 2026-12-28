/**
 * ¿Hay una sesión online guardada en este dispositivo? Comprobación ligera para la portada (no descarga el módulo online
 * ni valida el token: solo decide qué botones mostrar). El almacenamiento y la validez real los gestiona `auth_service`.
 * La clave debe coincidir con `session_storage_key` (lo vigila tests/unit/hay_sesion.spec.ts).
 */
export const clave_sesion = 'ba_online_session';

export function hay_sesion(storage: Pick<Storage, 'getItem'> | null = typeof window === 'undefined' ? null : safe()): boolean {
  if (!storage) return false;
  try {
    const raw = storage.getItem(clave_sesion);
    if (!raw) return false;
    const data = JSON.parse(raw) as { access_token?: unknown; refresh_token?: unknown; usuario?: unknown };
    return typeof data.access_token === 'string' && typeof data.refresh_token === 'string' && typeof data.usuario === 'string';
  } catch {
    return false;
  }
}

function safe(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
