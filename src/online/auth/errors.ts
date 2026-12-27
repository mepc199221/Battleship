import { api_error } from '../http';

/** Error 429 con espera. `retry_in` en segundos (`reintentar_en` en el contrato). */
export class rate_limit_error extends api_error {
  constructor(message: string, public readonly retry_in: number) {
    super('demasiados_intentos', message, 429, retry_in);
    this.name = 'rate_limit_error';
  }
}

export function retry_seconds(error: unknown): number | null {
  if (error instanceof rate_limit_error) return error.retry_in;
  if (error instanceof api_error && error.status === 429) {
    if (typeof error.retry_after_s === 'number') return error.retry_after_s;
    const match = /(\d+)\s*s/.exec(error.message);
    return match ? Number(match[1]) : 30;
  }
  return null;
}

export type auth_context = 'login' | 'register' | 'change_password' | 'delete_account' | 'general';

/**
 * Mensaje en español para una persona. Nunca usa el texto del servidor tal cual y, en el acceso,
 * usuario inexistente y clave incorrecta dan exactamente el mismo mensaje.
 */
export function error_message(error: unknown, context: auth_context): string {
  const wait = retry_seconds(error);
  if (wait !== null) return `Demasiados intentos. Reintenta en ${wait} s.`;
  if (error instanceof api_error) {
    if (context === 'login') {
      if (error.code === 'credenciales_invalidas' || error.status === 401) return 'Usuario o clave incorrectos';
    }
    switch (error.code) {
      case 'credenciales_invalidas':
        // En change-password y DELETE /api/account el servidor responde con este mismo código si la clave actual no coincide.
        if (context === 'change_password' || context === 'delete_account') return 'La clave actual no es correcta';
        return 'Usuario o clave incorrectos';
      case 'usuario_en_uso':
        return 'Ese usuario ya está en uso';
      case 'antibot_invalido':
        return 'No se pudo verificar que eres una persona. Inténtalo de nuevo.';
      case 'clave_actual_incorrecta':
        return 'La clave actual no es correcta';
      case 'usuario_invalido':
        return 'El usuario no cumple el formato (3-14 letras, números o guion bajo).';
      case 'clave_invalida':
        return 'La clave no cumple las reglas de seguridad.';
      case 'confirmacion_invalida':
        return 'El usuario escrito no coincide con su cuenta.';
      case 'unauthenticated':
      case 'no_autorizado':
        return 'Tu sesión ya no es válida. Entra de nuevo.';
      default:
        break;
    }
  }
  if (context === 'login') return 'No se pudo entrar. Inténtalo de nuevo en unos segundos.';
  return 'No se pudo completar la operación. Inténtalo de nuevo.';
}
