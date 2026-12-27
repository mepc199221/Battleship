import { crear_memoria_vacia, es_memoria_valida, registrar_partida, type memoria, type partida_registrada } from '../engine/memory';

/** Dónde vive la memoria: en `memoria.json` (servidor de desarrollo), en el navegador, o aún vacía. */
export type origen_memoria = 'archivo' | 'navegador' | 'nueva';

const clave_local = 'battleship_memoria';

function leer_local(): memoria | null {
  try {
    const texto = window.localStorage.getItem(clave_local);
    const datos: unknown = texto ? JSON.parse(texto) : null;
    return es_memoria_valida(datos) ? datos : null;
  } catch {
    return null;
  }
}

function escribir_local(m: memoria): boolean {
  try {
    window.localStorage.setItem(clave_local, JSON.stringify(m));
    return true;
  } catch {
    return false;
  }
}

/** `/api/memoria` solo existe en el servidor de desarrollo (escribe memoria.json); el sitio publicado usa el navegador. */
const hay_api_memoria = !import.meta.env.PROD;

export async function cargar_memoria(): Promise<{ memoria: memoria; origen: origen_memoria }> {
  try {
    if (!hay_api_memoria) throw new Error('sin API de memoria');
    const respuesta = await fetch('/api/memoria', { cache: 'no-store' });
    if (respuesta.ok) {
      const datos: unknown = await respuesta.json();
      if (es_memoria_valida(datos)) return { memoria: datos, origen: 'archivo' };
    }
  } catch {
    // sin API (build estático) o respuesta que no es JSON: se usa el navegador
  }
  const local = leer_local();
  return local ? { memoria: local, origen: 'navegador' } : { memoria: crear_memoria_vacia(), origen: 'nueva' };
}

/** Guarda la partida en `memoria.json` y, si no hay API, en el navegador. */
export async function guardar_partida(partida: partida_registrada): Promise<origen_memoria> {
  try {
    if (!hay_api_memoria) throw new Error('sin API de memoria');
    const respuesta = await fetch('/api/memoria', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(partida),
    });
    if (respuesta.ok) {
      const cuerpo: unknown = await respuesta.json();
      if (typeof cuerpo === 'object' && cuerpo !== null && (cuerpo as { ok?: unknown }).ok === true) return 'archivo';
    }
  } catch {
    // se usa el respaldo local
  }
  escribir_local(registrar_partida(leer_local() ?? crear_memoria_vacia(), partida));
  return 'navegador';
}
