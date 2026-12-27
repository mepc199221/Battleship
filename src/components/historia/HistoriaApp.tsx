import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import WorldMap from '../WorldMap';
import { attackable_countries, find_country_by_name_en, level_labels, type country_info } from '../../services/countries';
import { random_seed } from '../../engine/rng';
import { api_error } from '../../online/http';
import { finalizar, hay_sesion, iniciar, progreso, type pais_progreso } from '../../online/historia/api';
import HistoriaJuego, { type fin_ruta } from './HistoriaJuego';

type fase = 'paises' | 'cargando' | 'jugando' | 'fin';

interface partida {
  pais: country_info;
  run_id: string | null;
  semilla: number;
  nivel: 1 | 2 | 3;
  clave: number;
}

/** Por qué no se guardó una ruta y si tiene sentido reintentar el guardado (422 y 409: no). */
export interface fallo_guardado {
  mensaje: string;
  reintentable: boolean;
}

/** Traduce el error de `finalizar` a un mensaje claro (sin culpar al usuario cuando el servidor no valida la partida). */
export function describir_fallo_guardado(e: unknown): fallo_guardado {
  const status = e instanceof api_error ? e.status : 0;
  if (status === 401) return { mensaje: 'Esta ruta no se guardó porque su sesión caducó. Inicie sesión de nuevo y reintente el guardado.', reintentable: true };
  if (status === 422) return { mensaje: 'Esta ruta no se guardó: el servidor no pudo validar la partida.', reintentable: false };
  if (status === 409) return { mensaje: 'Esta ruta no se guardó: el servidor ya la había cerrado.', reintentable: false };
  if (status === 429) return { mensaje: 'Esta ruta no se guardó: hay demasiadas peticiones. Espere un momento y reintente el guardado.', reintentable: true };
  if (status >= 500) return { mensaje: 'Esta ruta no se guardó: el servidor tuvo un problema. Puede reintentar el guardado.', reintentable: true };
  if (status === 0) return { mensaje: 'Esta ruta no se guardó: no hay conexión con el servidor. Puede reintentar el guardado.', reintentable: true };
  return { mensaje: 'Esta ruta no se guardó por un error inesperado.', reintentable: false };
}

interface cierre {
  fin: fin_ruta;
  guardado: 'si' | 'no' | 'error' | 'guardando';
  fallo?: fallo_guardado;
  conquistado: boolean;
  puntos: number;
  estrellas: number;
}

/** Parámetro de pruebas: acelera la ruta. Nunca en producción. */
function velocidad_rapida(): number {
  if (import.meta.env.VITE_APP_ENV === 'production') return 1;
  try {
    return new URLSearchParams(window.location.search).get('historia_rapida') === '1' ? 6 : 1;
  } catch {
    return 1;
  }
}

const estrellas = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);

export default function HistoriaApp({ on_exit }: { on_exit: () => void }) {
  const [fase, set_fase] = useState<fase>('paises');
  const [elegido, set_elegido] = useState<country_info | null>(null);
  const [partida, set_partida] = useState<partida | null>(null);
  const [cierre, set_cierre] = useState<cierre | null>(null);
  const [avance, set_avance] = useState<Record<string, pais_progreso>>({});
  const [aviso, set_aviso] = useState('');
  const titulo = useRef<HTMLHeadingElement>(null);
  const dialogo = useRef<HTMLDivElement>(null);
  const select_pais = useRef<HTMLSelectElement>(null);
  const jugo = useRef(false);
  const velocidad = useMemo(velocidad_rapida, []);
  const paises = useMemo(() => [...attackable_countries].sort((a, b) => a.name_es.localeCompare(b.name_es, 'es')), []);

  useEffect(() => {
    if (!hay_sesion()) return;
    let vivo = true;
    progreso()
      .then((r) => vivo && set_avance(Object.fromEntries(r.paises.map((p) => [p.country, p]))))
      .catch(() => undefined); // sin backend: el mapa queda sin marcas
    return () => {
      vivo = false;
    };
  }, [fase]);

  useEffect(() => {
    if (fase === 'fin') titulo.current?.focus();
    if (fase === 'jugando') jugo.current = true;
    // Al volver al mapa desde la ruta el botón pulsado desaparece: el foco pasa al selector de país.
    if (fase === 'paises' && jugo.current) select_pais.current?.focus();
  }, [fase]);

  /** Diálogo modal: Tab da la vuelta dentro de él y Esc vuelve al mapa. */
  const teclas_dialogo = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      set_fase('paises');
      return;
    }
    if (e.key !== 'Tab') return;
    const f = [...(dialogo.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])];
    if (!f.length) return;
    const activo = document.activeElement;
    const primero = f[0];
    const ultimo = f[f.length - 1];
    if (e.shiftKey && (activo === primero || activo === titulo.current || !f.includes(activo as HTMLElement))) {
      e.preventDefault();
      ultimo.focus();
    } else if (!e.shiftKey && (activo === ultimo || !dialogo.current?.contains(activo))) {
      e.preventDefault();
      primero.focus();
    }
  };

  const zarpar = useCallback(async (pais: country_info) => {
    set_fase('cargando');
    set_aviso('');
    let datos: Pick<partida, 'run_id' | 'semilla' | 'nivel'> = { run_id: null, semilla: random_seed(), nivel: pais.level };
    if (hay_sesion()) {
      try {
        const r = await iniciar(pais.name_en);
        datos = { run_id: r.run_id, semilla: r.seed, nivel: r.level };
      } catch (e) {
        set_aviso(
          e instanceof api_error && e.status === 401
            ? 'Inicia sesión de nuevo para guardar tu progreso'
            : 'No se pudo conectar con el servidor: esta ruta se juega sin guardar.',
        );
      }
    } else set_aviso('Sin sesión online: puede jugar, pero el progreso no se guarda.');
    set_partida({ pais, ...datos, clave: Date.now() });
    set_fase('jugando');
  }, []);

  /** Envía la ruta al servidor; actualiza la pantalla final con el resultado o con el motivo del fallo. */
  const guardar = useCallback(async (run_id: string, base: Omit<cierre, 'guardado' | 'fallo'>) => {
    set_cierre({ ...base, guardado: 'guardando' });
    try {
      const r = await finalizar(run_id, base.fin.disparos, base.fin.carriles);
      set_cierre({ ...base, guardado: 'si', puntos: r.score, estrellas: r.stars, conquistado: r.conquistado });
      if (r.progreso) set_avance((a) => ({ ...a, [r.progreso!.country]: r.progreso! }));
    } catch (e) {
      set_cierre({ ...base, guardado: 'error', fallo: describir_fallo_guardado(e) });
    }
  }, []);

  const al_terminar = useCallback(
    async (fin: fin_ruta) => {
      const p = partida;
      if (!p) return;
      const base = { fin, conquistado: fin.resultado.completada, puntos: fin.resultado.puntos, estrellas: fin.resultado.estrellas };
      set_fase('fin');
      if (!p.run_id) {
        set_cierre({ ...base, guardado: 'no' });
        return;
      }
      await guardar(p.run_id, base);
    },
    [partida, guardar],
  );

  const reintentar_guardado = () => {
    if (!partida?.run_id || !cierre) return;
    hay_sesion(); // por si se inició sesión de nuevo en otra pestaña
    const { guardado: _g, fallo: _f, ...base } = cierre;
    void guardar(partida.run_id, base);
  };

  const victoria = cierre?.fin.resultado.completada ?? false;
  const conquistados = useMemo(() => new Set(Object.values(avance).filter((p) => p.conquered_at).map((p) => p.country)), [avance]);

  if (fase === 'cargando')
    return (
      <p data-testid="historia-cargando" role="status" className="panel p-6 text-center text-radar-300">
        Preparando la ruta…
      </p>
    );

  if ((fase === 'jugando' || fase === 'fin') && partida) {
    return (
      <div data-testid="screen-historia-ruta" className="relative mx-auto w-full max-w-4xl">
        {aviso && (
          <p data-testid="historia-aviso" role="status" className="mb-2 rounded border border-amber-400/50 p-2 text-xs text-amber-400">
            {aviso}
          </p>
        )}
        <HistoriaJuego key={partida.clave} pais={partida.pais.name_es} semilla={partida.semilla} nivel={partida.nivel} velocidad={velocidad} on_fin={al_terminar} />
        {fase === 'fin' && cierre && (
          <div
            ref={dialogo}
            role="dialog"
            aria-modal="true"
            aria-labelledby="historia-fin-titulo"
            data-testid="historia-fin"
            data-resultado={victoria ? 'victoria' : 'derrota'}
            onKeyDown={teclas_dialogo}
            className="fixed inset-0 z-30 overflow-y-auto bg-radar-950 lg:bg-black/80"
          >
            <div className="flex min-h-full items-center justify-center p-3">
              <div className={`panel flex max-h-[calc(100dvh-1.5rem)] w-full max-w-sm flex-col bg-radar-950 p-4 text-center ${victoria ? '' : 'border-red-500/70'}`}>
                <div className="min-h-0 overflow-y-auto">
                  <h2
                    id="historia-fin-titulo"
                    ref={titulo}
                    tabIndex={-1}
                    data-testid="historia-fin-titulo"
                    className={`font-display text-2xl font-black uppercase outline-none ${victoria ? 'text-radar-300' : 'text-red-400'}`}
                  >
                    {victoria ? `¡${partida.pais.name_es} conquistado!` : 'Derrota'}
                  </h2>
                  <p className="mt-1 text-sm text-radar-400">{victoria ? 'Ruta completada' : cierre.fin.resultado.casco <= 0 ? 'El casco no resistió' : 'El jefe seguía en pie'}</p>
                  <p data-testid="historia-fin-estrellas" role="img" aria-label={`${cierre.estrellas} de 3 estrellas`} className="my-2 text-3xl">
                    {[0, 1, 2].map((i) => (
                      <span key={i} className={i < cierre.estrellas ? 'text-amber-400' : 'text-slate-400'}>
                        {i < cierre.estrellas ? '★' : '☆'}
                      </span>
                    ))}
                  </p>
                  <dl className="grid grid-cols-2 gap-1 text-sm">
                    <dt className="text-radar-400">Puntos</dt>
                    <dd data-testid="historia-fin-puntos" className="font-bold tabular-nums text-amber-400">{cierre.puntos}</dd>
                    <dt className="text-radar-400">Casco</dt>
                    <dd>{cierre.fin.resultado.casco} / 5</dd>
                    <dt className="text-radar-400">Precisión</dt>
                    <dd>{cierre.fin.resultado.disparos ? Math.round((cierre.fin.resultado.aciertos / cierre.fin.resultado.disparos) * 100) : 0}%</dd>
                  </dl>
                  <p
                    data-testid="historia-fin-guardado"
                    data-estado={cierre.guardado}
                    role={cierre.guardado === 'error' ? 'alert' : 'status'}
                    className={`mt-2 text-xs ${cierre.guardado === 'error' ? 'text-amber-400' : 'text-radar-400'}`}
                  >
                    {cierre.guardado === 'si'
                      ? 'Progreso guardado en su cuenta.'
                      : cierre.guardado === 'guardando'
                        ? 'Guardando el resultado…'
                        : cierre.guardado === 'error'
                          ? cierre.fallo?.mensaje
                          : 'Resultado sin guardar.'}
                  </p>
                  {cierre.guardado === 'error' && cierre.fallo?.reintentable && (
                    <button type="button" data-testid="historia-reintentar-guardado" className="btn mt-2 min-h-11 w-full" onClick={reintentar_guardado}>
                      Reintentar guardado
                    </button>
                  )}
                </div>
                <div className="mt-3 flex shrink-0 flex-col gap-2 sm:flex-row">
                  <button type="button" data-testid="historia-reintentar" className="btn btn-primary min-h-11 flex-1" onClick={() => void zarpar(partida.pais)}>
                    Reintentar
                  </button>
                  <button type="button" data-testid="historia-volver" className="btn min-h-11 flex-1" onClick={() => set_fase('paises')}>
                    Volver al mapa
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  const info = elegido ? avance[elegido.name_en] : undefined;
  return (
    <div data-testid="screen-historia" className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <WorldMap
        selected_name={elegido?.name_en ?? null}
        on_select={set_elegido}
        title="Modo historia — elija el país que quiere conquistar"
        conquered_names={conquistados}
      />
      <section data-testid="historia-panel" aria-label="País elegido" className="panel flex flex-col gap-3 p-3">
        <div className="text-xs uppercase tracking-[0.25em] text-radar-400">Conquista los mares</div>
        <label className="text-sm">
          <span className="mb-1 block text-radar-400">País</span>
          <select
            ref={select_pais}
            data-testid="historia-select-pais"
            className="w-full rounded border border-radar-600 bg-radar-950 p-2 text-radar-200"
            value={elegido?.name_en ?? ''}
            onChange={(e) => set_elegido(find_country_by_name_en(e.target.value) ?? null)}
          >
            <option value="">Seleccione…</option>
            {paises.map((c) => (
              <option key={c.name_en} value={c.name_en}>
                {c.name_es}
                {conquistados.has(c.name_en) ? ' ✔' : ''}
              </option>
            ))}
          </select>
        </label>
        {elegido ? (
          <div data-testid="historia-pais" className="text-sm">
            <div className="text-lg font-bold uppercase text-radar-300">{elegido.name_es}</div>
            <div>
              Nivel {elegido.level} — {level_labels[elegido.level]}
            </div>
            <div data-testid="historia-estado" className={conquistados.has(elegido.name_en) ? 'text-amber-400' : 'text-radar-400'}>
              {conquistados.has(elegido.name_en) ? `Conquistado · mejor ${info?.best_score ?? 0} pts · ${estrellas(info?.stars ?? 0)}` : 'Sin conquistar'}
            </div>
          </div>
        ) : (
          <p className="text-sm text-radar-400">Toque un país en el mapa o elíjalo en la lista.</p>
        )}
        {!hay_sesion() && <p className="text-xs text-radar-400">Sin sesión online el progreso no se guarda.</p>}
        <button type="button" data-testid="historia-zarpar" disabled={!elegido} className="btn btn-primary min-h-11 disabled:opacity-40" onClick={() => elegido && void zarpar(elegido)}>
          ⚓ Zarpar
        </button>
        <button type="button" data-testid="historia-salir" className="btn min-h-11" onClick={on_exit}>
          Salir del modo historia
        </button>
      </section>
    </div>
  );
}
