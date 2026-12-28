import { useCallback, useEffect, useRef, useState } from 'react';
import { calcular_estrellas, dt_s, pantalla_barco, precision_de, proyectar, proyectar_caja, radio_enfriamiento_ms, reparacion_enfriamiento_ms, Simulacion, type equipo_ruta, type evento_sim, type ResultadoRuta } from '../../engine/historia';
import { bot_jugar } from '../../engine/historia/bot';
import { play_boom, play_cannon, play_missile_launch, play_powerup } from '../../services/sound_engine';
import { supports_webgl } from '../../services/ship_models';
import { use_voice_control, VOICE_LANG } from '../../hooks/use_voice_control';
import type { evento_carril, evento_disparo, evento_uso } from '../../online/historia/api';
import { analizar_orden, ayuda_ordenes, elegir_objetivo, nombre_objetivo } from './ordenes_voz';
import { items as textos_items } from '../../online/artefactos/textos';
import HudHistoria, { type instantanea_hud } from './HudHistoria';
import { Escena2D } from './escena2d';
import { Escena3D } from './escena3d';
import BotonPantallaCompleta from './BotonPantallaCompleta';
import type { pantalla_completa } from './pantalla_completa';
import type { disparo_dibujado, estadisticas_vista, rafaga_dibujada, vista_historia } from './vista';

/** FPS medio por debajo del cual, sostenido `ventana_fps_ms`, se pasa a calidad reducida. */
export const fps_minimo = 24;
export const ventana_fps_ms = 3000;
const calentamiento_ms = 1000;
/** Deslizamiento horizontal mínimo (px) para cambiar de carril, y recorrido máximo (px) para que siga siendo un toque. */
export const umbral_deslizar_px = 40;
export const umbral_toque_px = 12;
const clave_ayuda = 'ba_historia_ayuda_vista';
const ayuda_pendiente = (): boolean => {
  try {
    return window.localStorage.getItem(clave_ayuda) !== '1';
  } catch {
    return true;
  }
};
const marcar_ayuda_vista = () => {
  try {
    window.localStorage.setItem(clave_ayuda, '1');
  } catch {
    /* sin almacenamiento: la ayuda se seguirá mostrando */
  }
};
const nombre_carril = { '-1': 'izquierdo', '0': 'central', '1': 'derecho' } as const;
const interactivo = 'button, a[href], input, select, textarea, summary, [role="button"]';

interface gesto {
  id: number;
  /** Ancla del deslizamiento (se reinicia tras cada cambio de carril) y origen del toque, en píxeles. */
  ax: number;
  ay: number;
  sx: number;
  sy: number;
  /** Punto del toque en coordenadas normalizadas de la escena. */
  nx: number;
  ny: number;
  recorrido: number;
  deslizo: boolean;
}

export interface fin_ruta {
  resultado: ResultadoRuta;
  disparos: evento_disparo[];
  carriles: evento_carril[];
  /** Usos de Radio y Reparación (instantes de la ruta). */
  usos: evento_uso[];
}

interface props {
  pais: string;
  /** Consumibles comprados que se llevan (solo si el servidor confirmó el inicio con ese equipo). */
  equipo?: equipo_ruta;
  semilla: number;
  nivel: 1 | 2 | 3;
  /** Solo pruebas (fuera de producción): la ruta corre más deprisa. */
  velocidad?: number;
  on_fin: (fin: fin_ruta) => void;
  /** Pantalla completa (la gestiona `HistoriaApp`: el contenedor no se vuelve a montar, así la partida sigue al alternar). */
  pc?: pantalla_completa;
}

declare global {
  interface Window {
    /** Solo fuera de producción: lectura de objetos y piloto automático para las pruebas E2E. */
    __historia__?: { objetos: () => { id: number; tipo: string; x: number; y: number; vida: number; vida_max: number }[]; autojugar: (on: boolean) => void; casco: () => number; calidad: () => 'alta' | 'reducida'; estadisticas: () => estadisticas_vista | null; barco: () => { x_barco: number; carril: number; pantalla: { x: number; y: number } }; ultimo_disparo: () => (disparo_dibujado & { x_barco: number }) | null; disparos: () => number; cajas: () => { id: number; tipo: string; carril: number; x: number; y: number }[]; bodega: () => number; usos: () => number[]; ultima_rafaga: () => rafaga_dibujada | null; recogidos: () => { reparacion: number; radio: number } };
  }
}

const reducido = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/** Solo pruebas (nunca en producción): `?historia_calidad=alta|reducida` fija la calidad y desactiva el ajuste automático. */
function calidad_forzada(): 'alta' | 'reducida' | null {
  if (import.meta.env.VITE_APP_ENV === 'production') return null;
  try {
    const v = new URLSearchParams(window.location.search).get('historia_calidad');
    return v === 'alta' || v === 'reducida' ? v : null;
  } catch {
    return null;
  }
}

/** Aviso de la ruta con su vencimiento en tiempo de simulación (la pausa lo congela). */
interface aviso_ruta {
  texto: string;
  hasta_ms: number;
}

/** Aviso (texto) que merece un evento de la simulación, o `null`. */
function aviso_de(e: evento_sim): string | null {
  if (e.tipo === 'recogida') return e.caja === 'radio' ? '¡Radio recogido! Tecla R para lanzarlo' : '¡Reparación! +1 de casco';
  if (e.tipo === 'caja_perdida') return e.caja === 'radio' ? 'Caja de Radio perdida: cambie al carril de la caja' : 'Caja de Reparación perdida: cambie al carril de la caja';
  if (e.tipo === 'radio') return e.impactos.length > 0 ? '¡Ráfaga de Radio! 4 misiles' : 'Radio lanzado sin objetivos';
  return null;
}

function instantanea(sim: Simulacion, aviso: aviso_ruta | null = null): instantanea_hud {
  const jefe = sim.jefe;
  const usos_radio = sim.registro_usos.filter((u) => u.item !== 'reparacion');
  const usos_rep = sim.registro_usos.filter((u) => u.item === 'reparacion');
  const ultimo_uso = usos_radio.length > 0 ? usos_radio[usos_radio.length - 1].t : null;
  const ultima_rep = usos_rep.length > 0 ? usos_rep[usos_rep.length - 1].t : null;
  return {
    bodega: sim.bodega,
    enfria_ms: ultimo_uso === null ? 0 : Math.max(0, radio_enfriamiento_ms - (sim.t_ms - ultimo_uso)),
    reparaciones: sim.reparaciones,
    enfria_rep_ms: ultima_rep === null ? 0 : Math.max(0, reparacion_enfriamiento_ms - (sim.t_ms - ultima_rep)),
    mensaje: aviso && sim.t_ms < aviso.hasta_ms ? aviso.texto : null,
    t_ms: Math.min(sim.t_ms, sim.ruta.duracion_ms),
    casco: sim.casco,
    puntos: sim.puntos_objetos,
    precision: precision_de(sim.disparos, sim.aciertos),
    estrellas: calcular_estrellas(sim.casco > 0, sim.casco, sim.disparos, sim.aciertos),
    jefe: jefe ? { vida: jefe.vida, max: jefe.vida_max } : null,
  };
}

export default function HistoriaJuego({ pais, equipo, semilla, nivel, velocidad = 1, on_fin, pc }: props) {
  const completa = pc?.completa ?? false;
  const contenedor = useRef<HTMLDivElement>(null);
  const controles = useRef<HTMLDivElement>(null);
  const [sim_inicial] = useState(() => new Simulacion(semilla, nivel, equipo));
  const sim_ref = useRef<Simulacion>(sim_inicial);
  const vista_ref = useRef<vista_historia | null>(null);
  const puntero = useRef({ x: 0.5, y: 0.6 });
  const pausa = useRef(false);
  const auto = useRef(false);
  const fin_enviado = useRef(false);
  const [hud, set_hud] = useState<instantanea_hud>(() => instantanea(sim_ref.current));
  const [pausado, set_pausado] = useState(false);
  const [sin_webgl, set_sin_webgl] = useState(false);
  const [sobre, set_sobre] = useState(false);
  const [calidad, set_calidad] = useState<'alta' | 'reducida'>(() => calidad_forzada() ?? (reducido() ? 'reducida' : 'alta'));
  const ultimo_disparo = useRef<(disparo_dibujado & { x_barco: number }) | null>(null);
  const gesto_ref = useRef<gesto | null>(null);
  const [ayuda] = useState(ayuda_pendiente);
  const [orden, set_orden] = useState<{ texto: string; resultado: string; ok: boolean } | null>(null);
  const voz_ref = useRef<{ stop: () => void } | null>(null);
  const aviso_ref = useRef<aviso_ruta | null>(null);
  const anotar_ref = useRef<(e: evento_sim[]) => void>(() => undefined);
  const [gira_visto, set_gira_visto] = useState(false);
  const fin_ref = useRef(on_fin);
  fin_ref.current = on_fin;

  const disparar = useCallback((x: number, y: number): boolean => {
    const sim = sim_ref.current;
    if (pausa.current || sim.terminada) return false;
    const antes = sim.eventos.length;
    if (!sim.disparar(x, y)) return false; // recarga de 0,35 s o coordenadas no válidas
    play_cannon();
    const nuevos = sim.eventos.slice(antes);
    // El disparo nace en el cañón del barco en este instante (carril actual o transición), no en un punto fijo.
    vista_ref.current?.efectos(nuevos, sim.x_barco);
    const origen = vista_ref.current?.ultimo_disparo?.();
    if (origen) ultimo_disparo.current = { ...origen, x_barco: sim.x_barco };
    if (nuevos.some((e) => e.tipo === 'derribo')) play_boom();
    return true;
  }, []);

  /** Objeto bajo unas coordenadas normalizadas (misma elipse que usa el servidor para decidir el impacto). */
  const objeto_en = useCallback((x: number, y: number) => {
    let mejor: (typeof sim_ref.current.objetos)[number] | null = null;
    for (const o of sim_ref.current.objetos) {
      const p = proyectar(o);
      if (((x - p.x) / p.rx) ** 2 + ((y - p.y) / p.ry) ** 2 <= 1 && (!mejor || o.z < mejor.z)) mejor = o;
    }
    return mejor;
  }, []);

  /** Espacio/Enter: dispara al objeto bajo la mira y, si no hay ninguno, al más cercano al barco. */
  const disparar_con_teclado = useCallback(() => {
    const sim = sim_ref.current;
    const { x, y } = puntero.current;
    if (objeto_en(x, y)) return disparar(x, y);
    const cercano = elegir_objetivo(sim.objetos, 'cercano');
    if (!cercano) return disparar(x, y);
    const p = proyectar(cercano);
    return disparar(p.x, p.y);
  }, [disparar, objeto_en]);

  /** Anota el aviso (y suena) de los eventos de recompensa; los avisos duran 2,2 s de ruta. */
  const anotar = useCallback((eventos: evento_sim[]) => {
    const sim = sim_ref.current;
    for (const e of eventos) {
      const texto = aviso_de(e);
      if (!texto) continue;
      aviso_ref.current = { texto, hasta_ms: sim.t_ms + 2200 };
      if (e.tipo === 'recogida') play_powerup();
      else if (e.tipo === 'radio') play_missile_launch();
    }
  }, []);

  /** Lanza el Radio (ráfaga de 4 misiles). Devuelve por qué no se pudo, o `ok`. */
  const usar_radio = useCallback((): 'ok' | 'pausa' | 'terminada' | 'sin_radio' | 'enfriando' => {
    const sim = sim_ref.current;
    if (sim.terminada) return 'terminada';
    if (pausa.current) return 'pausa';
    if (sim.bodega <= 0) return 'sin_radio';
    const antes = sim.eventos.length;
    if (!sim.usar_radio()) return 'enfriando';
    const nuevos = sim.eventos.slice(antes);
    vista_ref.current?.efectos(nuevos, sim.x_barco);
    anotar(nuevos);
    if (nuevos.some((e) => e.tipo === 'derribo')) play_boom();
    set_hud(instantanea(sim, aviso_ref.current)); // el HUD refleja ya la bodega y el enfriamiento
    return 'ok';
  }, [anotar]);

  /** Usa una Reparación equipada (+2 de casco, tope 5, enfriamiento 3 s). */
  const usar_reparacion = useCallback((): 'ok' | 'pausa' | 'terminada' | 'sin_reparacion' | 'enfriando' => {
    const sim = sim_ref.current;
    if (sim.terminada) return 'terminada';
    if (pausa.current) return 'pausa';
    if (sim.reparaciones <= 0) return 'sin_reparacion';
    if (!sim.usar_reparacion()) return 'enfriando';
    play_powerup();
    set_hud(instantanea(sim, aviso_ref.current));
    return 'ok';
  }, []);

  anotar_ref.current = anotar;

  const poner_pausa = useCallback((valor: boolean) => {
    pausa.current = valor;
    set_pausado(valor);
  }, []);

  const mover = useCallback((delta: number) => {
    const sim = sim_ref.current;
    if (!pausa.current) sim.cambiar_carril(Math.max(-1, Math.min(1, sim.carril_actual + delta)));
  }, []);

  /** Ejecuta una orden de voz sobre la partida y la anota (con su resultado) para mostrarla. */
  const ejecutar_voz = useCallback(
    (texto: string) => {
      const sim = sim_ref.current;
      const o = analizar_orden(texto);
      let resultado = '';
      let ok = true;
      if (sim.terminada) {
        resultado = 'La ruta ya terminó';
        ok = false;
      } else if (o.tipo === 'desconocida') {
        resultado = `No entendí: «${texto}»`;
        ok = false;
      } else if (o.tipo === 'pausa') {
        poner_pausa(true);
        resultado = 'Pausa';
      } else if (o.tipo === 'continuar') {
        poner_pausa(false);
        resultado = 'Continuar';
      } else if (pausa.current) {
        resultado = 'En pausa: diga «continuar»';
        ok = false;
      } else if (o.tipo === 'radio') {
        const r = usar_radio();
        ok = r === 'ok';
        resultado = r === 'ok' ? 'Radio: ráfaga de 4 misiles' : r === 'sin_radio' ? 'Sin Radio en la bodega' : r === 'enfriando' ? 'Radio enfriándose…' : 'No disponible';
      } else if (o.tipo === 'carril') {
        resultado = sim.cambiar_carril(o.carril) ? `Carril ${nombre_carril[o.carril]}` : `Ya está en el carril ${nombre_carril[o.carril]}`;
      } else {
        const objetivo = elegir_objetivo(sim.objetos, o.objetivo);
        if (!objetivo) {
          resultado = 'Sin objetivo';
          ok = false;
        } else {
          const p = proyectar(objetivo);
          if (disparar(p.x, p.y)) resultado = `Dispara ${nombre_objetivo[o.objetivo]}`;
          else {
            resultado = 'Recargando…';
            ok = false;
          }
        }
      }
      set_orden({ texto, resultado, ok });
    },
    [disparar, poner_pausa, usar_radio],
  );
  const voz = use_voice_control({ lang: VOICE_LANG, on_transcript: ejecutar_voz });
  voz_ref.current = voz;

  useEffect(() => {
    const el = contenedor.current;
    if (!el) return;
    const sim = sim_ref.current;
    const forzada = calidad_forzada();
    const opciones = { reducido: forzada ? forzada === 'reducida' : reducido() };
    let vista: vista_historia;
    try {
      if (!supports_webgl()) throw new Error('sin webgl');
      vista = new Escena3D(el, opciones);
    } catch {
      set_sin_webgl(true);
      vista = new Escena2D(el, opciones);
    }
    vista_ref.current = vista;
    let calidad_actual: 'alta' | 'reducida' = opciones.reducido ? 'reducida' : 'alta';
    // La escena y sus controles entran en pantalla al zarpar (móvil: sin tener que buscarlos) y el teclado queda en la escena.
    el.scrollIntoView?.({ block: 'nearest' });
    controles.current?.scrollIntoView?.({ block: 'nearest' });
    el.focus({ preventScroll: true });

    let marco = 0;
    let ultimo = performance.now();
    let acc = 0;
    let hud_t = 0;
    // Medidor de FPS reales: ventanas de 3 s tras 1 s de calentamiento (compilación de shaders). Solo afecta al dibujo.
    const inicio_fps = ultimo;
    let ventana_ini = 0;
    let ventana_n = 0;
    let anterior = ultimo;
    const bucle = (ahora: number) => {
      marco = requestAnimationFrame(bucle);
      if (!forzada && calidad_actual === 'alta' && ahora - inicio_fps > calentamiento_ms) {
        if (ahora - anterior > 500 || ventana_ini === 0) {
          // Pestaña oculta o cuadro congelado: no cuenta como rendimiento de la escena.
          ventana_ini = ahora;
          ventana_n = 0;
        } else {
          ventana_n++;
          if (ahora - ventana_ini >= ventana_fps_ms) {
            if ((ventana_n * 1000) / (ahora - ventana_ini) < fps_minimo) {
              calidad_actual = 'reducida';
              vista.calidad_reducida?.();
              set_calidad('reducida');
            }
            ventana_ini = ahora;
            ventana_n = 0;
          }
        }
      }
      anterior = ahora;
      const dt = Math.min(0.1, (ahora - ultimo) / 1000);
      ultimo = ahora;
      if (!pausa.current && !sim.terminada) {
        acc += dt * velocidad;
        let pasos = 0;
        while (acc >= dt_s && !sim.terminada && pasos++ < 600) {
          if (auto.current) {
            const radios = sim.radios_usados;
            bot_jugar(sim);
            if (sim.radios_usados !== radios) {
              // El piloto automático también lanza la ráfaga: se dibuja (el `paso` siguiente limpia los eventos).
              vista.efectos(sim.eventos, sim.x_barco);
              anotar_ref.current(sim.eventos);
            }
          }
          sim.paso();
          if (sim.eventos.length) {
            vista.efectos(sim.eventos, sim.x_barco);
            anotar_ref.current(sim.eventos);
            if (sim.eventos.some((e) => e.tipo === 'choque' || e.tipo === 'derribo')) play_boom();
          }
          acc -= dt_s;
        }
      }
      vista.actualizar(sim, dt);
      hud_t += dt;
      if (hud_t > 0.1 || sim.terminada) {
        hud_t = 0;
        set_hud(instantanea(sim, aviso_ref.current));
      }
      if (sim.terminada && !fin_enviado.current) {
        fin_enviado.current = true;
        voz_ref.current?.stop(); // el micrófono no queda encendido al terminar la ruta
        marcar_ayuda_vista();
        fin_ref.current({ resultado: sim.resultado(), disparos: sim.registro_disparos, carriles: sim.registro_carriles, usos: sim.registro_usos });
      }
    };
    marco = requestAnimationFrame(bucle);

    if (import.meta.env.VITE_APP_ENV !== 'production') {
      window.__historia__ = {
        objetos: () => sim.objetos.map((o) => ({ id: o.id, tipo: o.tipo, x: proyectar(o).x, y: proyectar(o).y, vida: o.vida, vida_max: o.vida_max })),
        autojugar: (on) => (auto.current = on),
        casco: () => sim.casco,
        barco: () => ({ x_barco: sim.x_barco, carril: sim.carril_actual, pantalla: pantalla_barco(sim.x_barco) }),
        ultimo_disparo: () => ultimo_disparo.current,
        disparos: () => sim.disparos,
        cajas: () => sim.cajas.map((c) => ({ id: c.id, tipo: c.tipo, carril: c.carril, x: proyectar_caja(c).x, y: proyectar_caja(c).y })),
        bodega: () => sim.bodega,
        usos: () => sim.registro_usos.map((u) => u.t),
        ultima_rafaga: () => vista.ultima_rafaga?.() ?? null,
        recogidos: () => ({ ...sim.recogidos }),
        calidad: () => calidad_actual,
        estadisticas: () => vista.estadisticas?.() ?? null,
      };
    }
    return () => {
      cancelAnimationFrame(marco);
      vista.dispose();
      vista_ref.current = null;
      if (window.__historia__) delete window.__historia__;
    };
  }, [velocidad]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.repeat) return; // mantener pulsada una tecla no repite acciones
      const k = e.key.toLowerCase();
      const en_control = (e.target as HTMLElement | null)?.closest?.(interactivo);
      if (e.code === 'Space' || e.key === 'Enter') {
        // Con el foco en un botón, enlace o campo, Espacio/Enter son suyos (activarlo), no un disparo.
        if (en_control) return;
        e.preventDefault();
        disparar_con_teclado();
      } else if (k === 'arrowleft' || k === 'a') mover(-1);
      else if (k === 'arrowright' || k === 'd') mover(1);
      else if (k === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey) usar_radio();
      else if (k === 'e' && !e.ctrlKey && !e.metaKey && !e.altKey) usar_reparacion();
      else if (k === 'escape' || k === 'p') poner_pausa(!pausa.current);
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [disparar_con_teclado, mover, poner_pausa, usar_radio, usar_reparacion]);

  /** Mantener pulsado Enter/Espacio sobre un botón no repite el clic sin control. */
  const sin_repeticion = (e: React.KeyboardEvent) => {
    if (e.repeat) e.preventDefault();
  };

  const hay_cajas = sim_ref.current.ruta.cajas.length > 0 || (equipo?.radio ?? 0) > 0;
  const hay_reparacion = (equipo?.reparacion ?? 0) > 0;
  const listo_rep = hud.reparaciones > 0 && hud.enfria_rep_ms <= 0 && !pausado;
  const listo_radio = hud.bodega > 0 && hud.enfria_ms <= 0 && !pausado;
  const fraccion_enfriamiento = Math.min(1, hud.enfria_ms / radio_enfriamiento_ms);
  const etiqueta_radio =
    hud.enfria_ms > 0
      ? `Radio en enfriamiento: faltan ${(hud.enfria_ms / 1000).toFixed(1).replace('.', ',')} segundos. Bodega ${hud.bodega} de 2`
      : hud.bodega <= 0
        ? 'Radio: la bodega está vacía. Recoja una caja de Radio cambiando a su carril'
        : `Lanzar Radio: ráfaga de 4 misiles. Bodega ${hud.bodega} de 2`;

  const coords = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };

  return (
    <div data-testid="historia-juego" data-completa={completa ? 'true' : 'false'} className={completa ? 'hist-juego flex h-full min-h-0 flex-col gap-1' : 'hist-juego flex flex-col gap-2'}>
      <div className={`panel hist-panel ${completa ? 'p-1.5' : 'p-2'}`}>
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <HudHistoria datos={hud} ruta={sim_ref.current.ruta} pais={pais} compacto={completa} mostrar_bodega={(equipo?.radio ?? 0) > 0} />
          </div>
          {pc && <BotonPantallaCompleta pc={pc} />}
        </div>
        <div className={`hist-voz flex flex-wrap items-center gap-2 border-t border-radar-700 ${completa ? 'mt-1 pt-1' : 'mt-2 pt-2'}`}>
          <button
            type="button"
            data-testid="historia-voz"
            aria-pressed={voz.listening}
            disabled={!voz.supported}
            className={`btn min-h-11 px-3 ${voz.listening ? 'ring-2 ring-amber-400' : ''}`}
            title="Controlar el barco por voz (pide el micrófono al activarlo)"
            onClick={voz.toggle}
          >
            🎤 Voz{voz.listening ? ': escuchando' : ''}
          </button>
          <p data-testid="historia-voz-estado" data-ok={orden ? String(orden.ok) : ''} role="status" aria-live="polite" className={`min-w-0 flex-1 text-xs ${orden && !orden.ok ? 'text-amber-400' : 'text-radar-300'}`}>
            {!voz.supported
              ? 'Su navegador no soporta voz: use los botones, deslice o el teclado.'
              : voz.error
                ? voz.error
                : orden
                  ? `«${orden.texto}» → ${orden.resultado}`
                  : voz.listening
                    ? 'Escuchando… diga una orden.'
                    : 'Voz apagada.'}
          </p>
        </div>
        <details data-testid="historia-voz-ayuda" className={`mt-1 text-xs text-radar-300 ${completa ? 'hist-solo-normal' : ''}`}>
          <summary className="cursor-pointer select-none py-1 text-radar-400">Órdenes de voz</summary>
          <ul className="mt-1 grid gap-0.5 sm:grid-cols-2">
            {ayuda_ordenes.map((a) => (
              <li key={a.frase}>
                <span className="text-radar-200">{a.frase}</span> → {a.efecto}
              </li>
            ))}
          </ul>
        </details>
      </div>
      <div className={completa ? 'hist-escenario relative flex min-h-0 flex-1 flex-col gap-1' : 'relative flex flex-col gap-2'}>
      <div
        ref={contenedor}
        data-testid="historia-escena"
        data-render={sin_webgl ? '2d' : '3d'}
        data-calidad={calidad}
        role="application"
        aria-label="Escena de combate: apunte con el cursor y dispare con clic, toque, Espacio o Enter; deslice o use las flechas para cambiar de carril"
        tabIndex={0}
        style={{ touchAction: 'pan-y' }}
        onPointerMove={(e) => {
          const p = coords(e);
          const g = gesto_ref.current;
          if (g && g.id === e.pointerId) {
            g.recorrido = Math.max(g.recorrido, Math.hypot(e.clientX - g.sx, e.clientY - g.sy));
            const dx = e.clientX - g.ax;
            // Arrastre horizontal: un carril por cada 40 px en esa dirección (y no cuenta como toque).
            if (Math.abs(dx) >= umbral_deslizar_px && Math.abs(dx) > Math.abs(e.clientY - g.ay)) {
              mover(dx > 0 ? 1 : -1);
              g.deslizo = true;
              g.ax = e.clientX;
              g.ay = e.clientY;
            }
          }
          if (e.pointerType === 'mouse') {
            puntero.current = p;
            const s = vista_ref.current?.sobre_objeto(p.x, p.y) ?? false;
            if (s !== sobre) set_sobre(s);
          }
        }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          const p = coords(e);
          puntero.current = p;
          gesto_ref.current = { id: e.pointerId, ax: e.clientX, ay: e.clientY, sx: e.clientX, sy: e.clientY, nx: p.x, ny: p.y, recorrido: 0, deslizo: false };
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            /* puntero sintético o ya liberado */
          }
        }}
        onPointerUp={(e) => {
          const g = gesto_ref.current;
          if (!g || g.id !== e.pointerId) return;
          gesto_ref.current = null;
          // Toque o clic corto: dispara al punto tocado. Un deslizamiento nunca dispara.
          if (!g.deslizo && g.recorrido <= umbral_toque_px) disparar(g.nx, g.ny);
        }}
        onPointerCancel={() => {
          gesto_ref.current = null; // el navegador tomó el gesto (p. ej. scroll vertical): ni carril ni disparo
        }}
        className={`relative w-full overflow-hidden rounded border border-radar-600 ${completa ? 'min-h-0 flex-1' : 'aspect-[4/3] max-h-[65vh] sm:aspect-[16/10]'} ${sobre ? 'cursor-[crosshair] ring-2 ring-red-500' : 'cursor-crosshair'}`}
      />
      {hud.mensaje && (
        <p
          data-testid="historia-mensaje"
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute inset-x-2 top-2 z-10 mx-auto w-fit max-w-full rounded border border-amber-300/70 bg-radar-950/85 px-3 py-1 text-center text-xs font-bold text-amber-300"
        >
          {hud.mensaje}
        </p>
      )}
      {completa && pc?.telefono && pc.vertical && !gira_visto && (
        <div
          data-testid="historia-gira-telefono"
          role="alert"
          className="absolute inset-x-3 top-1/3 z-20 mx-auto flex max-w-xs flex-col items-center gap-2 rounded border-2 border-amber-300 bg-radar-950/95 p-3 text-center text-sm text-amber-200"
        >
          <span aria-hidden className="text-3xl">📱↻</span>
          <b className="text-base">Gira el teléfono</b>
          <span className="text-xs text-radar-300">Se juega mejor en horizontal. La ruta sigue en marcha.</span>
          <button type="button" data-testid="historia-gira-ignorar" className="btn min-h-11 px-4" onClick={() => set_gira_visto(true)}>
            Seguir en vertical
          </button>
        </div>
      )}
      {sin_webgl && (
        <p role="status" data-testid="historia-sin-webgl" className="text-xs text-amber-400">
          Su navegador no tiene WebGL: se usa una vista 2D simplificada.
        </p>
      )}
      <div ref={controles} className="hist-controles flex items-stretch justify-between gap-2">
        <button
          type="button"
          data-testid="historia-izq"
          aria-label="Carril a la izquierda"
          className="hist-b-izq btn min-h-14 flex-[2] touch-manipulation select-none px-4 text-base"
          onClick={() => mover(-1)}
          onKeyDown={sin_repeticion}
          onContextMenu={(e) => e.preventDefault()}
        >
          ◀ Izquierda
        </button>
        {hay_cajas && (
          <button
            type="button"
            data-testid="historia-radio"
            data-listo={listo_radio ? 'true' : 'false'}
            data-bodega={hud.bodega}
            data-enfriando={hud.enfria_ms > 0 ? 'true' : 'false'}
            aria-label={etiqueta_radio}
            aria-keyshortcuts="R"
            title="Radio (tecla R): ráfaga de 4 misiles"
            disabled={hud.bodega <= 0 || pausado}
            className={`hist-b-radio btn relative min-h-14 flex-1 touch-manipulation select-none overflow-hidden px-2 ${listo_radio ? 'border-amber-300 text-amber-200 ring-2 ring-amber-400' : ''}`}
            onClick={() => usar_radio()}
            onKeyDown={sin_repeticion}
            onContextMenu={(e) => e.preventDefault()}
          >
            <span aria-hidden data-testid="historia-radio-enfriamiento" className="absolute inset-y-0 left-0 bg-amber-500/40" style={{ width: `${Math.round(fraccion_enfriamiento * 100)}%` }} />
            <span className="relative flex flex-col items-center leading-tight">
              <span>📻 Radio ×{hud.bodega}</span>
              <span className="text-[0.65rem] normal-case tracking-normal">
                {hud.enfria_ms > 0 ? `enfría ${(hud.enfria_ms / 1000).toFixed(1).replace('.', ',')} s` : hud.bodega <= 0 ? 'vacío' : 'R · lista'}
              </span>
            </span>
          </button>
        )}
        {hay_reparacion && (
          <button
            type="button"
            data-testid="historia-reparacion"
            data-listo={listo_rep ? 'true' : 'false'}
            data-unidades={hud.reparaciones}
            aria-label={
              hud.reparaciones <= 0
                ? 'Reparación: no quedan unidades'
                : hud.enfria_rep_ms > 0
                  ? `Reparación en enfriamiento: faltan ${(hud.enfria_rep_ms / 1000).toFixed(1).replace('.', ',')} segundos. Quedan ${hud.reparaciones}`
                  : `Usar Reparación: recupera 2 de casco. Quedan ${hud.reparaciones}`
            }
            aria-keyshortcuts="E"
            title="Reparación (tecla E): recupera 2 de casco"
            disabled={hud.reparaciones <= 0 || pausado}
            className={`btn relative min-h-14 flex-1 touch-manipulation select-none px-2 ${listo_rep ? 'border-amber-300 text-amber-200 ring-2 ring-amber-400' : ''}`}
            onClick={() => usar_reparacion()}
            onKeyDown={sin_repeticion}
            onContextMenu={(e) => e.preventDefault()}
          >
            <span className="flex flex-col items-center leading-tight">
              <span>❤ {textos_items.reparacion.nombre} ×{hud.reparaciones}</span>
              <span className="text-[0.65rem] normal-case tracking-normal">
                {hud.reparaciones <= 0 ? 'agotada' : hud.enfria_rep_ms > 0 ? `enfría ${(hud.enfria_rep_ms / 1000).toFixed(1).replace('.', ',')} s` : 'E · lista'}
              </span>
            </span>
          </button>
        )}
        <button
          type="button"
          data-testid="historia-pausa"
          aria-pressed={pausado}
          className="hist-b-pausa btn min-h-14 flex-1 touch-manipulation select-none px-3"
          onClick={() => poner_pausa(!pausa.current)}
          onKeyDown={sin_repeticion}
          onContextMenu={(e) => e.preventDefault()}
        >
          {pausado ? '▶ Continuar' : '⏸ Pausa'}
        </button>
        <button
          type="button"
          data-testid="historia-der"
          aria-label="Carril a la derecha"
          className="hist-b-der btn min-h-14 flex-[2] touch-manipulation select-none px-4 text-base"
          onClick={() => mover(1)}
          onKeyDown={sin_repeticion}
          onContextMenu={(e) => e.preventDefault()}
        >
          Derecha ▶
        </button>
      </div>
      </div>
      {ayuda ? (
        <p data-testid="historia-ayuda" className={`text-xs text-radar-400 ${completa ? 'hist-solo-normal' : ''}`}>
          <b className="text-radar-200">Desliza · ← → · Voz</b> para mover el barco; toque o Espacio para disparar{hay_cajas ? '; R lanza el Radio (recoja su caja en el carril)' : ''}{hay_reparacion ? '; E usa la Reparación' : ''}. Esc: pausa.
        </p>
      ) : (
        <p className={`text-xs text-radar-400 ${completa ? 'hist-solo-normal' : ''}`}>Esc: pausa{hay_cajas ? ' · R: Radio' : ''}.</p>
      )}
    </div>
  );
}
