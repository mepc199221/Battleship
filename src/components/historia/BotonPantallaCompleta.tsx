import type { pantalla_completa } from './pantalla_completa';

/** Botón de entrar/salir de la pantalla completa (un único `data-testid` por estado). */
export default function BotonPantallaCompleta({ pc, className = '' }: { pc: pantalla_completa; className?: string }) {
  return pc.completa ? (
    <button
      type="button"
      data-testid="historia-salir-pantalla-completa"
      aria-label="Salir de pantalla completa"
      title="Salir de pantalla completa (Esc)"
      className={`btn min-h-11 min-w-11 shrink-0 touch-manipulation px-2 ${className}`}
      onClick={pc.salir}
    >
      <span aria-hidden>⤡</span> <span className="hidden sm:inline">Salir</span>
    </button>
  ) : (
    <button
      type="button"
      data-testid="historia-pantalla-completa"
      aria-label="Pantalla completa"
      title="Pantalla completa"
      className={`btn min-h-11 min-w-11 shrink-0 touch-manipulation px-2 ${className}`}
      onClick={pc.entrar}
    >
      <span aria-hidden>⤢</span> <span className="hidden sm:inline">Pantalla completa</span>
    </button>
  );
}
