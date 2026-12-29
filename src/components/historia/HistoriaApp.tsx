import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import WorldMap from '../WorldMap';
import { attackable_countries, find_country_by_name_en, level_labels, type country_info } from '../../services/countries';
import { random_seed } from '../../engine/rng';
import type { equipo_ruta } from '../../engine/historia';
import { estrellas_totales, orden_campana, paises_desbloqueados, puntos_totales, siguiente_a_desbloquear } from '../../engine/historia/campana';
import { id_motor } from '../../engine/artefactos/equipo';
import { api_error } from '../../online/http';
import { finalizar, hay_sesion, iniciar, progreso, type pais_progreso } from '../../online/historia/api';
import AvisoSesionCaducada, { use_sesion_caducada } from '../../online/auth/AvisoSesionCaducada';
import EquipoSelector from '../../online/artefactos/EquipoSelector';
import { t as textos_art, moneda, nombre_item } from '../../online/artefactos/textos';
import { useIdiomaOpcional } from '../../i18n/contexto';
import { icono_poder, poderes_orden } from './poderes';
import type { anclas_fin, linea_equipo_api } from '../../online/artefactos/types';
import HistoriaJuego, { type fin_ruta } from './HistoriaJuego';
import { use_pantalla_completa, type pantalla_completa } from './pantalla_completa';
import { use_proteger_partida } from '../../hooks/use_proteger_partida';
import type { partida_guardada, partida_historia } from '../../services/partida_en_curso';

type fase = 'paises' | 'cargando' | 'jugando' | 'fin';

interface partida {
  pais: country_info;
  run_id: string | null;
  semilla: number;
  nivel: 1 | 2 | 3;
  clave: number;
  /** Consumibles llevados (solo si el servidor aceptó el equipo al iniciar). */
  equipo?: equipo_ruta;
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
  /** Países que esta conquista acaba de abrir (campaña). */
  nuevos?: string[];
  puntos_totales?: number;
  /** Premio en Anclas de esta ruta (si el servidor lo informó). */
  anclas?: anclas_fin;
}

/** Datos de campaña que manda el servidor (si no los manda, se calculan aquí con campana.ts). */
interface campana_servidor {
  desbloqueados?: string[];
  puntos?: number;
  estrellas?: number;
}

/** Progreso de esta pestaña cuando no hay sesión: sobrevive al cambio de modo pero no a recargar (no se guarda). */
let progreso_local: Record<string, pais_progreso> = {};

/** Solo pruebas (nunca en producción): `?historia_desbloquear=todos` abre todos los países en el cliente. */
function desbloqueo_forzado(): boolean {
  if (import.meta.env.VITE_APP_ENV === 'production') return false;
  try {
    return new URLSearchParams(window.location.search).get('historia_desbloquear') === 'todos';
  } catch {
  return false;
  }
}

const conquistados_de = (a: Record<string, pais_progreso>) => Object.values(a).filter((p) => p.conquered_at).map((p) => p.country);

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

export interface historia_app_props {
  on_exit: () => void;
  /** Lleva al acceso online (iniciar sesión o registrarse) y vuelve aquí al terminar. Sin él (online apagado) no se ofrece. */
  on_login?: () => void;
  /** Abre el ranking global (pestaña «Global»); pide iniciar sesión si no la hay. */
  on_ver_ranking?: () => void;
  /** Recarga de la página: vuelve al selector con el mismo país y avisa si había una ruta corriendo. */
  restaurada?: partida_historia | null;
  /** Avisa a la app de lo que hay que conservar al recargar (`null` = nada). */
  on_persistir?: (partida: partida_guardada | null) => void;
}

/**
 * Contenedor persistente del modo historia: es el elemento que se lleva a pantalla completa (real o CSS), así que no se
 * vuelve a montar al alternar ni al pasar de mapa a ruta: la partida en curso no se pierde.
 */
export default function HistoriaApp(props: historia_app_props) {
  const raiz = useRef<HTMLDivElement>(null);
  const pc = use_pantalla_completa(raiz);
  return (
    <div ref={raiz} data-testid="historia-raiz" data-modo-pantalla={pc.modo} className={pc.completa ? 'hist-raiz-completa' : undefined}>
      <HistoriaFlujo {...props} pc={pc} />
    </div>
  );
}

function HistoriaFlujo({ on_exit, on_login, on_ver_ranking, restaurada = null, on_persistir, pc }: historia_app_props & { pc: pantalla_completa }) {
  const idioma = useIdiomaOpcional();
  const [fase, set_fase] = useState<fase>('paises');
  const [elegido, set_elegido] = useState<country_info | null>(() => (restaurada?.pais ? find_country_by_name_en(restaurada.pais) ?? null : null));
  const [partida, set_partida] = useState<partida | null>(null);
  const [cierre, set_cierre] = useState<cierre | null>(null);
  const [avance, set_avance] = useState<Record<string, pais_progreso>>(() => (hay_sesion() ? {} : progreso_local));
  const [servidor, set_servidor] = useState<campana_servidor>({});
  const [aviso_mapa, set_aviso_mapa] = useState(restaurada?.ruta_en_curso ? 'La ruta se reinició al recargar.' : '');
  const [equipo, set_equipo] = useState<linea_equipo_api[]>([]);
  const abrir_todo = useMemo(desbloqueo_forzado, []);
  const [aviso, set_aviso] = useState('');
  /** La sesión caducó sin remedio: se avisa en lugar de mostrar ceros o el aviso de «regístrate». */
  const sesion_caducada = use_sesion_caducada();
  const titulo = useRef<HTMLHeadingElement>(null);
  const dialogo = useRef<HTMLDivElement>(null);
  const select_pais = useRef<HTMLSelectElement>(null);
  const jugo = useRef(false);
  const velocidad = useMemo(velocidad_rapida, []);
  const paises = useMemo(() => [...attackable_countries].sort((a, b) => a.name_es.localeCompare(b.name_es, 'es')), []);

  // Ruta corriendo: antes de recargar o cerrar el navegador pide confirmación (la ruta no se puede reanudar a medias).
  const ruta_corriendo = fase === 'cargando' || fase === 'jugando';
  use_proteger_partida(ruta_corriendo);

  // Para la recarga solo se conserva el país (y si había ruta corriendo, para avisar); nunca el avance de la ruta.
  const pais_a_conservar = ruta_corriendo ? (partida?.pais.name_en ?? elegido?.name_en ?? null) : (elegido?.name_en ?? null);
  useEffect(() => {
    on_persistir?.(pais_a_conservar ? { modo: 'historia', pais: pais_a_conservar, ruta_en_curso: ruta_corriendo } : null);
  }, [pais_a_conservar, ruta_corriendo, on_persistir]);
  useEffect(() => () => on_persistir?.(null), [on_persistir]);

  useEffect(() => {
    if (!hay_sesion()) return;
    let vivo = true;
    progreso()
      .then((r) => {
        if (!vivo) return;
        set_avance(Object.fromEntries(r.paises.map((p) => [p.country, p])));
        set_servidor({ desbloqueados: r.desbloqueados, puntos: r.puntos_totales, estrellas: r.estrellas_totales });
      })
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
    set_aviso_mapa('');
    let datos: Pick<partida, 'run_id' | 'semilla' | 'nivel' | 'equipo'> = { run_id: null, semilla: random_seed(), nivel: pais.level };
    if (hay_sesion()) {
      try {
        const r = await iniciar(pais.name_en, equipo);
        datos = {
          run_id: r.run_id,
          semilla: r.seed,
          nivel: r.level,
          ...(equipo.length > 0 ? { equipo: Object.fromEntries(equipo.map((l) => [id_motor(l.item_id), l.qty])) as equipo_ruta } : {}),
        };
      } catch (e) {
        if (e instanceof api_error && e.status === 403 && e.code === 'country_locked') {
          // El servidor manda: ese país sigue cerrado (el cliente iba desfasado). Se vuelve al mapa sin jugar.
          set_aviso_mapa('Ese país aún está bloqueado: conquiste otros países para abrirlo.');
          set_fase('paises');
          return;
        }
        if (e instanceof api_error && (e.code === 'not_owned' || e.code === 'loadout_invalid')) {
          // El equipo declarado ya no es válido (existencias distintas): se vuelve al mapa para elegirlo de nuevo.
          set_aviso_mapa(e.code === 'not_owned' ? textos_art.equipo.sin_stock : textos_art.equipo.invalido);
          set_fase('paises');
          return;
        }
        set_aviso(
          e instanceof api_error && e.status === 401
            ? 'Inicia sesión de nuevo para guardar tu progreso'
            : 'No se pudo conectar con el servidor: esta ruta se juega sin guardar.',
        );
      }
    } else set_aviso('Sin sesión online: puede jugar, pero el progreso no se guarda.');
    set_partida({ pais, ...datos, clave: Date.now() });
    set_fase('jugando');
  }, [equipo]);

  /** Envía la ruta al servidor; actualiza la pantalla final con el resultado o con el motivo del fallo. */
  const guardar = useCallback(async (run_id: string, base: Omit<cierre, 'guardado' | 'fallo'>) => {
    set_cierre({ ...base, guardado: 'guardando' });
    try {
      const r = await finalizar(run_id, base.fin.disparos, base.fin.carriles, base.fin.usos);
      set_cierre({ ...base, guardado: 'si', puntos: r.score, estrellas: r.stars, conquistado: r.conquistado, nuevos: r.desbloqueados_nuevos ?? [], puntos_totales: r.puntos_totales, anclas: r.anclas });
      if (r.progreso) set_avance((a) => ({ ...a, [r.progreso!.country]: r.progreso! }));
      set_servidor((v) => ({
        ...v,
        desbloqueados: v.desbloqueados ? [...new Set([...v.desbloqueados, ...(r.desbloqueados_nuevos ?? [])])] : v.desbloqueados,
        puntos: r.puntos_totales ?? v.puntos,
      }));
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
        // Sin guardar en la cuenta: la campaña se calcula aquí con el progreso de esta pestaña.
        let nuevos: string[] = [];
        let total: number | undefined;
        if (!hay_sesion() && fin.resultado.completada) {
          const previo = progreso_local[p.pais.name_en];
          const hecho: pais_progreso = {
            country: p.pais.name_en,
            conquered_at: previo?.conquered_at ?? new Date().toISOString(),
            best_score: Math.max(previo?.best_score ?? 0, Math.round(fin.resultado.puntos)),
            best_time_ms: Math.min(previo?.best_time_ms ?? Infinity, fin.resultado.duracion_ms),
            stars: Math.max(previo?.stars ?? 0, fin.resultado.estrellas),
          };
          const antes = paises_desbloqueados(conquistados_de(progreso_local));
          progreso_local = { ...progreso_local, [hecho.country]: hecho };
          nuevos = paises_desbloqueados(conquistados_de(progreso_local)).filter((c) => !antes.includes(c));
          total = puntos_totales(Object.values(progreso_local));
          set_avance(progreso_local);
        }
        set_cierre({ ...base, guardado: 'no', nuevos, puntos_totales: total });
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
  const conquistados = useMemo(() => new Set(conquistados_de(avance)), [avance]);
  const total_paises = useMemo(() => orden_campana().length, []);
  /** Países abiertos: los del servidor si los mandó; si no, se calculan con campana.ts. Los conquistados siempre cuentan. */
  const desbloqueados = useMemo(() => {
    if (abrir_todo) return new Set(orden_campana());
    return new Set([...(servidor.desbloqueados ?? paises_desbloqueados([...conquistados])), ...conquistados]);
  }, [abrir_todo, servidor.desbloqueados, conquistados]);
  const filas_conquistadas = useMemo(() => Object.values(avance).filter((p) => p.conquered_at), [avance]);
  const pts_totales = servidor.puntos ?? puntos_totales(filas_conquistadas);
  const est_totales = servidor.estrellas ?? estrellas_totales(filas_conquistadas);
  const siguientes = useMemo(() => siguiente_a_desbloquear([...conquistados]), [conquistados]);
  const bloqueado = (name_en: string) => !desbloqueados.has(name_en);

  if (fase === 'cargando')
    return (
      <p data-testid="historia-cargando" role="status" className="panel p-6 text-center text-radar-300">
        Preparando la ruta…
      </p>
    );

  if ((fase === 'jugando' || fase === 'fin') && partida) {
    return (
      <div data-testid="screen-historia-ruta" className={pc.completa ? 'relative flex h-full min-h-0 w-full flex-col' : 'relative mx-auto w-full max-w-4xl'}>
        {aviso && (
          <p data-testid="historia-aviso" role="status" className="hist-aviso mb-2 rounded border border-amber-400/50 p-2 text-xs text-amber-400">
            {aviso}
          </p>
        )}
        <HistoriaJuego key={partida.clave} pais={partida.pais.name_es} equipo={partida.equipo} semilla={partida.semilla} nivel={partida.nivel} velocidad={velocidad} on_fin={al_terminar} pc={pc} />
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
                    {cierre.fin.resultado.recogidos.reparacion + cierre.fin.resultado.recogidos.radio > 0 && (
                      <>
                        <dt className="text-radar-400">Cajas</dt>
                        <dd data-testid="historia-fin-cajas">
                          ❤ {cierre.fin.resultado.recogidos.reparacion} · 📻 {cierre.fin.resultado.recogidos.radio} · Radios lanzados {cierre.fin.resultado.radios_usados}
                        </dd>
                      </>
                    )}
                  </dl>
                  <div data-testid="historia-fin-usos" data-usos={cierre.fin.usos.length} className="mt-2 text-xs text-radar-300">
                    <p className="font-bold text-radar-200">{textos_art.historia.usos_titulo}</p>
                    {cierre.fin.usos.length === 0 ? (
                      <p>{textos_art.historia.usos_ninguno}</p>
                    ) : (
                      <ul>
                        {cierre.fin.usos.map((u, i) => {
                          const poder = poderes_orden.find((p) => p === u.item);
                          const id = poder ? ({ escudo: 'escudo', fuego: 'poder_fuego', hielo: 'poder_hielo', rayo: 'poder_rayo', corrosion: 'poder_corrosion' } as const)[poder] : (u.item ?? 'radio');
                          return (
                            <li key={i} data-item={u.item ?? 'radio'}>
                              <span aria-hidden>{poder ? icono_poder[poder] : u.item === 'reparacion' ? '❤' : '📻'} </span>
                              {nombre_item(id, idioma)} · {(u.t / 1000).toFixed(1).replace('.', ',')} s
                              {poder === 'escudo' && cierre.fin.resultado.impactos_absorbidos > 0 ? ` · absorbió ${cierre.fin.resultado.impactos_absorbidos}` : ''}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                  {cierre.nuevos && cierre.nuevos.length > 0 && (
                    <div data-testid="historia-fin-desbloqueo" role="status" className="mt-2 rounded border border-amber-400/60 p-2 text-sm text-amber-300">
                      <p className="font-bold">¡Nuevo país desbloqueado!</p>
                      <p data-testid="historia-fin-desbloqueados">{cierre.nuevos.map((n) => find_country_by_name_en(n)?.name_es ?? n).join(', ')}</p>
                    </div>
                  )}
                  {cierre.puntos_totales !== undefined && (
                    <p data-testid="historia-fin-total" className="mt-1 text-xs text-radar-300">
                      Puntos de historia: <b className="tabular-nums text-amber-400">{cierre.puntos_totales}</b>
                    </p>
                  )}
                  {cierre.anclas && (cierre.anclas.ganados > 0 || Object.keys(cierre.anclas.devueltos ?? {}).length > 0) && (
                    <div data-testid="historia-fin-anclas" role="status" data-ganados={cierre.anclas.ganados} className="mt-2 rounded border border-amber-400/60 p-2 text-sm text-amber-300">
                      {cierre.anclas.ganados > 0 && (
                        <p className="font-bold">
                          <span aria-hidden>{moneda.simbolo} </span>
                          {textos_art.historia.ganadas(cierre.anclas.ganados)}
                        </p>
                      )}
                      {cierre.anclas.tope_diario && <p data-testid="historia-fin-anclas-tope" className="text-xs">{textos_art.historia.tope}</p>}
                      <p className="text-xs">{textos_art.historia.balance(cierre.anclas.balance)}</p>
                      {Object.keys(cierre.anclas.devueltos ?? {}).length > 0 && (
                        <p data-testid="historia-fin-devueltos" className="text-xs">
                          {textos_art.historia.devueltos}:{' '}
                          {Object.entries(cierre.anclas.devueltos)
                            .map(([id, n]) => `${nombre_item(id, idioma)} ×${n}`)
                            .join(', ')}
                        </p>
                      )}
                    </div>
                  )}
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
                  {cierre.guardado === 'no' && !hay_sesion() && (
                    <div data-testid="historia-fin-registro" role="note" className="mt-2 rounded border border-amber-400/70 bg-amber-400/10 p-2 text-xs text-amber-300">
                      <p className="font-bold">Tu resultado NO se guardó. Regístrate para conservar tu progreso.</p>
                      {on_login && (
                        <button type="button" data-testid="historia-fin-login" className="btn btn-primary mt-2 min-h-11 w-full" onClick={on_login}>
                          Iniciar sesión / Registrarse
                        </button>
                      )}
                    </div>
                  )}
                  {on_ver_ranking && (
                    <button type="button" data-testid="historia-fin-ranking" className="btn mt-2 min-h-11 w-full border-amber-400/60 text-amber-300" onClick={on_ver_ranking}>
                      🌍 Ver ranking global
                    </button>
                  )}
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
        locked_names={new Set(orden_campana().filter(bloqueado))}
      />
      <section data-testid="historia-panel" aria-label="País elegido" className="panel flex flex-col gap-3 p-3">
        <div className="text-xs uppercase tracking-[0.25em] text-radar-400">Conquista los mares</div>
        {sesion_caducada ? (
          <AvisoSesionCaducada on_login={on_login} />
        ) : (
        <div data-testid="historia-totales" className="grid grid-cols-3 gap-1 text-center text-xs">
          <div className="rounded border border-radar-600 p-1">
            <div className="text-radar-400">Puntos</div>
            <b data-testid="historia-puntos-totales" className="tabular-nums text-amber-400">{pts_totales}</b>
          </div>
          <div className="rounded border border-radar-600 p-1">
            <div className="text-radar-400">Estrellas</div>
            <b data-testid="historia-estrellas-totales" className="tabular-nums text-amber-400">★ {est_totales}</b>
          </div>
          <div className="rounded border border-radar-600 p-1">
            <div className="text-radar-400">Conquistados</div>
            <b data-testid="historia-conquistados-total" className="tabular-nums">{conquistados.size} de {total_paises}</b>
          </div>
        </div>
        )}
        {aviso_mapa && (
          <p data-testid="historia-aviso-mapa" role="alert" className="rounded border border-amber-400/50 p-2 text-xs text-amber-400">
            {aviso_mapa}
          </p>
        )}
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
              <option key={c.name_en} value={c.name_en} disabled={bloqueado(c.name_en)} data-estado={bloqueado(c.name_en) ? 'bloqueado' : conquistados.has(c.name_en) ? 'conquistado' : 'abierto'}>
                {bloqueado(c.name_en) ? '🔒 ' : ''}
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
            <div
              data-testid="historia-estado"
              data-estado={bloqueado(elegido.name_en) ? 'bloqueado' : conquistados.has(elegido.name_en) ? 'conquistado' : 'abierto'}
              className={conquistados.has(elegido.name_en) ? 'text-amber-400' : bloqueado(elegido.name_en) ? 'text-red-300' : 'text-radar-300'}
            >
              {conquistados.has(elegido.name_en)
                ? `Conquistado · mejor ${info?.best_score ?? 0} pts · ${estrellas(info?.stars ?? 0)}`
                : bloqueado(elegido.name_en)
                  ? '🔒 Bloqueado: conquiste otros países para abrirlo'
                  : 'Disponible · sin conquistar'}
            </div>
          </div>
        ) : (
          <p className="text-sm text-radar-400">Toque un país en el mapa o elíjalo en la lista.</p>
        )}
        {siguientes.length > 0 && !abrir_todo && (
          <p data-testid="historia-siguientes" className="text-xs text-radar-400">
            Al conquistar un país se abren: {siguientes.map((n) => find_country_by_name_en(n)?.name_es ?? n).join(', ')}.
          </p>
        )}
        {hay_sesion() && <EquipoSelector value={equipo} on_change={set_equipo} />}
        {!hay_sesion() && !sesion_caducada && (
          <div data-testid="historia-aviso-registro" role="note" className="rounded border-2 border-amber-400 bg-amber-400/10 p-2 text-xs text-amber-300">
            <p className="font-bold">Para guardar tu avance y tu progreso debes registrarte o iniciar sesión.</p>
            <p className="mt-1 text-amber-300/80">Sin cuenta puedes jugar, pero el progreso se pierde al recargar.</p>
            {on_login && (
              <button type="button" data-testid="historia-login" className="btn btn-primary mt-2 min-h-11 w-full" onClick={on_login}>
                Iniciar sesión / Registrarse
              </button>
            )}
          </div>
        )}
        {on_ver_ranking && (
          <button type="button" data-testid="historia-ver-ranking" className="btn min-h-11 border-amber-400/60 text-amber-300" onClick={on_ver_ranking}>
            🌍 Ver ranking global
          </button>
        )}
        <button type="button" data-testid="historia-zarpar" disabled={!elegido || bloqueado(elegido.name_en)} className="btn btn-primary min-h-11 disabled:opacity-40" onClick={() => elegido && void zarpar(elegido)}>
          ⚓ Zarpar
        </button>
        <button type="button" data-testid="historia-salir" className="btn min-h-11" onClick={on_exit}>
          Salir del modo historia
        </button>
      </section>
    </div>
  );
}
