/** Errores estables de la API: `{ error: { code, message } }` (ver docs/online/CONTRATOS.md). */
export const codigos_error = {
  unauthenticated: 401,
  invalid_token: 401,
  method_not_allowed: 405,
  invalid_request: 400,
  internal_error: 500,
  config_error: 500,
} as const;

export type codigo_error = keyof typeof codigos_error;

export interface cuerpo_error {
  error: { code: string; message: string };
}

export class ApiError extends Error {
  readonly code: string;
  readonly estado: number;

  constructor(code: string, message: string, estado?: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.estado = estado ?? codigos_error[code as codigo_error] ?? 400;
  }
}

export function serializar_error(error: ApiError): cuerpo_error {
  return { error: { code: error.code, message: error.message } };
}
