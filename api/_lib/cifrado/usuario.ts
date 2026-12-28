/**
 * Cifrado de campos sensibles POR USUARIO (saldo, transacciones, recargas, etc.). Módulo aditivo: no se usa en nada existente.
 *
 * Esquema (regla del proyecto, docs/seguridad/REGLAS_DATOS_SENSIBLES.md):
 *  - Clave maestra: SOLO en una variable de entorno del servidor (`CIFRADO_MAESTRA`, base64 de ≥ 32 bytes). Nunca en el repositorio.
 *  - Clave por usuario: HKDF-SHA-256(maestra, info = versión | propósito | id del usuario). El id y los datos del usuario son
 *    CONTEXTO, no secreto: sin la maestra no se puede derivar la clave.
 *  - Cifrado: AES-256-GCM con nonce ALEATORIO de 96 bits y único por cifrado (jamás derivado de datos del usuario: repetir un nonce
 *    con la misma clave rompe GCM). El AAD enlaza el paquete al usuario, al propósito y a la versión: copiado a otro usuario no descifra
 *    (ese es el vector de trazabilidad).
 *  - Seudónimo estable por usuario y propósito (HMAC-SHA-256 con otra clave derivada) para correlacionar registros y registros de
 *    actividad sin exponer el identificador real.
 *  - Versionado de claves (`kv`) para rotar sin romper paquetes antiguos.
 * Los errores son genéricos: nunca incluyen ids, claves ni contenido.
 */
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';

export interface opciones_cifrado {
  /** Claves maestras por versión (solo pruebas o rotación explícita). Por defecto se leen de las variables de entorno. */
  claves?: Record<number, Buffer>;
  /** Versión con la que se cifra (por defecto, la más alta disponible). */
  version?: number;
}

const sal = Buffer.from('batalla-naval/cifrado/v1', 'utf8');
const prefijo = 'bn1';

export class cifrado_error extends Error {
  constructor(public readonly codigo: 'cifrado_no_configurado' | 'cifrado_invalido') {
    super(codigo); // mensaje genérico: sin datos
    this.name = 'cifrado_error';
  }
}

function leer_clave(valor: string | undefined): Buffer | null {
  if (!valor) return null;
  const b = Buffer.from(valor, 'base64');
  return b.length >= 32 ? b : null;
}

/** Claves maestras disponibles: `CIFRADO_MAESTRA` = versión 1; `CIFRADO_MAESTRA_<n>` = versión n (rotación). */
function claves_del_entorno(): Record<number, Buffer> {
  const r: Record<number, Buffer> = {};
  const v1 = leer_clave(process.env.CIFRADO_MAESTRA);
  if (v1) r[1] = v1;
  for (const [nombre, valor] of Object.entries(process.env)) {
    const m = /^CIFRADO_MAESTRA_(\d{1,3})$/.exec(nombre);
    const k = m ? leer_clave(valor) : null;
    if (m && k) r[Number(m[1])] = k;
  }
  return r;
}

function resolver(opciones?: opciones_cifrado): { claves: Record<number, Buffer>; version: number } {
  const claves = opciones?.claves ?? claves_del_entorno();
  const versiones = Object.keys(claves).map(Number);
  if (versiones.length === 0) throw new cifrado_error('cifrado_no_configurado');
  return { claves, version: opciones?.version ?? Math.max(...versiones) };
}

function derivar(maestra: Buffer, version: number, proposito: string, user_id: string): Buffer {
  return Buffer.from(hkdfSync('sha256', maestra, sal, Buffer.from(`${version}|${proposito}|${user_id}`, 'utf8'), 32));
}

const entradas_validas = (user_id: string, proposito: string) => typeof user_id === 'string' && user_id.length > 0 && /^[a-z0-9_.:-]{1,64}$/i.test(proposito);

/** Cifra `datos` (JSON) para ese usuario y propósito. Devuelve un paquete de texto: `bn1.<kv>.<nonce>.<cifrado+etiqueta>` (base64url). */
export function cifrar_para_usuario(user_id: string, proposito: string, datos: unknown, opciones?: opciones_cifrado): string {
  if (!entradas_validas(user_id, proposito)) throw new cifrado_error('cifrado_invalido');
  const { claves, version } = resolver(opciones);
  const maestra = claves[version];
  if (!maestra) throw new cifrado_error('cifrado_no_configurado');
  const nonce = randomBytes(12); // aleatorio y único en cada cifrado
  const cifrador = createCipheriv('aes-256-gcm', derivar(maestra, version, proposito, user_id), nonce);
  cifrador.setAAD(Buffer.from(`${user_id}|${proposito}|${version}`, 'utf8'));
  const cifrado = Buffer.concat([cifrador.update(JSON.stringify(datos), 'utf8'), cifrador.final()]);
  const etiqueta = cifrador.getAuthTag();
  return [prefijo, String(version), nonce.toString('base64url'), Buffer.concat([cifrado, etiqueta]).toString('base64url')].join('.');
}

/** Descifra un paquete. Falla con `cifrado_invalido` (sin detalles) si no es de ese usuario/propósito o fue alterado. */
export function descifrar_para_usuario<T = unknown>(user_id: string, proposito: string, paquete: string, opciones?: opciones_cifrado): T {
  if (!entradas_validas(user_id, proposito) || typeof paquete !== 'string') throw new cifrado_error('cifrado_invalido');
  const partes = paquete.split('.');
  if (partes.length !== 4 || partes[0] !== prefijo || !/^\d{1,3}$/.test(partes[1])) throw new cifrado_error('cifrado_invalido');
  const version = Number(partes[1]);
  const { claves } = resolver(opciones);
  const maestra = claves[version];
  if (!maestra) throw new cifrado_error('cifrado_no_configurado');
  try {
    const nonce = Buffer.from(partes[2], 'base64url');
    const todo = Buffer.from(partes[3], 'base64url');
    if (nonce.length !== 12 || todo.length < 16) throw new Error();
    const descifrador = createDecipheriv('aes-256-gcm', derivar(maestra, version, proposito, user_id), nonce);
    descifrador.setAAD(Buffer.from(`${user_id}|${proposito}|${version}`, 'utf8'));
    descifrador.setAuthTag(todo.subarray(todo.length - 16));
    const texto = Buffer.concat([descifrador.update(todo.subarray(0, todo.length - 16)), descifrador.final()]).toString('utf8');
    return JSON.parse(texto) as T;
  } catch {
    throw new cifrado_error('cifrado_invalido');
  }
}

/** Seudónimo estable (22 caracteres) del usuario para un propósito: sirve para correlacionar sin exponer el id real. */
export function seudonimo_usuario(user_id: string, proposito: string, opciones?: opciones_cifrado): string {
  if (!entradas_validas(user_id, proposito)) throw new cifrado_error('cifrado_invalido');
  const { claves, version } = resolver(opciones);
  const maestra = claves[version];
  if (!maestra) throw new cifrado_error('cifrado_no_configurado');
  const clave = derivar(maestra, version, `seudonimo:${proposito}`, user_id);
  return createHmac('sha256', clave).update(`${version}|${proposito}|${user_id}`).digest().subarray(0, 16).toString('base64url');
}

/**
 * Índice ciego determinista (43 caracteres) para buscar/deduplicar sin guardar el valor en claro: HMAC-SHA-256 con una clave derivada
 * por usuario y propósito. Siempre usa la versión MÁS BAJA de clave disponible para que no cambie al rotar (no retirar esa clave).
 */
export function indice_ciego_usuario(user_id: string, proposito: string, valor: string, opciones?: opciones_cifrado): string {
  if (!entradas_validas(user_id, proposito) || typeof valor !== 'string' || valor.length === 0 || valor.length > 256) throw new cifrado_error('cifrado_invalido');
  const { claves } = resolver(opciones);
  const version = Math.min(...Object.keys(claves).map(Number));
  const clave = derivar(claves[version], version, `indice:${proposito}`, user_id);
  return createHmac('sha256', clave).update(valor).digest().toString('base64url');
}
