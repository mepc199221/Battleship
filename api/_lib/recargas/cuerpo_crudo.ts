/**
 * Los avisos de las pasarelas se firman sobre los BYTES exactos del cuerpo, así que hay que leerlo sin interpretar. Este envoltorio
 * (usado solo por `api/artefactos/[accion].ts`) lee el flujo de la petición, deja el texto en `req.rawBody` y rehace `req.body` como
 * JSON para el resto de acciones (que no notan la diferencia). Si la plataforma ya entregó un cuerpo interpretado, no hay texto
 * crudo: los webhooks fallan cerrado (400) en vez de verificar una firma sobre un cuerpo reserializado.
 */
import type { peticion_api } from '../handler.js';

const max_bytes = 1_000_000;

interface flujo {
  on(evento: string, f: (...a: any[]) => void): unknown; // eslint-disable-line @typescript-eslint/no-explicit-any
}

export async function con_cuerpo_crudo(req: peticion_api): Promise<void> {
  const metodo = (req.method ?? 'GET').toUpperCase();
  if (metodo === 'GET' || metodo === 'HEAD') return;
  const flujo = req as unknown as flujo;
  if (typeof flujo.on !== 'function') return; // simulado de pruebas: ya trae `body` (y, si hace falta, `rawBody`)
  if ((req as unknown as { readableEnded?: boolean }).readableEnded === true) return; // ya consumido por la plataforma
  const crudo = await new Promise<string | null>((resolver) => {
    const trozos: Buffer[] = [];
    let total = 0;
    flujo.on('data', (c: Buffer | string) => {
      const b = typeof c === 'string' ? Buffer.from(c) : c;
      total += b.length;
      if (total <= max_bytes) trozos.push(b);
    });
    flujo.on('end', () => resolver(total > max_bytes ? null : Buffer.concat(trozos).toString('utf8')));
    flujo.on('error', () => resolver(null));
  });
  if (crudo === null) {
    Object.defineProperty(req, 'body', { configurable: true, get() { throw new Error('cuerpo_invalido'); } });
    return;
  }
  req.rawBody = crudo;
  let cuerpo: unknown;
  let valido = true;
  if (crudo.trim() !== '') {
    try {
      cuerpo = JSON.parse(crudo);
    } catch {
      valido = false;
    }
  }
  Object.defineProperty(req, 'body', {
    configurable: true,
    enumerable: true,
    get() {
      if (!valido) throw new Error('cuerpo_invalido'); // el handler lo convierte en 400 invalid_request
      return cuerpo;
    },
  });
}
