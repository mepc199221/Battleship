import { useIdioma, useT } from './contexto';
import { idiomas, nombre_propio } from './idiomas';

/**
 * Selector `ES | EN`. Visible sin sesión; solo cambia el idioma (no toca la sesión ni los demás ajustes ni llama a la API).
 * Cada opción se rotula en su propio idioma.
 */
export default function SelectorIdioma({ className = '' }: { className?: string }) {
  const { idioma, cambiar_idioma } = useIdioma();
  const { t } = useT();
  return (
    <div role="group" aria-label={t('idioma.selector_etiqueta')} data-testid="language-selector" className={`inline-flex overflow-hidden rounded border border-radar-600 ${className}`.trim()}>
      {idiomas.map((i) => (
        <button
          key={i}
          type="button"
          lang={i}
          data-testid={`language-${i}`}
          aria-pressed={idioma === i}
          aria-label={nombre_propio[i]}
          title={nombre_propio[i]}
          onClick={() => void cambiar_idioma(i)}
          className={`min-h-11 min-w-11 px-3 text-xs font-bold uppercase tracking-wider focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${idioma === i ? 'bg-amber-400/15 text-amber-400' : 'text-radar-300 hover:bg-radar-700/50'}`}
        >
          {i}
        </button>
      ))}
    </div>
  );
}
