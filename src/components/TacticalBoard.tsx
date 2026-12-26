import { Fragment, Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { board_size, column_letters, type board, type cell_view, type coord } from '../engine/types';
import { supports_webgl } from '../services/ship_models';
import type { fleet_area, ship_preview } from './Fleet3D';
import { coord_key, coord_to_label, count_ships_remaining, get_cell_view } from '../engine/board';

// three.js se descarga aparte, solo cuando hay un tablero que dibujar.
const Fleet3D = lazy(() => import('./Fleet3D'));

export type board_variant = 'enemy' | 'ally';

export interface placement_highlight {
  keys: Set<string>;
  valid: boolean;
}

interface tactical_board_props {
  variant: board_variant;
  title: string;
  board: board;
  /** Muestra los barcos intactos (flota aliada). */
  reveal_ships: boolean;
  /** Permite hacer clic en celdas aún no disparadas. */
  interactive: boolean;
  last_shot?: coord | null;
  /** Posición ordenada por voz que espera confirmación. */
  target?: coord | null;
  highlight?: placement_highlight | null;
  /** Buque fantasma en 3D (colocación manual). */
  ship_preview?: ship_preview | null;
  /** Habilita clic también en celdas ya usadas (colocación manual). */
  allow_any_cell?: boolean;
  show_counter?: boolean;
  on_cell_click?: (c: coord) => void;
  on_cell_hover?: (c: coord | null) => void;
}

const view_classes: Record<cell_view, string> = {
  unknown: 'bg-sky-950/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] hover:bg-sky-200/25 hover:shadow-[inset_0_0_0_1px_rgba(251,191,36,0.8)]',
  water: 'bg-sky-200/20',
  hit: 'bg-alert-500/40 shadow-[inset_0_0_10px_rgba(239,68,68,0.7)]',
  sunk: 'bg-red-950/70 shadow-[inset_0_0_12px_rgba(0,0,0,0.8)]',
  ship: 'bg-sky-950/30',
};

const view_labels: Record<cell_view, string> = {
  unknown: 'sin explorar',
  water: 'agua',
  hit: 'impacto',
  sunk: 'barco hundido',
  ship: 'barco aliado',
};

function CellGlyph({ view, flat_ships }: { view: cell_view; flat_ships: boolean }) {
  switch (view) {
    case 'water':
      return <span className="h-1.5 w-1.5 rounded-full bg-sky-100" />;
    case 'hit':
      return <span className="animate-pop text-lg font-bold leading-none text-alert-400">✕</span>;
    case 'sunk':
      return <span className="animate-pop text-lg leading-none">🔥</span>;
    case 'ship':
      if (!flat_ships) return null; // con 3D el buque ya está dibujado encima
      return <span className="h-3/5 w-3/5 rounded-sm bg-slate-300/70" />;
    default:
      return null;
  }
}

export default function TacticalBoard({
  variant,
  title,
  board,
  reveal_ships,
  interactive,
  last_shot,
  target = null,
  highlight,
  ship_preview = null,
  allow_any_cell = false,
  show_counter = true,
  on_cell_click,
  on_cell_hover,
}: tactical_board_props) {
  const remaining = count_ships_remaining(board);
  const last_key = last_shot ? coord_key(last_shot) : null;
  const target_key = target ? coord_key(target) : null;
  const last_view = last_shot ? get_cell_view(board, last_shot, reveal_ships) : null;
  const section_ref = useRef<HTMLElement>(null);
  const grid_ref = useRef<HTMLDivElement>(null);
  const [webgl_ok] = useState(supports_webgl);
  const [area, set_area] = useState<fleet_area | null>(null);

  // Rectángulo que ocupan las casillas, para alinear la capa 3D exactamente encima.
  useLayoutEffect(() => {
    const grid = grid_ref.current;
    if (!grid || !webgl_ok) return;
    const measure = () => {
      const first = grid.querySelector<HTMLElement>(`[data-testid="${variant}-cell-A1"]`);
      const last = grid.querySelector<HTMLElement>(`[data-testid="${variant}-cell-J${board_size}"]`);
      if (!first || !last) return;
      const next = {
        left: first.offsetLeft,
        top: first.offsetTop,
        width: last.offsetLeft + last.offsetWidth - first.offsetLeft,
        height: last.offsetTop + last.offsetHeight - first.offsetTop,
      };
      set_area((prev) => (prev && prev.left === next.left && prev.top === next.top && prev.width === next.width && prev.height === next.height ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [variant, webgl_ok]);

  // Cartel de impacto: aparece al disparar y se retira solo (también con movimiento reducido).
  const [banner, set_banner] = useState<{ key: string; text: string; sunk: boolean } | null>(null);
  useEffect(() => {
    if (!last_key || (last_view !== 'hit' && last_view !== 'sunk')) {
      set_banner(null);
      return;
    }
    const sunk = last_view === 'sunk';
    set_banner({ key: last_key, sunk, text: sunk ? '¡Hundido!' : variant === 'enemy' ? '¡Impacto!' : '¡Nos alcanzan!' });
    const timer = setTimeout(() => set_banner(null), 1300);
    return () => clearTimeout(timer);
  }, [last_key, last_view, variant]);

  // Sacudida del tablero cuando se hunde un barco (Web Animations: no remonta las celdas).
  useEffect(() => {
    if (last_view !== 'sunk') return;
    section_ref.current?.animate?.(
      [
        { transform: 'translate(0, 0)' },
        { transform: 'translate(-5px, 2px)' },
        { transform: 'translate(5px, -2px)' },
        { transform: 'translate(-3px, -2px)' },
        { transform: 'translate(0, 0)' },
      ],
      { duration: 380 },
    );
  }, [last_key, last_view]);

  return (
    <section ref={section_ref} data-testid={`${variant}-board`} className="panel relative">
      <div className="panel-title flex items-center justify-between">
        <span>{title}</span>
        {show_counter && board.ships.length > 0 && (
          <span>
            Buques a flote: <b data-testid={`${variant}-ships-remaining`}>{remaining}</b>/{board.ships.length}
          </span>
        )}
      </div>

      <div className="sea sea-depth relative rounded-b-md p-3">
        {variant === 'enemy' && (
          <div aria-hidden className="pointer-events-none absolute inset-3 overflow-hidden">
            <div className="radar-sweep absolute left-1/2 top-1/2 aspect-square w-[150%] -translate-x-1/2 -translate-y-1/2 animate-sweep opacity-40" />
          </div>
        )}

        {(last_view === 'hit' || last_view === 'sunk') && (
          <div
            key={`flash-${last_key}`}
            aria-hidden
            data-testid={`${variant}-flash`}
            className={`pointer-events-none absolute inset-0 z-10 animate-flash ${last_view === 'sunk' ? 'bg-red-600/40' : 'bg-alert-500/20'}`}
          />
        )}

        {banner && (
          <div aria-hidden data-testid={`${variant}-impact-banner`} className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <span
              key={banner.key}
              className={`animate-banner font-display rounded border-2 px-4 py-1 text-3xl font-black uppercase tracking-wide shadow-lg sm:text-4xl ${
                banner.sunk ? 'border-amber-300 bg-red-700/90 text-amber-200' : 'border-alert-400 bg-radar-950/85 text-alert-400'
              }`}
            >
              {banner.text}
            </span>
          </div>
        )}

        <div
          ref={grid_ref}
          className="relative grid gap-px"
          style={{ gridTemplateColumns: `1.5rem repeat(${board_size}, minmax(0, 1fr))` }}
          onMouseLeave={() => on_cell_hover?.(null)}
        >
          <span />
          {column_letters.map((letter) => (
            <span key={letter} className="text-center text-xs text-sky-100">
              {letter}
            </span>
          ))}

          {Array.from({ length: board_size }, (_, row) => render_row(row))}

          {webgl_ok && area && (
            <Suspense fallback={null}>
              <Fleet3D board={board} mode={reveal_ships ? 'all' : 'sunk'} preview={ship_preview} area={area} variant={variant} />
            </Suspense>
          )}
        </div>
      </div>
    </section>
  );

  // Función (no componente) para que las celdas no se remonten en cada render.
  function render_row(row: number) {
    return (
      <Fragment key={row}>
        <span className="flex items-center justify-center text-xs text-sky-100">{row + 1}</span>
        {Array.from({ length: board_size }, (_, col) => {
          const c: coord = { row, col };
          const label = coord_to_label(c);
          const key = coord_key(c);
          const view = get_cell_view(board, c, reveal_ships);
          const used = view === 'water' || view === 'hit' || view === 'sunk';
          const in_highlight = highlight?.keys.has(key);
          const clickable = interactive && (allow_any_cell || !used);
          return (
            <button
              key={key}
              type="button"
              data-testid={`${variant}-cell-${label}`}
              data-state={view}
              data-last-shot={last_key === key ? 'true' : 'false'}
              data-target={target_key === key ? 'true' : 'false'}
              aria-label={`${label}: ${view_labels[view]}`}
              disabled={!clickable}
              onClick={() => on_cell_click?.(c)}
              onMouseEnter={() => on_cell_hover?.(c)}
              onFocus={() => on_cell_hover?.(c)}
              className={[
                'relative flex aspect-square items-center justify-center border border-sky-200/20 transition-colors',
                view_classes[view],
                in_highlight ? (highlight?.valid ? 'ring-2 ring-inset ring-radar-400 bg-radar-500/40' : 'ring-2 ring-inset ring-alert-500 bg-alert-500/30') : '',
                last_key === key ? 'outline outline-2 outline-amber-400' : '',
                target_key === key ? 'z-10 animate-pulse bg-amber-400/25 ring-2 ring-inset ring-amber-300' : '',
                clickable && variant === 'enemy' ? 'cursor-crosshair' : '',
              ].join(' ')}
            >
              {last_key === key && (view === 'hit' || view === 'sunk') && (
                <>
                  <span aria-hidden className="pointer-events-none absolute inset-0 animate-explode rounded-full bg-amber-400/70" />
                  <span aria-hidden className="pointer-events-none absolute inset-0 z-10 animate-shock rounded-full border-2 border-amber-300" />
                </>
              )}
              {last_key === key && view === 'water' && (
                <span aria-hidden className="pointer-events-none absolute inset-0 animate-ripple rounded-full border border-sky-300" />
              )}
              {target_key === key && (
                <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center text-lg font-bold text-amber-300">
                  ⌖
                </span>
              )}
              <CellGlyph view={view} flat_ships={!webgl_ok} />
            </button>
          );
        })}
      </Fragment>
    );
  }
}
