import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { is_test_mode } from '../services/test_mode';

/** Clave de localStorage: la persona ya vio (o saltó) el tutorial. */
export const tour_storage_key = 'battleship.tour_visto';

export function tour_seen(): boolean {
  try {
    return window.localStorage.getItem(tour_storage_key) === '1';
  } catch {
    return false;
  }
}

export function mark_tour_seen(): void {
  try {
    window.localStorage.setItem(tour_storage_key, '1');
  } catch {
    // sin almacenamiento: el tutorial simplemente se ofrecerá otra vez
  }
}

/** El tutorial se abre solo la primera vez, salvo en modo de prueba (`&tour=on` lo activa). */
export function is_tour_auto_enabled(): boolean {
  if (tour_seen()) return false;
  if (!is_test_mode()) return true;
  try {
    return new URLSearchParams(window.location.search).get('tour') === 'on';
  } catch {
    return false;
  }
}

interface tour_step {
  id: string;
  title: string;
  text: string;
  /** Selector CSS del elemento real que se señala (sin él, el globo va centrado abajo). */
  target?: string;
  /** Pasos de acción avanzan solos al detectar que la persona los hizo; los demás piden «Siguiente». */
  done?: { click?: string; key?: string; check?: () => boolean };
  on_enter?: () => void;
}

const exists = (selector: string) => () => document.querySelector(selector) !== null;
const abrir_ayuda = (testid: string) => () => {
  const details = document.querySelector<HTMLDetailsElement>(`[data-testid="${testid}"]`);
  if (details) details.open = true;
};

export const tour_steps: tour_step[] = [
  { id: 'pais', title: 'Elija al enemigo', text: 'Toque un país en el mapa. Pruebe con Brasil.', target: '[data-testid="country-brazil"]', done: { check: exists('[data-testid="deploy-fleet-button"]') } },
  { id: 'desplegar', title: 'Prepare la flota', text: 'Toque «Desplegar flota».', target: '[data-testid="deploy-fleet-button"]', done: { check: exists('[data-testid="screen-placement"]') } },
  { id: 'portaaviones', title: 'Escoja un buque', text: 'Toque el portaaviones: es el más largo, 5 casillas.', target: '[data-testid="placement-ship-carrier"]', done: { click: '[data-testid="placement-ship-carrier"]' } },
  { id: 'girar', title: 'Gire el buque', text: 'Toque «Rotar» o pulse la tecla R para cambiar entre horizontal y vertical.', target: '[data-testid="rotate-button"]', done: { click: '[data-testid="rotate-button"], [data-testid^="orientation-"]', key: 'r' } },
  {
    id: 'colocar',
    title: 'Colóquelo en B3',
    text: 'Toque la casilla B3: ahí queda la proa del portaaviones.',
    target: '[data-testid="ally-cell-B3"]',
    done: { check: () => document.querySelector('[data-testid="ally-cell-B3"]')?.getAttribute('data-state') === 'ship' },
  },
  { id: 'voz-colocar', title: 'O dígalo con la voz', text: 'Active el micrófono y diga «Coloca el portaaviones en B3 horizontal». El cuartel repite lo entendido y espera su «sí».', target: '[data-testid="voice-help-placement"]' },
  {
    id: 'auto',
    title: 'Complete la flota',
    text: 'Toque «Despliegue automático» para colocar los 4 buques que faltan.',
    target: '[data-testid="auto-deploy-button"]',
    done: { check: () => document.querySelector<HTMLButtonElement>('[data-testid="start-battle-button"]')?.disabled === false },
  },
  { id: 'iniciar', title: 'A la batalla', text: 'Toque «Iniciar batalla».', target: '[data-testid="start-battle-button"]', done: { check: exists('[data-testid="screen-battle"]') } },
  {
    id: 'disparar',
    title: 'Dispare',
    text: 'Toque una casilla del radar enemigo. Una X es impacto; un punto, agua.',
    target: '[data-testid="enemy-cell-D4"]',
    done: { check: () => document.querySelector('[data-testid^="enemy-cell-"]:not([data-state="unknown"])') !== null },
  },
  { id: 'voz-disparar', title: 'Dispare con la voz', text: 'Diga «Fuego en B4». El cuartel muestra la casilla y pide confirmar con «sí».', target: '[data-testid="voice-help-battle"]', on_enter: abrir_ayuda('voice-help-battle') },
  { id: 'fin', title: 'Siga hasta hundirlos', text: 'Hunda los 5 buques enemigos antes de que hundan los suyos. Esta partida es de práctica: no se guarda.' },
];

interface rect_box {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface guided_tour_props {
  on_close: () => void;
}

const focusable = 'button:not([disabled]), summary, a[href], [tabindex]:not([tabindex="-1"])';

function find_target(selector: string | undefined): HTMLElement | null {
  if (!selector) return null;
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? el : null;
}

export default function GuidedTour({ on_close }: guided_tour_props) {
  const [index, set_index] = useState(0);
  const [manual, set_manual] = useState(false);
  const [target_rect, set_target_rect] = useState<rect_box | null>(null);
  const [bubble_pos, set_bubble_pos] = useState<{ top: number; left: number; arrow: 'up' | 'down' | null; arrow_x: number }>({ top: 0, left: 0, arrow: null, arrow_x: 0 });
  const bubble_ref = useRef<HTMLDivElement>(null);
  const close_ref = useRef(on_close);
  close_ref.current = on_close;

  const step = tour_steps[index];
  const is_action = step.done !== undefined;
  const is_last = index === tour_steps.length - 1;
  const can_next = !is_action || manual;

  const go_next = useCallback(() => {
    if (index >= tour_steps.length - 1) close_ref.current();
    else {
      set_manual(false);
      set_index(index + 1);
    }
  }, [index]);
  const go_prev = useCallback(() => {
    if (index === 0) return;
    set_manual(true); // al volver, nada avanza solo: la persona decide
    set_index(index - 1);
  }, [index]);

  // Al entrar a un paso: abrir ayudas y llevar el elemento a la vista.
  useEffect(() => {
    step.on_enter?.();
    const el = find_target(step.target);
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight) {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    }
  }, [step]);

  // Detecta que la persona hizo la acción: clic en el elemento, tecla, o un cambio visible en la pantalla.
  useEffect(() => {
    if (!step.done || manual) return;
    const { click, key, check } = step.done;
    const advance = () => window.setTimeout(go_next, 60);
    const on_click = (event: MouseEvent) => {
      if (click && event.target instanceof Element && event.target.closest(click)) advance();
    };
    const on_key = (event: KeyboardEvent) => {
      if (key && event.key.toLowerCase() === key && !(event.target instanceof HTMLInputElement)) advance();
    };
    document.addEventListener('click', on_click, true);
    document.addEventListener('keydown', on_key, true);
    const poll = check ? window.setInterval(() => check() && go_next(), 150) : undefined;
    return () => {
      document.removeEventListener('click', on_click, true);
      document.removeEventListener('keydown', on_key, true);
      if (poll) window.clearInterval(poll);
    };
  }, [step, manual, go_next]);

  // Sigue al elemento señalado (la pantalla cambia, se desplaza o gira el móvil).
  useEffect(() => {
    const measure = () => {
      const el = find_target(step.target);
      const r = el?.getBoundingClientRect();
      const next = r ? { top: r.top, left: r.left, width: r.width, height: r.height } : null;
      set_target_rect((prev) => (prev && next && prev.top === next.top && prev.left === next.left && prev.width === next.width && prev.height === next.height ? prev : !prev && !next ? prev : next));
    };
    measure();
    const timer = window.setInterval(measure, 200);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [step]);

  // Coloca el globo junto al elemento, dentro de la pantalla (también a 390 px).
  useLayoutEffect(() => {
    const bubble = bubble_ref.current;
    if (!bubble) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = bubble.offsetWidth;
    const h = bubble.offsetHeight;
    const margin = 8;
    const clamp_x = (x: number) => Math.max(margin, Math.min(x, vw - w - margin));
    if (!target_rect) {
      set_bubble_pos({ top: vh - h - margin, left: clamp_x((vw - w) / 2), arrow: null, arrow_x: 0 });
      return;
    }
    const cx = target_rect.left + target_rect.width / 2;
    const below = target_rect.top + target_rect.height + 14;
    const above = target_rect.top - h - 14;
    const left = clamp_x(cx - w / 2);
    const arrow_x = Math.max(16, Math.min(cx - left, w - 16));
    if (below + h <= vh - margin) set_bubble_pos({ top: below, left, arrow: 'up', arrow_x });
    else if (above >= margin) set_bubble_pos({ top: above, left, arrow: 'down', arrow_x });
    else set_bubble_pos({ top: target_rect.top > vh / 2 ? margin : vh - h - margin, left: clamp_x((vw - w) / 2), arrow: null, arrow_x: 0 });
  }, [target_rect, index, manual]);

  // Foco al abrir; teclado: Esc, flechas, Enter y foco atrapado entre el globo y el elemento señalado.
  useEffect(() => {
    bubble_ref.current?.focus();
  }, []);

  useEffect(() => {
    const on_key = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement;
      if (event.key === 'Escape') {
        event.preventDefault();
        close_ref.current();
        return;
      }
      if (typing) return;
      if (event.key === 'ArrowRight' && can_next) {
        event.preventDefault();
        go_next();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        go_prev();
      } else if (event.key === 'Enter' && can_next && !(event.target instanceof HTMLButtonElement) && !(event.target instanceof HTMLElement && event.target.tagName === 'SUMMARY')) {
        event.preventDefault();
        go_next();
      } else if (event.key === 'Tab') {
        const bubble = bubble_ref.current;
        if (!bubble) return;
        const target = find_target(step.target);
        const target_focus = target ? (target.matches(focusable) ? target : target.querySelector<HTMLElement>(focusable)) : null;
        const items = [...bubble.querySelectorAll<HTMLElement>(focusable), ...(target_focus ? [target_focus] : [])];
        if (items.length === 0) return;
        const pos = items.indexOf(document.activeElement as HTMLElement);
        const next = event.shiftKey ? (pos <= 0 ? items.length - 1 : pos - 1) : pos === -1 || pos === items.length - 1 ? 0 : pos + 1;
        event.preventDefault();
        items[next].focus();
      }
    };
    window.addEventListener('keydown', on_key);
    return () => window.removeEventListener('keydown', on_key);
  }, [step, can_next, go_next, go_prev]);

  const missing = step.target !== undefined && target_rect === null;

  return (
    <div data-testid="tour-overlay" className="pointer-events-none fixed inset-0 z-50">
      {target_rect ? (
        <div
          aria-hidden
          data-testid="tour-spotlight"
          className="tour-halo absolute rounded-md border-2 border-amber-400"
          style={{ top: target_rect.top - 5, left: target_rect.left - 5, width: target_rect.width + 10, height: target_rect.height + 10, boxShadow: '0 0 0 9999px rgba(2, 10, 6, 0.62)' }}
        />
      ) : (
        <div aria-hidden className="absolute inset-0 bg-radar-950/60" />
      )}

      <div
        ref={bubble_ref}
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-title"
        aria-describedby="tour-text"
        tabIndex={-1}
        data-testid="tour-bubble"
        data-step={step.id}
        data-index={index}
        className="pointer-events-auto absolute w-[min(21rem,calc(100vw-1rem))] rounded-md border-2 border-amber-400 bg-radar-900 p-3 text-sm text-radar-300 shadow-[0_8px_30px_rgba(0,0,0,0.7)] outline-none"
        style={{ top: bubble_pos.top, left: bubble_pos.left }}
      >
        {bubble_pos.arrow && (
          <span
            aria-hidden
            className={`absolute h-3 w-3 rotate-45 border-amber-400 bg-radar-900 ${bubble_pos.arrow === 'up' ? '-top-[7px] border-l-2 border-t-2' : '-bottom-[7px] border-b-2 border-r-2'}`}
            style={{ left: bubble_pos.arrow_x - 6 }}
          />
        )}
        <p data-testid="tour-progress" className="text-xs text-radar-400">
          Paso {index + 1} de {tour_steps.length}
        </p>
        <h2 id="tour-title" data-testid="tour-title" className="font-display text-xl tracking-wide text-amber-400">
          {step.title}
        </h2>
        <div aria-live="polite">
          <p id="tour-text" data-testid="tour-text" className="mt-1">
            {step.text}
          </p>
          {missing && is_action && <p className="mt-1 text-xs text-radar-400">Esta parte ya no está en pantalla: pulse «Siguiente» para continuar.</p>}
        </div>
        <div className="mt-3 flex items-center gap-2">
          <button type="button" data-testid="tour-skip" className="btn px-2 py-1 text-xs" onClick={() => close_ref.current()}>
            Saltar
          </button>
          <span className="flex-1" />
          <button type="button" data-testid="tour-prev" className="btn px-2 py-1 text-xs" disabled={index === 0} onClick={go_prev}>
            Anterior
          </button>
          <button
            type="button"
            data-testid="tour-next"
            className="btn btn-primary px-3 py-1 text-xs"
            disabled={!can_next}
            title={can_next ? undefined : 'Hágalo en el juego para continuar'}
            onClick={go_next}
          >
            {is_last ? 'Terminar' : 'Siguiente'}
          </button>
        </div>
      </div>
    </div>
  );
}
