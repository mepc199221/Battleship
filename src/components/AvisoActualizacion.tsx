import { useHayVersionNueva } from '../services/actualizacion';

/** Franja inferior que avisa de una versión nueva. Recargar es decisión del jugador (puede estar en plena partida). */
export function AvisoActualizacion() {
  const hay = useHayVersionNueva();
  if (!hay) return null;
  return (
    <div role="status" aria-live="polite" data-testid="update-banner" className="fixed inset-x-0 bottom-0 z-[60] flex flex-wrap items-center justify-center gap-3 border-t border-amber-400/60 bg-radar-950/95 px-4 py-3 text-sm text-amber-200 shadow-lg">
      <span>Hay una versión nueva del juego.</span>
      <button type="button" data-testid="update-reload" onClick={() => window.location.reload()} className="rounded border border-amber-400 px-3 py-1 font-bold uppercase text-amber-200 hover:bg-amber-400/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300">
        Actualizar ahora
      </button>
      <span className="text-xs text-amber-200/70">Si está en una partida, termine y actualice después.</span>
    </div>
  );
}
