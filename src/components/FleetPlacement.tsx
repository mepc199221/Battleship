import { useMemo, useState } from 'react';
import type { board, coord, orientation, ship_id } from '../engine/types';
import { can_place_ship, coord_key, create_empty_board, place_ship, remove_ship, ship_cells_for } from '../engine/board';
import { create_random_fleet, fleet_specs, total_fleet_cells } from '../engine/fleet';
import { create_rng, random_seed } from '../engine/rng';
import TacticalBoard, { type placement_highlight } from './TacticalBoard';

interface fleet_placement_props {
  board: board;
  on_change: (board: board) => void;
  on_start: () => void;
  on_back: () => void;
  country_name: string;
}

export default function FleetPlacement({ board, on_change, on_start, on_back, country_name }: fleet_placement_props) {
  const [selected_id, set_selected_id] = useState<ship_id | null>(() => fleet_specs.find((s) => !board.ships.some((p) => p.id === s.id))?.id ?? null);
  const [direction, set_direction] = useState<orientation>('horizontal');
  const [hover, set_hover] = useState<coord | null>(null);

  const placed_ids = new Set(board.ships.map((s) => s.id));
  const complete = board.ships.length === fleet_specs.length;
  const selected_spec = fleet_specs.find((s) => s.id === selected_id) ?? null;

  const highlight: placement_highlight | null = useMemo(() => {
    if (!hover || !selected_spec || placed_ids.has(selected_spec.id)) return null;
    const cells = ship_cells_for(selected_spec, hover, direction);
    return { keys: new Set(cells.map(coord_key)), valid: can_place_ship(board, selected_spec, hover, direction) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hover, selected_spec, direction, board]);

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
      <TacticalBoard
        variant="ally"
        title="Despliegue de flota aliada"
        board={board}
        reveal_ships
        interactive
        allow_any_cell
        show_counter={false}
        highlight={highlight}
        on_cell_click={handle_cell_click}
        on_cell_hover={set_hover}
      />

      <section className="panel text-sm">
        <div className="panel-title">Orden de despliegue — contra {country_name}</div>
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
            Seleccione un buque y haga clic en su casilla de proa. Clic en un buque colocado para recogerlo. Total: {total_fleet_cells} casillas.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" data-testid="rotate-button" className="btn" onClick={() => set_direction((d) => (d === 'horizontal' ? 'vertical' : 'horizontal'))}>
              Orientación: {direction === 'horizontal' ? 'Horizontal' : 'Vertical'}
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
              Iniciar batalla
            </button>
            <button type="button" data-testid="back-to-map-from-placement" className="btn btn-danger" onClick={on_back}>
              Cambiar objetivo
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
