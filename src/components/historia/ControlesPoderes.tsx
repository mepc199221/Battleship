import { duracion_total_ms, enfriamiento_comun_ms, es_elemental, estado_de, etiqueta_poder, icono_poder, id_catalogo, segundos_txt, tecla_poder, texto_estado, type instantanea_poderes, type poder_clave } from './poderes';
import { texto_item } from '../../online/artefactos/textos';
import { useIdiomaOpcional } from '../../i18n/contexto';

interface props {
  datos: instantanea_poderes;
  /** Poder en modo apuntado (Rayo o Corrosión esperando un objetivo). */
  apuntando: poder_clave | null;
  pausado: boolean;
  on_usar: (p: poder_clave) => void;
  /** Evita que Enter/Espacio mantenidos repitan el clic. */
  sin_repeticion: (e: React.KeyboardEvent) => void;
}

/**
 * Botones del Escudo y de los poderes elementales equipados, con el enfriamiento común (barra + texto + etiqueta accesible),
 * la duración restante de Fuego y Hielo y los impactos del Escudo. Solo se pinta lo que se lleva a la ruta (máximo 2).
 * El estado nunca depende solo del color: lleva texto, símbolos (◆/◇) y `aria-label`.
 */
export default function ControlesPoderes({ datos, apuntando, pausado, on_usar, sin_repeticion }: props) {
  const idioma = useIdiomaOpcional();
  if (datos.equipados.length === 0) return null;
  const hay_elementales = datos.equipados.some(es_elemental);
  const fraccion = Math.min(1, datos.enfria_ms / enfriamiento_comun_ms);
  const txt_enfria = datos.enfria_ms > 0 ? `Poderes: enfría ${segundos_txt(datos.enfria_ms)} s` : 'Poderes listos';
  return (
    <div data-testid="historia-poderes" className="hist-poderes flex flex-wrap items-stretch gap-2">
      {hay_elementales && (
        <div
          data-testid="historia-poderes-enfriamiento"
          data-enfriando={datos.enfria_ms > 0 ? 'true' : 'false'}
          role="progressbar"
          aria-label={datos.enfria_ms > 0 ? `Enfriamiento común de poderes: faltan ${segundos_txt(datos.enfria_ms)} segundos` : 'Enfriamiento común de poderes: listos'}
          aria-valuemin={0}
          aria-valuemax={enfriamiento_comun_ms}
          aria-valuenow={Math.round(datos.enfria_ms)}
          className="hist-poderes-meter relative flex min-h-6 w-full items-center overflow-hidden rounded border border-radar-600 bg-radar-950 px-2 text-[0.7rem] text-radar-300"
        >
          <span aria-hidden data-testid="historia-poderes-barra" className="absolute inset-y-0 left-0 bg-amber-500/40" style={{ width: `${Math.round(fraccion * 100)}%` }} />
          <span data-testid="historia-poderes-enfriamiento-texto" className="relative tabular-nums">
            {txt_enfria}
          </span>
        </div>
      )}
      {datos.equipados.map((p) => {
        const estado = estado_de(p, datos, apuntando);
        const nombre = texto_item(id_catalogo[p], idioma).nombre;
        const total = duracion_total_ms[p];
        const restante = p === 'fuego' ? datos.fuego_restante_ms : p === 'hielo' ? datos.hielo_restante_ms : 0;
        // Barra del botón: lo que queda del efecto (Fuego, Hielo, Escudo) o el enfriamiento común.
        const fr_barra = estado === 'activo' ? (p === 'escudo' ? datos.escudo_restante / 2 : restante / (total ?? 1)) : estado === 'enfriando' ? fraccion : 0;
        const sin_efecto = pausado || estado === 'agotado' || estado === 'activo' || estado === 'enfriando';
        const listo = (estado === 'listo' || estado === 'sin_objetivos' || estado === 'apuntando') && !pausado;
        return (
          <button
            key={p}
            type="button"
            data-testid={`historia-poder-${p}`}
            data-estado={estado}
            data-listo={estado === 'listo' && !pausado ? 'true' : 'false'}
            data-unidades={datos.reservas[p]}
            data-activo={estado === 'activo' ? 'true' : 'false'}
            data-apuntando={estado === 'apuntando' ? 'true' : 'false'}
            aria-pressed={estado === 'apuntando' ? true : undefined}
            aria-label={etiqueta_poder(p, nombre, estado, datos)}
            aria-keyshortcuts={tecla_poder[p]}
            title={`${nombre} (tecla ${tecla_poder[p]})`}
            // `aria-disabled` y no `disabled`: el foco del teclado se conserva y el clic explica por qué no se puede (usado, enfriando...).
            aria-disabled={sin_efecto}
            className={`hist-b-poder relative min-h-14 min-w-[5.5rem] flex-1 touch-manipulation select-none overflow-hidden btn px-2 ${listo ? 'border-amber-300 text-amber-200 ring-2 ring-amber-400' : ''} ${estado === 'activo' ? 'border-cyan-300 text-cyan-100' : ''} ${sin_efecto ? 'opacity-70' : ''}`}
            onClick={() => on_usar(p)}
            onKeyDown={sin_repeticion}
            onContextMenu={(e) => e.preventDefault()}
          >
            <span aria-hidden data-testid={`historia-poder-${p}-barra`} className="absolute inset-y-0 left-0 bg-cyan-500/30" style={{ width: `${Math.round(Math.max(0, Math.min(1, fr_barra)) * 100)}%` }} />
            <span className="relative flex flex-col items-center leading-tight">
              <span>
                <span aria-hidden>{icono_poder[p]} </span>
                {nombre}
              </span>
              <span data-testid={`historia-poder-${p}-estado`} className="text-[0.65rem] normal-case tracking-normal">
                {texto_estado(p, estado, datos)}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
