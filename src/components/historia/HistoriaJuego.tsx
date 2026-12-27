import { useCallback, useEffect, useRef, useState } from 'react';
import { calcular_estrellas, dt_s, pantalla_barco, precision_de, proyectar, Simulacion, type ResultadoRuta } from '../../engine/historia';
import { bot_jugar } from '../../engine/historia/bot';
import { play_boom, play_cannon } from '../../services/sound_engine';
import { supports_webgl } from '../../services/ship_models';
import { use_voice_control, VOICE_LANG } from '../../hooks/use_voice_control';
import type { evento_carril, evento_disparo } from '../../online/historia/api';
import { analizar_orden, ayuda_ordenes, elegir_objetivo, nombre_objetivo } from './ordenes_voz';
import HudHistoria, { type instantanea_hud } from './HudHistoria';
import { Escena2D } from './escena2d';
import { Escena3D } from './escena3d';
import type { disparo_dibujado, estadisticas_vista, vista_historia } from './vista';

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
}

interface props {
  pais: string;
  semilla: number;
  nivel: 1 | 2 | 3;
  /** Solo pruebas (fuera de producción): la ruta corre más deprisa. */
  velocidad?: number;
  on_fin: (fin: fin_ruta) => void;
}

declare global {
  interface Window {
    /** Solo fuera de producción: lectura de objetos y piloto automático para las pruebas E2E. */
    __historia__?: { objetos: () => { id: number; tipo: string; x: number; y: number; vida: number; vida_max: number }[]; autojugar: (on: boolean) => void; casco: () => number; calidad: () => 'alta' | 'reducida'; estadisticas: () => estadisticas_vista | null; barco: () => { x_barco: number; carril: number; pantalla: { x: number; y: number } }; ultimo_disparo: () => (disparo_dibujado & { x_barco: number }) | null; disparos: () => number };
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

function instantanea(sim: Simulacion): instantanea_hud {
  const jefe = sim.jefe;
  return {
    t_ms: Math.min(sim.t_ms, sim.ruta.duracion_ms),
    casco: sim.casco,
    puntos: sim.puntos_objetos,
    precision: precision_de(sim.disparos, sim.aciertos),
    estrellas: calcular_estrellas(sim.casco > 0, sim.casco, sim.disparos, sim.aciertos),
    jefe: jefe ? { vida: jefe.vida, max: jefe.vida_max } : null,
  };
}

export default function HistoriaJuego({ pais, semilla, nivel, velocidad = 1, on_fin }: props) {
  const contenedor = useRef<HTMLDivElement>(null);
  const controles = useRef<HTMLDivElement>(null);
  const [sim_inicial] = useState(() => new Simulacion(semilla, nivel));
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
    [disparar, poner_pausa],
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
          if (auto.current) bot_jugar(sim);
          sim.paso();
          if (sim.eventos.length) {
            vista.efectos(sim.eventos, sim.x_barco);
            if (sim.eventos.some((e) => e.tipo === 'choque' || e.tipo === 'derribo')) play_boom();
          }
          acc -= dt_s;
        }
      }
      vista.actualizar(sim, dt);
      hud_t += dt;
      if (hud_t > 0.1 || sim.terminada) {
        hud_t = 0;
        set_hud(instantanea(sim));
      }
      if (sim.terminada && !fin_enviado.current) {
        fin_enviado.current = true;
        voz_ref.current?.stop(); // el micrófono no queda encendido al terminar la ruta
        marcar_ayuda_vista();
        fin_ref.current({ resultado: sim.resultado(), disparos: sim.registro_disparos, carriles: sim.registro_carriles });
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
      else if (k === 'escape' || k === 'p') poner_pausa(!pausa.current);
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [disparar_con_teclado, mover, poner_pausa]);

  /** Mantener pulsado Enter/Espacio sobre un botón no repite el clic sin control. */
  const sin_repeticion = (e: React.KeyboardEvent) => {
    if (e.repeat) e.preventDefault();
  };

  const coords = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };

  return (
    <div data-testid="historia-juego" className="flex flex-col gap-2">
      <div className="panel p-2">
        <HudHistoria datos={hud} ruta={sim_ref.current.ruta} pais={pais} />
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-radar-700 pt-2">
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
        <details data-testid="historia-voz-ayuda" className="mt-1 text-xs text-radar-300">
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
        className={`relative aspect-[4/3] max-h-[65vh] w-full overflow-hidden rounded border border-radar-600 sm:aspect-[16/10] ${sobre ? 'cursor-[crosshair] ring-2 ring-red-500' : 'cursor-crosshair'}`}
      />
      {sin_webgl && (
        <p role="status" data-testid="historia-sin-webgl" className="text-xs text-amber-400">
          Su navegador no tiene WebGL: se usa una vista 2D simplificada.
        </p>
      )}
      <div ref={controles} className="flex items-stretch justify-between gap-2">
        <button
          type="button"
          data-testid="historia-izq"
          aria-label="Carril a la izquierda"
          className="btn min-h-14 flex-[2] touch-manipulation select-none px-4 text-base"
          onClick={() => mover(-1)}
          onKeyDown={sin_repeticion}
          onContextMenu={(e) => e.preventDefault()}
        >
          ◀ Izquierda
        </button>
        <button
          type="button"
          data-testid="historia-pausa"
          aria-pressed={pausado}
          className="btn min-h-14 flex-1 touch-manipulation select-none px-3"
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
          className="btn min-h-14 flex-[2] touch-manipulation select-none px-4 text-base"
          onClick={() => mover(1)}
          onKeyDown={sin_repeticion}
          onContextMenu={(e) => e.preventDefault()}
        >
          Derecha ▶
        </button>
      </div>
      {ayuda ? (
        <p data-testid="historia-ayuda" className="text-xs text-radar-400">
          <b className="text-radar-200">Desliza · ← → · Voz</b> para mover el barco; toque o Espacio para disparar. Esc: pausa.
        </p>
      ) : (
        <p className="text-xs text-radar-400">Esc: pausa.</p>
      )}
    </div>
  );
}
