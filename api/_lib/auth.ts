import { createHmac, timingSafeEqual } from 'node:crypto';
import { ApiError } from './errores.js';

export interface sesion_api {
  user_id: string;
}

export interface opciones_verificacion {
  /** Secreto JWT de Supabase; por defecto `SUPABASE_JWT_SECRET`. */
  secreto?: string;
  /** Segundos Unix actuales (para pruebas). */
  ahora?: number;
}

const regex_base64url = /^[A-Za-z0-9_-]+$/;

function decodificar_json(parte: string): Record<string, unknown> {
  if (!regex_base64url.test(parte)) throw new ApiError('invalid_token', 'Token mal formado.');
  try {
    const valor: unknown = JSON.parse(Buffer.from(parte, 'base64url').toString('utf8'));
    if (valor === null || typeof valor !== 'object' || Array.isArray(valor)) throw new Error('no es objeto');
    return valor as Record<string, unknown>;
  } catch {
    throw new ApiError('invalid_token', 'Token mal formado.');
  }
}

function extraer_token(cabecera: string | string[] | undefined): string {
  const valor = Array.isArray(cabecera) ? cabecera[0] : cabecera;
  if (!valor || !valor.trim()) throw new ApiError('unauthenticated', 'Falta la cabecera Authorization.');
  const m = /^Bearer\s+(\S+)$/i.exec(valor.trim());
  if (!m) throw new ApiError('invalid_token', 'La cabecera Authorization debe ser Bearer <token>.');
  return m[1];
}

/**
 * Verifica un JWT de Supabase (HS256) y devuelve el id del usuario. El id sale siempre del token,
 * nunca del cuerpo de la petición.
 */
export function verificar_jwt(cabecera: string | string[] | undefined, opciones: opciones_verificacion = {}): sesion_api {
  const token = extraer_token(cabecera);
  const secreto = opciones.secreto ?? process.env.SUPABASE_JWT_SECRET;
  if (!secreto) throw new ApiError('config_error', 'Falta una variable de entorno obligatoria en el servidor.');

  const partes = token.split('.');
  if (partes.length !== 3) throw new ApiError('invalid_token', 'Token mal formado.');
  const [p_cabecera, p_carga, p_firma] = partes;

  const cabecera_jwt = decodificar_json(p_cabecera);
  if (cabecera_jwt.alg !== 'HS256') throw new ApiError('invalid_token', 'Algoritmo de token no admitido.');

  if (!regex_base64url.test(p_firma)) throw new ApiError('invalid_token', 'Token mal formado.');
  const esperada = createHmac('sha256', secreto).update(`${p_cabecera}.${p_carga}`).digest();
  const recibida = Buffer.from(p_firma, 'base64url');
  if (recibida.length !== esperada.length || !timingSafeEqual(recibida, esperada)) {
    throw new ApiError('invalid_token', 'Firma de token no válida.');
  }

  const carga = decodificar_json(p_carga);
  const ahora = opciones.ahora ?? Math.floor(Date.now() / 1000);
  if (typeof carga.exp !== 'number' || carga.exp <= ahora) throw new ApiError('invalid_token', 'El token ha caducado.');
  if (typeof carga.nbf === 'number' && carga.nbf > ahora) throw new ApiError('invalid_token', 'El token aún no es válido.');
  if (carga.role !== 'authenticated') throw new ApiError('invalid_token', 'El token no pertenece a un usuario.');
  if (typeof carga.sub !== 'string' || !carga.sub) throw new ApiError('invalid_token', 'El token no identifica a un usuario.');

  return { user_id: carga.sub };
}
