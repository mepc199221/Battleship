/** Errores estables de la API: `{ error: { code, message } }` (ver docs/online/CONTRATOS.md). */
export const codigos_error = {
  unauthenticated: 401,
  invalid_token: 401,
  method_not_allowed: 405,
  invalid_request: 400,
  internal_error: 500,
  config_error: 500,
  // Autenticación por usuario y clave (online-auth-perfil)
  credenciales_invalidas: 401,
  usuario_invalido: 400,
  clave_invalida: 400,
  usuario_en_uso: 409,
  antibot_invalido: 400,
  confirmacion_invalida: 400,
  demasiados_intentos: 429,
} as const;

export type codigo_error = keyof typeof codigos_error;

export interface cuerpo_error {
  error: { code: string; message: string; reintentar_en?: number };
}

export class ApiError extends Error {
  readonly code: string;
  readonly estado: number;
  /** Segundos de espera (solo en `demasiados_intentos`). */
  readonly reintentar_en?: number;

  constructor(code: string, message: string, estado?: number, reintentar_en?: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.estado = estado ?? codigos_error[code as codigo_error] ?? 400;
    this.reintentar_en = reintentar_en;
  }
}

export function serializar_error(error: ApiError): cuerpo_error {
  const cuerpo: cuerpo_error = { error: { code: error.code, message: error.message } };
  if (error.reintentar_en !== undefined) cuerpo.error.reintentar_en = error.reintentar_en;
  return cuerpo;
}
