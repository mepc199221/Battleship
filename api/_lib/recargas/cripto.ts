/**
 * Cifrado de lo sensible de las recargas sobre `api/_lib/cifrado/usuario.ts` (docs/seguridad/REGLAS_DATOS_SENSIBLES.md).
 *  - `detalle_pedido` (paquete, importes reales, tasa, referencias de pasarela y bancarias, enlace de pago) → AES-256-GCM por usuario,
 *    propósito `rec.pedido` (el AAD ata el paquete al usuario: copiado a otro usuario no descifra).
 *  - Índices ciegos HMAC (referencia de pasarela, pago, evento, clave de idempotencia) por usuario; la referencia bancaria usa un
 *    índice GLOBAL (contexto fijo) porque debe ser única entre usuarios distintos.
 * Sin `CIFRADO_MAESTRA` falla cerrado con `config_error` genérico y no se escribe nada.
 */
import { ApiError } from '../errores.js';
import { cifrado_error, cifrar_para_usuario, descifrar_para_usuario, indice_ciego_usuario, seudonimo_usuario, type opciones_cifrado } from '../cifrado/usuario.js';
import type { detalle_pedido } from './tipos.js';

export interface cripto_recargas {
  sellar_pedido(user_id: string, d: detalle_pedido): string;
  abrir_pedido(user_id: string, paquete: string): detalle_pedido;
  indice_idem(user_id: string, valor: string): string;
  indice_pasarela(user_id: string, valor: string): string;
  indice_pago(user_id: string, valor: string): string;
  indice_evento(user_id: string, valor: string): string;
  /** Índice de la referencia bancaria, común a todos los usuarios. */
  indice_banco(valor: string): string;
  indice_ref(user_id: string, valor: string): string;
  traza(user_id: string): string;
}

const contexto_global = 'recargas:global';

function cerrado<T>(f: () => T): T {
  try {
    return f();
  } catch (e) {
    if (e instanceof cifrado_error) throw new ApiError('config_error', 'Servicio no disponible.', 500);
    throw e;
  }
}

export function crear_cripto_recargas(opciones?: opciones_cifrado): cripto_recargas {
  const ind = (u: string, p: string, v: string) => cerrado(() => indice_ciego_usuario(u, p, v, opciones));
  return {
    sellar_pedido: (u, d) => cerrado(() => cifrar_para_usuario(u, 'rec.pedido', d, opciones)),
    abrir_pedido: (u, p) => cerrado(() => descifrar_para_usuario<detalle_pedido>(u, 'rec.pedido', p, opciones)),
    indice_idem: (u, v) => ind(u, 'rec.idem', v),
    indice_pasarela: (u, v) => ind(u, 'rec.pasarela', v),
    indice_pago: (u, v) => ind(u, 'rec.pago', v),
    indice_evento: (u, v) => ind(u, 'rec.evento', v),
    indice_banco: (v) => ind(contexto_global, 'rec.banco', v),
    // Mismo propósito que el de artefactos (`art.ref`) para que la referencia del asiento coincida con la que lee el libro.
    indice_ref: (u, v) => ind(u, 'art.ref', v),
    traza: (u) => cerrado(() => seudonimo_usuario(u, 'rec.traza', opciones)),
  };
}
