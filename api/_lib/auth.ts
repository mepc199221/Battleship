import { createHmac, createPublicKey, timingSafeEqual, verify as verificar_firma } from 'node:crypto';

/** Clave pública en formato JWK (solo los campos que usamos). */
export interface JsonWebKey {
  kty?: string;
  crv?: string;
  kid?: string;
  x?: string;
  y?: string;
  [campo: string]: unknown;
}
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

  return validar_carga(decodificar_json(p_carga), opciones.ahora);
}

/** Comprueba caducidad, rol y sujeto de la carga de un JWT ya autenticado por su firma. */
function validar_carga(carga: Record<string, unknown>, ahora_opcional?: number, emisor?: string): sesion_api {
  const ahora = ahora_opcional ?? Math.floor(Date.now() / 1000);
  if (typeof carga.exp !== 'number' || carga.exp <= ahora) throw new ApiError('invalid_token', 'El token ha caducado.');
  if (typeof carga.nbf === 'number' && carga.nbf > ahora) throw new ApiError('invalid_token', 'El token aún no es válido.');
  if (carga.role !== 'authenticated') throw new ApiError('invalid_token', 'El token no pertenece a un usuario.');
  if (typeof carga.sub !== 'string' || !carga.sub) throw new ApiError('invalid_token', 'El token no identifica a un usuario.');
  if (emisor && carga.iss !== emisor) throw new ApiError('invalid_token', 'El token no lo emitió este proyecto.');
  return { user_id: carga.sub };
}

/** Claves públicas (JWKS) del proyecto, con caché; un `kid` desconocido provoca como mucho una recarga por minuto. */
export type obtener_jwks = (forzar: boolean) => Promise<JsonWebKey[]>;
const ttl_jwks_ms = 10 * 60_000;
const espera_recarga_ms = 60_000;
let cache_jwks: { claves: JsonWebKey[]; en: number; intento: number } | null = null;

export function limpiar_cache_jwks(): void {
  cache_jwks = null;
}

async function jwks_del_proyecto(forzar: boolean): Promise<JsonWebKey[]> {
  const base = process.env.SUPABASE_URL;
  if (!base) throw new ApiError('config_error', 'Falta una variable de entorno obligatoria en el servidor.');
  const ahora = Date.now();
  if (cache_jwks && !forzar && ahora - cache_jwks.en < ttl_jwks_ms) return cache_jwks.claves;
  if (cache_jwks && forzar && ahora - cache_jwks.intento < espera_recarga_ms) return cache_jwks.claves;
  const intento = ahora;
  try {
    const r = await fetch(`${base.replace(/\/$/, '')}/auth/v1/.well-known/jwks.json`, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const datos = (await r.json()) as { keys?: JsonWebKey[] };
    const claves = Array.isArray(datos.keys) ? datos.keys : [];
    cache_jwks = { claves, en: Date.now(), intento };
    return claves;
  } catch {
    if (cache_jwks) return cache_jwks.claves;
    throw new ApiError('internal_error', 'No se pudo comprobar la sesión. Inténtalo de nuevo.');
  }
}

export interface opciones_verificacion_async extends opciones_verificacion {
  /** Origen de las claves públicas; por defecto, el JWKS de `SUPABASE_URL`. */
  jwks?: obtener_jwks;
}

/**
 * Verifica el JWT de Supabase según su algoritmo: ES256 con las claves públicas del proyecto (el estándar actual de
 * Supabase) o HS256 con el secreto compartido (proyectos antiguos). Cualquier otro algoritmo, incluido `none`, se rechaza.
 * El id sale siempre del token, nunca del cuerpo de la petición.
 */
export async function verificar_jwt_async(cabecera: string | string[] | undefined, opciones: opciones_verificacion_async = {}): Promise<sesion_api> {
  const token = extraer_token(cabecera);
  const partes = token.split('.');
  if (partes.length !== 3) throw new ApiError('invalid_token', 'Token mal formado.');
  const [p_cabecera, p_carga, p_firma] = partes;
  const cabecera_jwt = decodificar_json(p_cabecera);

  if (cabecera_jwt.alg === 'HS256') return verificar_jwt(cabecera, opciones);
  if (cabecera_jwt.alg !== 'ES256') throw new ApiError('invalid_token', 'Algoritmo de token no admitido.');
  if (typeof cabecera_jwt.kid !== 'string' || !cabecera_jwt.kid) throw new ApiError('invalid_token', 'Token mal formado.');
  if (!regex_base64url.test(p_firma)) throw new ApiError('invalid_token', 'Token mal formado.');

  const origen = opciones.jwks ?? jwks_del_proyecto;
  let clave = (await origen(false)).find((k) => k.kid === cabecera_jwt.kid);
  if (!clave) clave = (await origen(true)).find((k) => k.kid === cabecera_jwt.kid);
  if (!clave || clave.kty !== 'EC' || clave.crv !== 'P-256') throw new ApiError('invalid_token', 'Firma de token no válida.');

  let valida = false;
  try {
    valida = verificar_firma('sha256', Buffer.from(`${p_cabecera}.${p_carga}`), { key: createPublicKey({ key: clave as never, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(p_firma, 'base64url'));
  } catch {
    valida = false;
  }
  if (!valida) throw new ApiError('invalid_token', 'Firma de token no válida.');

  const base = (process.env.SUPABASE_URL ?? '').replace(/\/$/, '');
  return validar_carga(decodificar_json(p_carga), opciones.ahora, base ? `${base}/auth/v1` : undefined);
}
