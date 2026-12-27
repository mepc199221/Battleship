import { useCallback, useEffect, useRef, useState } from 'react';
import { calcular_estrellas, dt_s, precision_de, proyectar, Simulacion, type ResultadoRuta } from '../../engine/historia';
import { bot_jugar } from '../../engine/historia/bot';
import { play_boom, play_cannon } from '../../services/sound_engine';
import { supports_webgl } from '../../services/ship_models';
import type { evento_carril, evento_disparo } from '../../online/historia/api';
import HudHistoria, { type instantanea_hud } from './HudHistoria';
import { Escena2D } from './escena2d';
import { Escena3D } from './escena3d';
import type { estadisticas_vista, vista_historia } from './vista';

/** FPS medio por debajo del cual, sostenido `ventana_fps_ms`, se pasa a calidad reducida. */
export const fps_minimo = 24;
export const ventana_fps_ms = 3000;
const calentamiento_ms = 1000;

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
    __historia__?: { objetos: () => { id: number; tipo: string; x: number; y: number; vida: number; vida_max: number }[]; autojugar: (on: boolean) => void; casco: () => number; calidad: () => 'alta' | 'reducida'; estadisticas: () => estadisticas_vista | null };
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
  const fin_ref = useRef(on_fin);
  fin_ref.current = on_fin;

  const disparar = useCallback((x: number, y: number) => {
    const sim = sim_ref.current;
    if (pausa.current) return;
    const antes = sim.eventos.length;
    if (!sim.disparar(x, y)) return;
    play_cannon();
    const nuevos = sim.eventos.slice(antes);
    vista_ref.current?.efectos(nuevos);
    if (nuevos.some((e) => e.tipo === 'derribo')) play_boom();
  }, []);

  const mover = useCallback((delta: number) => {
    const sim = sim_ref.current;
    if (!pausa.current) sim.cambiar_carril(Math.max(-1, Math.min(1, sim.carril_actual + delta)));
  }, []);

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
            vista.efectos(sim.eventos);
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
        fin_ref.current({ resultado: sim.resultado(), disparos: sim.registro_disparos, carriles: sim.registro_carriles });
      }
    };
    marco = requestAnimationFrame(bucle);

    if (import.meta.env.VITE_APP_ENV !== 'production') {
      window.__historia__ = {
        objetos: () => sim.objetos.map((o) => ({ id: o.id, tipo: o.tipo, x: proyectar(o).x, y: proyectar(o).y, vida: o.vida, vida_max: o.vida_max })),
        autojugar: (on) => (auto.current = on),
        casco: () => sim.casco,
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
      if (e.repeat && e.code === 'Space') return;
      const k = e.key.toLowerCase();
      if (e.code === 'Space') {
        // Con el foco en un botón, enlace o campo, Espacio es suyo (activarlo), no un disparo.
        if ((e.target as HTMLElement | null)?.closest?.('button, a[href], input, select, textarea, summary, [role="button"]')) return;
        e.preventDefault();
        disparar(puntero.current.x, puntero.current.y);
      } else if (k === 'arrowleft' || k === 'a') mover(-1);
      else if (k === 'arrowright' || k === 'd') mover(1);
      else if (k === 'escape' || k === 'p') alternar_pausa();
    };
    const alternar_pausa = () => {
      pausa.current = !pausa.current;
      set_pausado(pausa.current);
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [disparar, mover]);

  const coords = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };

  return (
    <div data-testid="historia-juego" className="flex flex-col gap-2">
      <div className="panel p-2">
        <HudHistoria datos={hud} ruta={sim_ref.current.ruta} pais={pais} />
      </div>
      <div
        ref={contenedor}
        data-testid="historia-escena"
        data-render={sin_webgl ? '2d' : '3d'}
        data-calidad={calidad}
        role="application"
        aria-label="Escena de combate: apunte con el cursor y dispare con clic, toque o la barra espaciadora; flechas para cambiar de carril"
        tabIndex={0}
        onPointerMove={(e) => {
          const p = coords(e);
          puntero.current = p;
          const s = vista_ref.current?.sobre_objeto(p.x, p.y) ?? false;
          if (s !== sobre) set_sobre(s);
        }}
        onPointerDown={(e) => {
          const p = coords(e);
          puntero.current = p;
          disparar(p.x, p.y);
        }}
        className={`relative aspect-[4/3] max-h-[65vh] w-full overflow-hidden rounded border border-radar-600 sm:aspect-[16/10] ${sobre ? 'cursor-[crosshair] ring-2 ring-red-500' : 'cursor-crosshair'}`}
      />
      {sin_webgl && (
        <p role="status" data-testid="historia-sin-webgl" className="text-xs text-amber-400">
          Su navegador no tiene WebGL: se usa una vista 2D simplificada.
        </p>
      )}
      <div ref={controles} className="flex items-center justify-between gap-2">
        <button type="button" data-testid="historia-izq" aria-label="Carril a la izquierda" className="btn min-h-11 flex-1 px-4" onClick={() => mover(-1)}>
          ◀ Izquierda
        </button>
        <button
          type="button"
          data-testid="historia-pausa"
          aria-pressed={pausado}
          className="btn min-h-11 px-4"
          onClick={() => {
            pausa.current = !pausa.current;
            set_pausado(pausa.current);
          }}
        >
          {pausado ? '▶ Continuar' : '⏸ Pausa'}
        </button>
        <button type="button" data-testid="historia-der" aria-label="Carril a la derecha" className="btn min-h-11 flex-1 px-4" onClick={() => mover(1)}>
          Derecha ▶
        </button>
      </div>
      <p className="text-xs text-radar-400">Apunte y dispare con clic o toque (o Espacio). Flechas o A/D para cambiar de carril. Esc: pausa.</p>
    </div>
  );
}
