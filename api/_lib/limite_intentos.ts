import { createHash } from 'node:crypto';
import { ApiError } from './errores.js';

/**
 * Límite de intentos con espera exponencial. Lógica pura: el almacenamiento y el reloj se inyectan.
 * Claves: `u:<usuario>`, `ip:<sha256(ip + sal)>` y `reg:<sha256(ip + sal)>`; la IP nunca se guarda en claro.
 */
export type tipo_intento = 'user' | 'ip' | 'register';

export interface registro_intentos {
  key: string;
  kind: tipo_intento;
  failed: number;
  /** ms Unix; el acceso está bloqueado hasta este instante (en `register`: fin de la ventana). */
  locked_until: number | null;
  /** ms Unix del último cambio. */
  updated_at: number;
}

export interface almacen_intentos {
  obtener(key: string): Promise<registro_intentos | null>;
  guardar(registro: registro_intentos): Promise<void>;
}

export interface politica_intentos {
  /** Fallos seguidos a partir de los cuales se bloquea. */
  umbral: number;
  /** Tope de la espera en segundos. */
  espera_maxima_s: number;
  /** Sin fallos durante este tiempo (ms), el contador se olvida. */
  olvido_ms: number;
}

export const politica_usuario: politica_intentos = { umbral: 3, espera_maxima_s: 900, olvido_ms: 60 * 60 * 1000 };
/** Más holgada para la IP: varias personas pueden compartir una (NAT). */
export const politica_ip: politica_intentos = { umbral: 10, espera_maxima_s: 900, olvido_ms: 60 * 60 * 1000 };
export const limite_registros_por_ip = 5;
export const ventana_registros_ms = 60 * 60 * 1000;

export function hash_ip(ip: string, sal: string): string {
  return createHash('sha256').update(`${ip}${sal}`).digest('hex');
}

export function clave_usuario(usuario: string): string {
  return `u:${usuario}`;
}
export function clave_ip(ip: string, sal: string): string {
  return `ip:${hash_ip(ip, sal)}`;
}
export function clave_registro(ip: string, sal: string): string {
  return `reg:${hash_ip(ip, sal)}`;
}

/** Espera (s) tras `fallos` seguidos: 2^(fallos - umbral + 1), con tope. 0 si no alcanza el umbral. */
export function espera_para(fallos: number, politica: politica_intentos): number {
  if (fallos < politica.umbral) return 0;
  return Math.min(politica.espera_maxima_s, 2 ** (fallos - politica.umbral + 1));
}

/** Segundos que faltan para poder reintentar (0 = libre). Considera solo `locked_until`. */
export function segundos_restantes(registro: registro_intentos | null, ahora: number): number {
  if (!registro?.locked_until || registro.locked_until <= ahora) return 0;
  return Math.ceil((registro.locked_until - ahora) / 1000);
}

/** Máxima espera pendiente entre varias claves (0 = ninguna bloqueada). */
export async function espera_pendiente(almacen: almacen_intentos, claves: string[], ahora: number): Promise<number> {
  let max = 0;
  for (const k of claves) max = Math.max(max, segundos_restantes(await almacen.obtener(k), ahora));
  return max;
}

/** Lanza `demasiados_intentos` (429) con `reintentar_en` si alguna clave sigue bloqueada. */
export async function exigir_sin_bloqueo(almacen: almacen_intentos, claves: string[], ahora: number): Promise<void> {
  const espera = await espera_pendiente(almacen, claves, ahora);
  if (espera > 0) throw new ApiError('demasiados_intentos', 'Demasiados intentos. Espera un poco antes de volver a probar.', undefined, espera);
}

/** Anota un fallo y calcula el bloqueo. Devuelve el registro nuevo. */
export async function registrar_fallo(
  almacen: almacen_intentos,
  key: string,
  kind: tipo_intento,
  politica: politica_intentos,
  ahora: number,
): Promise<registro_intentos> {
  const previo = await almacen.obtener(key);
  const vigente = previo && ahora - previo.updated_at <= politica.olvido_ms ? previo : null;
  const failed = (vigente?.failed ?? 0) + 1;
  const espera = espera_para(failed, politica);
  const registro: registro_intentos = {
    key,
    kind,
    failed,
    locked_until: espera > 0 ? ahora + espera * 1000 : null,
    updated_at: ahora,
  };
  await almacen.guardar(registro);
  return registro;
}

/** Tras un acceso correcto el contador de esa clave vuelve a cero. */
export async function reiniciar(almacen: almacen_intentos, key: string, kind: tipo_intento, ahora: number): Promise<void> {
  const previo = await almacen.obtener(key);
  if (!previo || (previo.failed === 0 && previo.locked_until === null)) return;
  await almacen.guardar({ key, kind, failed: 0, locked_until: null, updated_at: ahora });
}

/** Ventana de registros por IP: lanza 429 si ya hubo `limite` cuentas en la ventana vigente. */
export async function exigir_cupo_registro(almacen: almacen_intentos, key: string, ahora: number): Promise<void> {
  const r = await almacen.obtener(key);
  if (r?.locked_until && r.locked_until > ahora && r.failed >= limite_registros_por_ip) {
    throw new ApiError(
      'demasiados_intentos',
      'Se alcanzó el límite de cuentas nuevas desde esta conexión. Inténtalo más tarde.',
      undefined,
      Math.ceil((r.locked_until - ahora) / 1000),
    );
  }
}

/** Cuenta un registro creado: abre la ventana de una hora si no había o la incrementa. */
export async function anotar_registro(almacen: almacen_intentos, key: string, ahora: number): Promise<void> {
  const r = await almacen.obtener(key);
  const vigente = r?.locked_until && r.locked_until > ahora ? r : null;
  await almacen.guardar({
    key,
    kind: 'register',
    failed: (vigente?.failed ?? 0) + 1,
    locked_until: vigente?.locked_until ?? ahora + ventana_registros_ms,
    updated_at: ahora,
  });
}

/** Almacén en memoria para pruebas. */
export function almacen_en_memoria(): almacen_intentos & { datos: Map<string, registro_intentos> } {
  const datos = new Map<string, registro_intentos>();
  return {
    datos,
    async obtener(key) {
      const r = datos.get(key);
      return r ? { ...r } : null;
    },
    async guardar(registro) {
      datos.set(registro.key, { ...registro });
    },
  };
}
