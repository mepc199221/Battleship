/**
 * Limpieza de datos personales para Sentry (cliente y funciones). Sin dependencias: se comparte
 * entre `src/` y `api/`. Regla del contrato: solo el id interno del usuario; nunca correo ni nombre.
 */
const marca = '[Filtrado]';
const profundidad_maxima = 10;

const regex_correo = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const regex_bearer = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi;
const regex_jwt = /eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g;
const regex_parametro_secreto = /([?&#;](?:access_token|refresh_token|id_token|token|apikey|api_key|key|code|password|clave|clave_actual|clave_nueva|turnstile_token|cf-turnstile-response|cf_turnstile_response)=)[^&#\s;]*/gi;
/** Campos secretos dentro de cuerpos JSON serializados como texto. */
const regex_json_secreto = /("(?:clave|clave_actual|clave_nueva|password|turnstile_token|cf-turnstile-response|cf_turnstile_response|access_token|refresh_token|body)"\s*:\s*)"(?:[^"\\]|\\.)*"/gi;
const ruta_chat = /\/api\/rooms\/chat(?:\/|\?|$)/;
const claves_sensibles = new Set([
  'email', 'e-mail', 'correo', 'name', 'nombre', 'full_name', 'nickname', 'username', 'user_name',
  'password', 'contrasena', 'token', 'access_token', 'refresh_token', 'id_token', 'jwt',
  'authorization', 'cookie', 'set-cookie', 'cookies', 'apikey', 'api_key', 'x-api-key', 'secret',
  'service_role_key', 'ip_address', 'clave', 'clave_actual', 'clave_nueva', 'turnstile_token',
  'cf-turnstile-response', 'cf_turnstile_response', 'x-turnstile-token',
]);

/** Quita correos, tokens y parámetros secretos de un texto. */
export function limpiar_texto(texto: string): string {
  return texto
    .replace(regex_bearer, `$1 ${marca}`)
    .replace(regex_jwt, marca)
    .replace(regex_json_secreto, `$1"${marca}"`)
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
    const es_cuerpo_chat = clave === 'body' && 'sender_id' in (valor as object);
    salida[clave] = claves_sensibles.has(clave.toLowerCase()) || es_cuerpo_chat ? marca : limpiar_valor(v, profundidad + 1);
  }
  return salida;
}

/** Usado como `beforeSend`/`beforeSendTransaction`: deja `user` solo con el id interno. */
export function limpiar_evento<T extends object>(evento: T): T {
  const copia = limpiar_valor(evento, 0) as Record<string, unknown>;
  quitar_cuerpos_chat(copia);
  const original = (evento as { user?: { id?: unknown } }).user;
  const id = original?.id;
  if (id !== undefined && id !== null && String(id) !== '') copia.user = { id: String(id) };
  else delete copia.user;
  return copia as T;
}

type suelto = Record<string, unknown>;

/** Elimina los cuerpos de las peticiones a `/api/rooms/chat` (petición y migas HTTP): el texto del chat nunca sale. */
function quitar_cuerpos_chat(evento: suelto): void {
  const peticion = evento.request as suelto | undefined;
  if (peticion && typeof peticion.url === 'string' && ruta_chat.test(peticion.url)) {
    for (const k of ['data', 'body', 'query_string', 'cookies']) delete peticion[k];
  }
  const migas = evento.breadcrumbs;
  const lista = Array.isArray(migas) ? migas : ((migas as suelto | undefined)?.values as unknown[] | undefined);
  if (!Array.isArray(lista)) return;
  for (const m of lista as suelto[]) {
    const datos = m?.data as suelto | undefined;
    if (datos && typeof datos.url === 'string' && ruta_chat.test(datos.url)) {
      for (const k of ['body', 'request_body', 'response_body']) delete datos[k];
    }
  }
}
