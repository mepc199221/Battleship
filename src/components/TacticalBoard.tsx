import { Fragment, useEffect, useRef } from 'react';
import { board_size, column_letters, type board, type cell_view, type coord } from '../engine/types';
import { coord_key, coord_to_label, count_ships_remaining, get_cell_view } from '../engine/board';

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
  highlight?: placement_highlight | null;
  /** Habilita clic también en celdas ya usadas (colocación manual). */
  allow_any_cell?: boolean;
  show_counter?: boolean;
  on_cell_click?: (c: coord) => void;
  on_cell_hover?: (c: coord | null) => void;
}

const view_classes: Record<cell_view, string> = {
  unknown: 'bg-radar-800/80 hover:bg-radar-600/70',
  water: 'bg-sky-950/80',
  hit: 'bg-alert-500/40',
  sunk: 'bg-red-950',
  ship: 'bg-slate-500/60',
};

const view_labels: Record<cell_view, string> = {
  unknown: 'sin explorar',
  water: 'agua',
  hit: 'impacto',
  sunk: 'barco hundido',
  ship: 'barco aliado',
};

function CellGlyph({ view }: { view: cell_view }) {
  switch (view) {
    case 'water':
      return <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />;
    case 'hit':
      return <span className="animate-pop text-lg font-bold leading-none text-alert-400">✕</span>;
    case 'sunk':
      return <span className="animate-pop text-lg font-bold leading-none text-red-500">☠</span>;
    case 'ship':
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
  highlight,
  allow_any_cell = false,
  show_counter = true,
  on_cell_click,
  on_cell_hover,
}: tactical_board_props) {
  const remaining = count_ships_remaining(board);
  const last_key = last_shot ? coord_key(last_shot) : null;
  const last_view = last_shot ? get_cell_view(board, last_shot, reveal_ships) : null;
  const section_ref = useRef<HTMLElement>(null);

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

      <div className="relative p-3">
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

        <div
          className="relative grid gap-px"
          style={{ gridTemplateColumns: `1.5rem repeat(${board_size}, minmax(0, 1fr))` }}
          onMouseLeave={() => on_cell_hover?.(null)}
        >
          <span />
          {column_letters.map((letter) => (
            <span key={letter} className="text-center text-xs text-radar-400">
              {letter}
            </span>
          ))}

          {Array.from({ length: board_size }, (_, row) => render_row(row))}
        </div>
      </div>
    </section>
  );

  // Función (no componente) para que las celdas no se remonten en cada render.
  function render_row(row: number) {
    return (
      <Fragment key={row}>
        <span className="flex items-center justify-center text-xs text-radar-400">{row + 1}</span>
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
              aria-label={`${label}: ${view_labels[view]}`}
              disabled={!clickable}
              onClick={() => on_cell_click?.(c)}
              onMouseEnter={() => on_cell_hover?.(c)}
              onFocus={() => on_cell_hover?.(c)}
              className={[
                'relative flex aspect-square items-center justify-center border border-radar-600/60 transition-colors',
                view_classes[view],
                in_highlight ? (highlight?.valid ? 'ring-2 ring-inset ring-radar-400 bg-radar-500/40' : 'ring-2 ring-inset ring-alert-500 bg-alert-500/30') : '',
                last_key === key ? 'outline outline-2 outline-amber-400' : '',
                clickable && variant === 'enemy' ? 'cursor-crosshair' : '',
              ].join(' ')}
            >
              {last_key === key && (view === 'hit' || view === 'sunk') && (
                <span aria-hidden className="pointer-events-none absolute inset-0 animate-explode rounded-full bg-amber-400/70" />
              )}
              {last_key === key && view === 'water' && (
                <span aria-hidden className="pointer-events-none absolute inset-0 animate-ripple rounded-full border border-sky-300" />
              )}
              <CellGlyph view={view} />
            </button>
          );
        })}
      </Fragment>
    );
  }
}
