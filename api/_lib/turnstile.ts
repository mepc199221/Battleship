import { ApiError } from './errores.js';

export const url_verificacion_turnstile = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export type fetch_inyectable = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{
  ok: boolean;
  json(): Promise<unknown>;
}>;

export interface opciones_turnstile {
  /** Clave secreta; por defecto `TURNSTILE_SECRET_KEY`. */
  secreto?: string;
  fetch?: fetch_inyectable;
  ip?: string;
  /** Valor de `ANTIBOT_REGISTRO` (inyectable en pruebas). Solo `off` desactiva la verificación, y solo sin secreto. */
  sin_antibot?: string;
}

/**
 * Verifica el token de Turnstile en el servidor. Falla cerrado: sin token, token rechazado,
 * respuesta no válida o Turnstile caído → `antibot_invalido`. Sin secreto configurado → `config_error`.
 */
export async function verificar_turnstile(token: unknown, opciones: opciones_turnstile = {}): Promise<void> {
  const secreto = opciones.secreto ?? process.env.TURNSTILE_SECRET_KEY;
  // Salida explícita (nunca por omisión) mientras no exista cuenta de Turnstile: el registro queda protegido solo por el tope de
  // registros por IP. Con un secreto configurado esta variable se ignora y la verificación es obligatoria.
  if (!secreto && (opciones.sin_antibot ?? process.env.ANTIBOT_REGISTRO) === 'off') return;
  if (!secreto) throw new ApiError('config_error', 'Falta una variable de entorno obligatoria en el servidor.');
  if (typeof token !== 'string' || !token.trim() || token.length > 2048) {
    throw new ApiError('antibot_invalido', 'No se pudo verificar que eres una persona. Inténtalo de nuevo.');
  }
  const cuerpo = new URLSearchParams({ secret: secreto, response: token });
  if (opciones.ip) cuerpo.set('remoteip', opciones.ip);
  const llamar = opciones.fetch ?? ((url, init) => fetch(url, init));
  let aprobado = false;
  try {
    const r = await llamar(url_verificacion_turnstile, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: cuerpo.toString(),
    });
    if (r.ok) {
      const datos = (await r.json()) as { success?: unknown } | null;
      aprobado = datos?.success === true;
    }
  } catch {
    aprobado = false;
  }
  if (!aprobado) throw new ApiError('antibot_invalido', 'No se pudo verificar que eres una persona. Inténtalo de nuevo.');
}
