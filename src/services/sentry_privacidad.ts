/**
 * Limpieza de datos personales para Sentry (cliente y funciones). Sin dependencias: se comparte
 * entre `src/` y `api/`. Regla del contrato: solo el id interno del usuario; nunca correo ni nombre.
 */
const marca = '[Filtrado]';
const profundidad_maxima = 10;

const regex_correo = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const regex_bearer = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi;
const regex_jwt = /eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g;
const regex_parametro_secreto = /([?&#;](?:access_token|refresh_token|id_token|token|apikey|api_key|key|code|password)=)[^&#\s;]*/gi;
const claves_sensibles = new Set([
  'email', 'e-mail', 'correo', 'name', 'nombre', 'full_name', 'nickname', 'username', 'user_name',
  'password', 'contrasena', 'token', 'access_token', 'refresh_token', 'id_token', 'jwt',
  'authorization', 'cookie', 'set-cookie', 'cookies', 'apikey', 'api_key', 'x-api-key', 'secret',
  'service_role_key', 'ip_address',
]);

/** Quita correos, tokens y parámetros secretos de un texto. */
export function limpiar_texto(texto: string): string {
  return texto
    .replace(regex_bearer, `$1 ${marca}`)
    .replace(regex_jwt, marca)
    .replace(regex_parametro_secreto, `$1${marca}`)
    .replace(regex_correo, marca);
}

function limpiar_valor(valor: unknown, profundidad: number): unknown {
  if (typeof valor === 'string') return limpiar_texto(valor);
  if (valor === null || typeof valor !== 'object') return valor;
  if (profundidad >= profundidad_maxima) return marca;
  if (Array.isArray(valor)) return valor.map((v) => limpiar_valor(v, profundidad + 1));
  const salida: Record<string, unknown> = {};
  for (const [clave, v] of Object.entries(valor as Record<string, unknown>)) {
    salida[clave] = claves_sensibles.has(clave.toLowerCase()) ? marca : limpiar_valor(v, profundidad + 1);
  }
  return salida;
}

/** Usado como `beforeSend`/`beforeSendTransaction`: deja `user` solo con el id interno. */
export function limpiar_evento<T extends object>(evento: T): T {
  const copia = limpiar_valor(evento, 0) as Record<string, unknown>;
  const original = (evento as { user?: { id?: unknown } }).user;
  const id = original?.id;
  if (id !== undefined && id !== null && String(id) !== '') copia.user = { id: String(id) };
  else delete copia.user;
  return copia as T;
}
