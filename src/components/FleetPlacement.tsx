import { useEffect, useMemo, useState } from 'react';
import type { board, coord, orientation, ship_id } from '../engine/types';
import { can_place_ship, coord_key, create_empty_board, place_ship, remove_ship, ship_cells_for } from '../engine/board';
import { create_random_fleet, fleet_specs, total_fleet_cells } from '../engine/fleet';
import { create_rng, random_seed } from '../engine/rng';
import VoiceHelp from './VoiceHelp';
import TacticalBoard, { type placement_highlight } from './TacticalBoard';
import type { ship_preview } from './Fleet3D';

interface fleet_placement_props {
  board: board;
  on_change: (board: board) => void;
  on_start: () => void;
  on_back: () => void;
  country_name: string;
  direction: orientation;
  on_direction_change: (direction: orientation) => void;
  /** Colocación ordenada por voz que espera confirmación (se muestra como buque fantasma). */
  pending?: { id: ship_id; origin: coord; direction: orientation } | null;
  /** Textos opcionales (el modo versus los cambia). */
  heading?: string;
  board_title?: string;
  start_label?: string;
  back_label?: string;
}

export default function FleetPlacement({ board, on_change, on_start, on_back, country_name, direction, on_direction_change, pending = null, heading, board_title, start_label = 'Iniciar batalla', back_label = 'Cambiar objetivo' }: fleet_placement_props) {
  const [selected_id, set_selected_id] = useState<ship_id | null>(() => fleet_specs.find((s) => !board.ships.some((p) => p.id === s.id))?.id ?? null);
  const [hover, set_hover] = useState<coord | null>(null);

  const placed_ids = new Set(board.ships.map((s) => s.id));
  const complete = board.ships.length === fleet_specs.length;
  const selected_spec = fleet_specs.find((s) => s.id === selected_id) ?? null;

  // Si un buque se coloca por voz, el siguiente por colocar pasa a ser el seleccionado.
  useEffect(() => {
    if (selected_id && board.ships.some((s) => s.id === selected_id)) {
      set_selected_id(fleet_specs.find((s) => !board.ships.some((p) => p.id === s.id))?.id ?? null);
    }
  }, [board, selected_id]);

  const pending_spec = pending ? (fleet_specs.find((s) => s.id === pending.id) ?? null) : null;

  const highlight: placement_highlight | null = useMemo(() => {
    if (pending && pending_spec) {
      const base = remove_ship(board, pending_spec.id);
      const cells = ship_cells_for(pending_spec, pending.origin, pending.direction);
      return { keys: new Set(cells.map(coord_key)), valid: can_place_ship(base, pending_spec, pending.origin, pending.direction) };
    }
    if (!hover || !selected_spec || placed_ids.has(selected_spec.id)) return null;
    const cells = ship_cells_for(selected_spec, hover, direction);
    return { keys: new Set(cells.map(coord_key)), valid: can_place_ship(board, selected_spec, hover, direction) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hover, selected_spec, direction, board, pending, pending_spec]);

  const ship_preview: ship_preview | null = useMemo(() => {
    if (pending && pending_spec) {
      return { id: pending_spec.id, cells: ship_cells_for(pending_spec, pending.origin, pending.direction), valid: true };
    }
    if (!hover || !selected_spec || placed_ids.has(selected_spec.id)) return null;
    const cells = ship_cells_for(selected_spec, hover, direction);
    // Fuera del tablero no hay buque fantasma (la casilla en rojo ya lo indica).
    if (!cells.every((c) => c.row < 10 && c.col < 10)) return null;
    return { id: selected_spec.id, cells, valid: can_place_ship(board, selected_spec, hover, direction) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hover, selected_spec, direction, board, pending, pending_spec]);

  const toggle_direction = () => on_direction_change(direction === 'horizontal' ? 'vertical' : 'horizontal');

  // Tecla R: rotar el buque que se está colocando.
  useEffect(() => {
    const on_key = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key.toLowerCase() === 'r') toggle_direction();
    };
    window.addEventListener('keydown', on_key);
    return () => window.removeEventListener('keydown', on_key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [direction, on_direction_change]);

  const next_unplaced = (b: board): ship_id | null => fleet_specs.find((s) => !b.ships.some((p) => p.id === s.id))?.id ?? null;

  const handle_cell_click = (c: coord) => {
    // Clic sobre un barco ya colocado: lo recoge para recolocarlo.
    const existing = board.ships.find((s) => s.cells.some((sc) => sc.row === c.row && sc.col === c.col));
    if (existing) {
      on_change(remove_ship(board, existing.id));
      set_selected_id(existing.id);
      return;
    }
    if (!selected_spec) return;
    const next = place_ship(board, selected_spec, c, direction);
    if (!next) return;
    on_change(next);
    set_selected_id(next_unplaced(next));
  };

  const auto_deploy = () => {
    on_change(create_random_fleet(create_rng(random_seed())));
    set_selected_id(null);
  };

  const reset = () => {
    on_change(create_empty_board());
    set_selected_id(fleet_specs[0].id);
  };

  return (
    <div data-testid="placement-panel" className="grid gap-4 lg:grid-cols-[minmax(0,32rem)_minmax(0,1fr)]">
      <div
        data-testid="placement-board-area"
        onContextMenu={(event) => {
          // Clic derecho sobre el tablero: rotar el buque en curso.
          event.preventDefault();
          toggle_direction();
        }}
      >
      <div className="mb-3">
        <VoiceHelp context="placement" />
      </div>
      <TacticalBoard
        variant="ally"
        title={board_title ?? 'Despliegue de flota aliada'}
        board={board}
        reveal_ships
        interactive
        allow_any_cell
        show_counter={false}
        highlight={highlight}
        ship_preview={ship_preview}
        on_cell_click={handle_cell_click}
        on_cell_hover={set_hover}
      />
      </div>

      <section className="panel text-sm">
        <div className="panel-title">{heading ?? `Orden de despliegue — contra ${country_name}`}</div>
        <div className="space-y-4 p-4">
          <ul className="space-y-1">
            {fleet_specs.map((spec) => {
              const placed = placed_ids.has(spec.id);
              return (
                <li key={spec.id}>
                  <button
                    type="button"
                    data-testid={`placement-ship-${spec.id}`}
                    data-placed={placed ? 'true' : 'false'}
                    aria-pressed={selected_id === spec.id}
                    disabled={placed}
                    onClick={() => set_selected_id(spec.id)}
                    className={`flex w-full items-center justify-between rounded border px-3 py-1.5 text-left ${
                      selected_id === spec.id ? 'border-amber-400 text-amber-400' : 'border-radar-600'
                    } ${placed ? 'opacity-50' : 'hover:bg-radar-700/50'}`}
                  >
                    <span>
                      {spec.name_es} ({spec.length})
                    </span>
                    <span aria-hidden>{placed ? '✔' : '○'}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-radar-400">
            Seleccione un buque y haga clic en su casilla de proa. Gire con la tecla R, el clic derecho o el selector. Clic en un buque colocado para recogerlo. Total: {total_fleet_cells} casillas.
          </p>
          <div className="flex flex-wrap gap-2">
            <div role="group" aria-label="Orientación del buque" className="flex w-full overflow-hidden rounded border border-radar-600">
              {(['horizontal', 'vertical'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  data-testid={`orientation-${value}`}
                  aria-pressed={direction === value}
                  onClick={() => on_direction_change(value)}
                  className={`flex-1 px-3 py-1.5 ${direction === value ? 'bg-amber-400/20 text-amber-400' : 'hover:bg-radar-700/50'}`}
                >
                  {value === 'horizontal' ? '↔ Horizontal' : '↕ Vertical'}
                </button>
              ))}
            </div>
            <button type="button" data-testid="rotate-button" className="btn" onClick={toggle_direction}>
              Rotar (R)
            </button>
            <button type="button" data-testid="auto-deploy-button" className="btn" onClick={auto_deploy}>
              Despliegue automático
            </button>
            <button type="button" data-testid="reset-fleet-button" className="btn" onClick={reset}>
              Reiniciar
            </button>
          </div>
          <div className="flex gap-2 border-t border-radar-600 pt-4">
            <button type="button" data-testid="start-battle-button" className="btn flex-1" disabled={!complete} onClick={on_start}>
              {start_label}
            </button>
            <button type="button" data-testid="back-to-map-from-placement" className="btn btn-danger" onClick={on_back}>
              {back_label}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
