import { useT } from '../i18n/contexto';
import { aplicar_actualizacion, useHayVersionNueva } from '../services/actualizacion';

/** Franja inferior que avisa de una versión nueva. Recargar es decisión del jugador (puede estar en plena partida). */
export function AvisoActualizacion() {
  const hay = useHayVersionNueva();
  const { t } = useT();
  if (!hay) return null;
  return (
    <div role="status" aria-live="polite" data-testid="update-banner" className="fixed inset-x-0 bottom-0 z-[60] flex flex-wrap items-center justify-center gap-3 border-t border-amber-400/60 bg-radar-950/95 px-4 py-3 text-sm text-amber-200 shadow-lg">
      <span>{t('app.actualizacion.aviso')}</span>
      <button type="button" data-testid="update-reload" onClick={() => void aplicar_actualizacion()} className="rounded border border-amber-400 px-3 py-1 font-bold uppercase text-amber-200 hover:bg-amber-400/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300">
        {t('app.actualizacion.boton')}
      </button>
      <span className="text-xs text-amber-200/70">{t('app.actualizacion.nota')}</span>
    </div>
  );
}
