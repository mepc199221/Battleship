import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useIdioma, useT } from '../i18n/contexto';
import SelectorIdioma from '../i18n/SelectorIdioma';
import { useHayVersionNueva } from '../services/actualizacion';
import { texto_item } from '../online/artefactos/textos';
import InstallButton from './InstallButton';
import pkg from '../../package.json';

/** Artefactos que se explican en el menú (orden fijo). El texto sale de `online/artefactos/textos.ts`. */
export const ids_artefactos_menu = ['escudo', 'poder_fuego', 'poder_hielo', 'poder_rayo', 'poder_corrosion', 'desvio', 'radio', 'reparacion'] as const;

/** Lo que hay que decir: el reconocedor de voz solo entiende español, así que los ejemplos no se traducen. */
const ejemplos_voz = ['Atacar Japón', 'Fuego en C4', 'Ráfaga', 'Sí · Confirmo', 'Pausa · Continuar'];

const enfocables = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

export interface menu_opciones_props {
  /** `portada`: botón fijo y algo mayor en la esquina; `partida`: icono pequeño dentro de la cabecera. */
  variante: 'portada' | 'partida';
  /** Abre el tutorial guiado. */
  on_tutorial: () => void;
  /** `data-testid` del botón del tutorial (se conservan los de cada pantalla). */
  testid_tutorial: string;
  /** Entrada «Artefactos»: se ofrece solo con el modo online activo. */
  artefactos?: {
    con_sesion: boolean;
    /** Falso durante una batalla o un despliegue a medias: no se abandona la partida por abrir la tienda. */
    disponible: boolean;
    on_abrir: () => void;
    on_login: () => void;
  };
  /** Hueco para un demo animado de cada poder (lo añadirá otra tarea). Recibe el id del artefacto. */
  demo_artefacto?: (id: string) => ReactNode;
}

/**
 * Menú lateral «Opciones de juego». Agrupa la ayuda y las utilidades (tutorial, controles y voz, idioma,
 * artefactos, instalar y actualizar) para no repartirlas por la pantalla. No toca los controles de juego.
 * Si hay una ruta del modo historia en marcha, la pausa al abrirse y la reanuda al cerrarse (solo si la pausó él).
 */
export default function MenuOpciones({ variante, on_tutorial, testid_tutorial, artefactos, demo_artefacto }: menu_opciones_props) {
  const { t } = useT();
  const { idioma } = useIdioma();
  const hay_nueva = useHayVersionNueva();
  const [abierto, set_abierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const pause_propia = useRef(false);
  const id_titulo = useId();

  const abrir = () => {
    // Modo historia: el botón de pausa existente es la única vía; se pulsa solo si la ruta corre.
    const pausa = document.querySelector<HTMLButtonElement>('[data-testid="historia-pausa"]');
    pause_propia.current = !!pausa && pausa.getAttribute('aria-pressed') === 'false';
    if (pause_propia.current) pausa?.click();
    set_abierto(true);
  };

  const cerrar = useCallback((devolver_foco = true) => {
    set_abierto(false);
    if (pause_propia.current) {
      pause_propia.current = false;
      const pausa = document.querySelector<HTMLButtonElement>('[data-testid="historia-pausa"]');
      if (pausa?.getAttribute('aria-pressed') === 'true') pausa.click();
    }
    if (devolver_foco) window.setTimeout(() => boton.current?.focus(), 0);
  }, []);

  // Foco al panel al abrir; Esc cierra sin llegar al juego (en la historia Esc pausa).
  useEffect(() => {
    if (!abierto) return;
    panel.current?.focus();
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      cerrar();
    };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [abierto, cerrar]);

  // Si el componente se desmonta con el menú abierto, no se deja la historia pausada por él.
  useEffect(
    () => () => {
      if (pause_propia.current) {
        const pausa = document.querySelector<HTMLButtonElement>('[data-testid="historia-pausa"]');
        if (pausa?.getAttribute('aria-pressed') === 'true') pausa.click();
      }
    },
    [],
  );

  const teclas = (e: KeyboardEvent<HTMLDivElement>) => {
    // Nada de lo que se teclee en el menú llega a los atajos del juego (disparo, carriles, poderes, pausa).
    e.stopPropagation();
    if (e.key !== 'Tab' || !panel.current) return;
    const lista = [...panel.current.querySelectorAll<HTMLElement>(enfocables)].filter((el) => el.offsetParent !== null);
    if (lista.length === 0) return;
    const primero = lista[0];
    const ultimo = lista[lista.length - 1];
    const activo = document.activeElement;
    if (e.shiftKey && (activo === primero || activo === panel.current)) {
      e.preventDefault();
      ultimo.focus();
    } else if (!e.shiftKey && activo === ultimo) {
      e.preventDefault();
      primero.focus();
    }
  };

  const clase_boton =
    variante === 'portada'
      ? 'fixed right-2 top-2 z-40 flex min-h-11 min-w-11 items-center justify-center rounded border border-radar-600 bg-radar-900/90 text-xl text-radar-300 hover:bg-radar-700/60'
      : // Partida: icono pequeño; el área táctil de 44 px se logra con margen negativo, sin agrandar la cabecera.
        '-my-2 flex min-h-11 min-w-11 items-center justify-center rounded text-base text-radar-400 hover:bg-radar-700/50 hover:text-radar-300';

  const tutorial = () => {
    cerrar(false);
    on_tutorial();
  };

  const titulo_seccion = 'font-display text-sm uppercase tracking-[0.2em] text-amber-400';

  return (
    <>
      <button
        ref={boton}
        type="button"
        data-testid="menu-opciones-boton"
        data-variante={variante}
        aria-label={t('opciones.boton')}
        aria-haspopup="dialog"
        aria-expanded={abierto}
        title={t('opciones.boton')}
        className={`${clase_boton} focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300`}
        onClick={abrir}
      >
        <span aria-hidden>☰</span>
      </button>

      {abierto &&
        createPortal(
          <div className="fixed inset-0 z-[70]" data-testid="menu-opciones-raiz">
            <div data-testid="menu-opciones-fondo" aria-hidden className="absolute inset-0 bg-black/60" onClick={() => cerrar()} />
            <div
              ref={panel}
              role="dialog"
              aria-modal="true"
              aria-labelledby={id_titulo}
              data-testid="menu-opciones"
              tabIndex={-1}
              onKeyDown={teclas}
              className="menu-opciones-panel absolute inset-y-0 right-0 flex w-[min(22rem,90vw)] flex-col overflow-y-auto overscroll-contain border-l border-radar-600 bg-radar-950 shadow-2xl focus:outline-none"
            >
              <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-radar-600 bg-radar-950 px-4 py-2">
                <h2 id={id_titulo} className="font-display text-lg uppercase tracking-wide text-radar-300">
                  {t('opciones.titulo')}
                </h2>
                <button type="button" data-testid="menu-opciones-cerrar" aria-label={t('opciones.cerrar')} title={t('opciones.cerrar')} className="btn min-h-11 min-w-11 px-3 text-lg" onClick={() => cerrar()}>
                  <span aria-hidden>✕</span>
                </button>
              </div>

              <nav aria-label={t('opciones.titulo')} className="flex flex-col gap-5 p-4">
                <section aria-labelledby={`${id_titulo}-ayuda`} data-testid="menu-seccion-ayuda" className="flex flex-col gap-2">
                  <h3 id={`${id_titulo}-ayuda`} className={titulo_seccion}>
                    {t('opciones.seccion.ayuda')}
                  </h3>
                  <button type="button" data-testid={testid_tutorial} className="btn min-h-11 px-3 py-2 text-left" onClick={tutorial}>
                    {t('home.boton.tutorial')}
                  </button>
                  <details data-testid="menu-ayuda-controles" className="rounded border border-radar-600/60 bg-radar-900/50 p-2 text-xs text-radar-300">
                    <summary className="min-h-11 cursor-pointer select-none py-3 uppercase tracking-wider text-radar-400">{t('opciones.controles.titulo')}</summary>
                    <p>{t('opciones.controles.tactil')}</p>
                    <p className="mt-1">{t('opciones.controles.teclado')}</p>
                    <p className="mt-1">{t('opciones.controles.voz')}</p>
                    <ul className="mt-1 flex flex-wrap gap-1.5">
                      {ejemplos_voz.map((e) => (
                        <li key={e} className="rounded border border-radar-600 bg-radar-950/60 px-2 py-0.5 text-amber-400">
                          «{e}»
                        </li>
                      ))}
                    </ul>
                  </details>
                </section>

                <section aria-labelledby={`${id_titulo}-idioma`} data-testid="menu-seccion-idioma" className="flex flex-col gap-2">
                  <h3 id={`${id_titulo}-idioma`} className={titulo_seccion}>
                    {t('opciones.seccion.idioma')}
                  </h3>
                  <div>
                    <SelectorIdioma />
                  </div>
                </section>

                <section aria-labelledby={`${id_titulo}-artefactos`} data-testid="menu-seccion-artefactos" className="flex flex-col gap-2">
                  <h3 id={`${id_titulo}-artefactos`} className={titulo_seccion}>
                    {t('opciones.seccion.artefactos')}
                  </h3>
                  {artefactos &&
                    (artefactos.disponible ? (
                      <>
                        <button
                          type="button"
                          data-testid="menu-artefactos-abrir"
                          className="btn min-h-11 px-3 py-2 text-left"
                          onClick={() => {
                            cerrar(false);
                            if (artefactos.con_sesion) artefactos.on_abrir();
                            else artefactos.on_login();
                          }}
                        >
                          {artefactos.con_sesion ? t('opciones.artefactos.abrir') : t('opciones.artefactos.login')}
                        </button>
                        {!artefactos.con_sesion && <p className="text-xs text-radar-400">{t('opciones.artefactos.nota_sesion')}</p>}
                      </>
                    ) : (
                      <p data-testid="menu-artefactos-nota" className="text-xs text-radar-400">
                        {t('opciones.artefactos.nota_partida')}
                      </p>
                    ))}
                  <h4 className="mt-1 text-xs uppercase tracking-wider text-radar-400">{t('opciones.artefactos.lista')}</h4>
                  <ul data-testid="menu-artefactos-lista" className="flex flex-col gap-2">
                    {ids_artefactos_menu.map((id) => {
                      const txt = texto_item(id, idioma);
                      return (
                        <li key={id} data-testid={`menu-artefacto-${id}`} className="rounded border border-radar-600/60 bg-radar-900/50 p-2">
                          <div className="text-sm font-bold text-radar-300">{txt.nombre}</div>
                          <p className="text-xs text-radar-400">{txt.descripcion}</p>
                          {/* Hueco para el demo animado del poder (otra tarea): `demo_artefacto(id)`. */}
                          {demo_artefacto && <div data-testid={`menu-artefacto-demo-${id}`}>{demo_artefacto(id)}</div>}
                        </li>
                      );
                    })}
                  </ul>
                </section>

                <section aria-labelledby={`${id_titulo}-app`} data-testid="menu-seccion-aplicacion" className="flex flex-col gap-2">
                  <h3 id={`${id_titulo}-app`} className={titulo_seccion}>
                    {t('opciones.seccion.aplicacion')}
                  </h3>
                  <InstallButton className="min-h-11 px-3 py-2 text-left" />
                  {hay_nueva && (
                    <div data-testid="menu-actualizacion" role="status" className="rounded border border-amber-400/60 p-2 text-xs text-amber-200">
                      <p>{t('opciones.aplicacion.nueva')}</p>
                      <button type="button" data-testid="menu-update-reload" className="btn mt-1 min-h-11 px-3" onClick={() => window.location.reload()}>
                        {t('opciones.aplicacion.actualizar')}
                      </button>
                      <p className="mt-1 text-amber-200/70">{t('app.actualizacion.nota')}</p>
                    </div>
                  )}
                  <p className="text-xs text-radar-400">{t('opciones.aplicacion.version', { version: pkg.version })}</p>
                </section>
              </nav>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
