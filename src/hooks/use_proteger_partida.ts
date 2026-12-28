import { useEffect } from 'react';

/**
 * Guarda anti-recarga accidental: mientras `activa` sea true, el navegador pregunta antes de recargar o cerrar la
 * pestaña. Se quita sola al pasar a false (partida terminada o salida a propósito) y al desmontar.
 * El texto del aviso lo fija el navegador; solo hace falta cancelar el evento.
 */
export function use_proteger_partida(activa: boolean): void {
  useEffect(() => {
    if (!activa) return;
    const manejador = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = ''; // necesario en navegadores antiguos
    };
    window.addEventListener('beforeunload', manejador);
    return () => window.removeEventListener('beforeunload', manejador);
  }, [activa]);
}
