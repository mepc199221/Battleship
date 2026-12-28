import { useT } from '../i18n/contexto';
import SelectorIdioma from '../i18n/SelectorIdioma';
import type { clave_sin_params } from '../i18n/traducir';

export type game_mode = 'cpu' | 'versus' | 'online' | 'historia';

interface mode_menu_props {
  mode: game_mode;
  on_change: (mode: game_mode) => void;
  /** Muestra la opción «Online» (solo con el interruptor online activo). */
  online_enabled?: boolean;
}

/** Menú de modo de juego: computadora, versus local u online. El modo historia solo se abre desde la portada. */
export default function ModeMenu({ mode, on_change, online_enabled = false }: mode_menu_props) {
  const { t } = useT();
  const options: { value: game_mode; title: clave_sin_params; detail: clave_sin_params }[] = [
    { value: 'cpu', title: 'menu.modo.cpu_titulo', detail: 'menu.modo.cpu_detalle' },
    { value: 'versus', title: 'menu.modo.versus_titulo', detail: 'menu.modo.versus_detalle' },
    ...(online_enabled ? [{ value: 'online' as const, title: 'menu.modo.online_titulo' as const, detail: 'menu.modo.online_detalle' as const }] : []),
  ];
  return (
    <section data-testid="mode-menu" aria-label={t('menu.modo.etiqueta')} className="panel p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="text-xs uppercase tracking-[0.25em] text-radar-400">{t('menu.modo.etiqueta')}</div>
        <SelectorIdioma />
      </div>
      <div role="group" className="grid gap-2 sm:grid-cols-2">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            data-testid={`mode-${option.value}`}
            aria-pressed={mode === option.value}
            onClick={() => on_change(option.value)}
            className={`rounded border px-3 py-2 text-left transition ${mode === option.value ? 'border-amber-400 bg-amber-400/10 text-amber-400' : 'border-radar-600 hover:bg-radar-700/50'}`}
          >
            <div className="font-bold">{t(option.title)}</div>
            <div className="text-xs text-radar-400">{t(option.detail)}</div>
          </button>
        ))}
      </div>
    </section>
  );
}
