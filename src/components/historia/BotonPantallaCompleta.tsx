import type { pantalla_completa } from './pantalla_completa';

/**
 * Botón de entrar/salir de la pantalla completa (un único `data-testid` por estado).
 * Variante `esquina`: icono pequeño flotando arriba a la derecha de la escena; no inicia gestos de la escena.
 */
export default function BotonPantallaCompleta({ pc, className = '', esquina = false }: { pc: pantalla_completa; className?: string; esquina?: boolean }) {
  const base = esquina
    ? 'hist-b-pc absolute right-2 top-2 z-[8] flex h-11 w-11 items-center justify-center rounded border border-radar-400/70 bg-radar-950/80 text-xl touch-manipulation select-none hover:bg-radar-800'
    : 'btn min-h-11 min-w-11 shrink-0 touch-manipulation px-2';
  const parar = esquina
    ? {
        onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
        onPointerUp: (e: React.PointerEvent) => e.stopPropagation(),
      }
    : {};
  const texto = (t: string) => (esquina ? null : <> <span className="hidden sm:inline">{t}</span></>);
  return pc.completa ? (
    <button
      type="button"
      data-testid="historia-salir-pantalla-completa"
      aria-label="Salir de pantalla completa"
      title="Salir de pantalla completa (Esc)"
      className={`${base} ${className}`}
      onClick={pc.salir}
      {...parar}
    >
      <span aria-hidden>⤡</span>
      {texto('Salir')}
    </button>
  ) : (
    <button
      type="button"
      data-testid="historia-pantalla-completa"
      aria-label="Pantalla completa"
      title="Pantalla completa"
      className={`${base} ${className}`}
      onClick={pc.entrar}
      {...parar}
    >
      <span aria-hidden>⤢</span>
      {texto('Pantalla completa')}
    </button>
  );
}
