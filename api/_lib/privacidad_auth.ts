import { limpiar_evento } from '../../src/services/sentry_privacidad.js';

const marca = '[Filtrado]';
const profundidad_maxima = 10;
/** Campos del flujo usuario/clave que jamás deben salir hacia Sentry ni los registros. */
const campos_auth = new Set([
  'clave', 'clave_actual', 'clave_nueva', 'password', 'new_password', 'turnstile_token',
  'cf-turnstile-response', 'usuario', 'confirmacion',
]);
// Cuerpos serializados como texto: "clave":"…", clave=… (formulario)
const regex_json = /("(?:clave|clave_actual|clave_nueva|password|new_password|turnstile_token|cf-turnstile-response|usuario)"\s*:\s*)"(?:[^"\\]|\\.)*"/gi;
const regex_form = /\b((?:clave|clave_actual|clave_nueva|password|new_password|turnstile_token|cf-turnstile-response|usuario)=)[^&\s]*/gi;

function filtrar(valor: unknown, profundidad: number): unknown {
  if (typeof valor === 'string') return valor.replace(regex_json, `$1"${marca}"`).replace(regex_form, `$1${marca}`);
  if (valor === null || typeof valor !== 'object') return valor;
  if (profundidad >= profundidad_maxima) return marca;
  if (Array.isArray(valor)) return valor.map((v) => filtrar(v, profundidad + 1));
  const salida: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(valor as Record<string, unknown>)) {
    salida[k] = campos_auth.has(k.toLowerCase()) ? marca : filtrar(v, profundidad + 1);
  }
  return salida;
}

/** `beforeSend` del servidor: quita clave, claves nuevas, token de Turnstile y usuario, y aplica la limpieza común. */
export function limpiar_evento_servidor<T extends object>(evento: T): T {
  const id = (evento as { user?: { id?: unknown } }).user?.id;
  const filtrado = filtrar(evento, 0) as Record<string, unknown>;
  if (id !== undefined) filtrado.user = { id }; // el id interno se conserva (se filtró 'user' solo si coincidiera con un campo)
  return limpiar_evento(filtrado as T);
}
