import { clave_almacen, es_idioma, type idioma } from './idiomas';

/** Idioma elegido por el jugador, o `null` si nunca eligió (o el valor guardado no es válido). Nunca lanza. */
export function leer_idioma_guardado(): idioma | null {
  try {
    const valor = window.localStorage.getItem(clave_almacen);
    return es_idioma(valor) ? valor : null;
  } catch {
    return null;
  }
}

/** Guarda la elección explícita del jugador. Lo autodetectado (navegador, prefijo) nunca se guarda. */
export function guardar_idioma(lang: idioma): void {
  try {
    window.localStorage.setItem(clave_almacen, lang);
  } catch {
    // almacenamiento bloqueado: el idioma vale solo en esta visita
  }
}
