import { nombre_item, sala } from '../artefactos/textos';
import { cargas_desvio } from '../../engine/artefactos/desvio';
import type { room_loadout, room_state } from './types';

function Linea({ who, loadout, declarado, testid }: { who: string; loadout: room_loadout | null; declarado: boolean; testid: string }) {
  const sin_cargas = loadout !== null && loadout.charges_left <= 0;
  return (
    <li data-testid={testid} data-item={loadout?.item_id ?? ''} data-charges={loadout?.charges_left ?? ''} className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
      <span className="min-w-0 break-words text-radar-300">{who}</span>
      <span className="text-right">
        {loadout ? (
          <>
            <b className="text-amber-300">{nombre_item(loadout.item_id)}</b> ·{' '}
            <span data-testid={`${testid}-cargas`}>{sin_cargas ? sala.panel.agotado : sala.panel.cargas(loadout.charges_left, cargas_desvio)}</span>
          </>
        ) : declarado ? (
          <span className="text-radar-400">{sala.panel.sin_articulo}</span>
        ) : (
          <span className="text-radar-400">{sala.panel.esperando}</span>
        )}
      </span>
    </li>
  );
}

/**
 * Artículo y cargas de ambos jugadores (solo salas «artefactos»). Solo informa lo que el servidor declara a los dos
 * (`loadouts`); nunca la flota. `declarado` distingue «sin artículo» de «aún no lo ha declarado».
 */
export default function LoadoutPanel({ state }: { state: room_state }) {
  if (state.rules !== 'artefactos') return null;
  const opponent_name = state.opponent?.nickname ?? 'Rival';
  const battle_or_over = state.status === 'battle' || state.status === 'finished' || state.status === 'abandoned';
  return (
    <section data-testid="room-loadouts" aria-label={sala.panel.titulo} className="panel min-w-0 space-y-1 p-3 text-xs">
      <h3 className="font-bold uppercase tracking-widest text-radar-300">{sala.panel.titulo}</h3>
      <ul aria-live="polite" className="space-y-1">
        <Linea testid="loadout-me" who={sala.panel.usted} loadout={state.loadouts?.me ?? null} declarado={state.my_ready || battle_or_over} />
        <Linea testid="loadout-opponent" who={opponent_name} loadout={state.loadouts?.opponent ?? null} declarado={state.opponent_ready || battle_or_over} />
      </ul>
    </section>
  );
}
