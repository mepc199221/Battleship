import type { power_ups_state } from '../engine/types';
import { max_salvo_stock, salvo_size, streak_for_reward } from '../engine/power_ups';

interface arsenal_panel_props {
  power_ups: power_ups_state;
  /** Es el turno del jugador y la batalla sigue en curso. */
  can_use: boolean;
  on_activate: () => void;
}

export default function ArsenalPanel({ power_ups, can_use, on_activate }: arsenal_panel_props) {
  const usable = can_use && power_ups.salvo > 0 && !power_ups.salvo_active;
  return (
    <section data-testid="arsenal-panel" data-salvo={power_ups.salvo} className="panel text-xs">
      <div className="panel-title flex items-center justify-between">
        <span>Arsenal</span>
        <span className="normal-case tracking-normal text-amber-400">
          ⚡ Ráfagas: <b data-testid="salvo-count">{power_ups.salvo}</b>/{max_salvo_stock}
        </span>
      </div>
      <div className="space-y-2 p-3">
        <button
          type="button"
          data-testid="salvo-button"
          disabled={!usable}
          onClick={on_activate}
          className="btn w-full border-amber-400 text-amber-400"
          title={`${salvo_size} disparos seguidos en un turno`}
        >
          {power_ups.salvo_active ? 'Ráfaga activa' : `⚡ Activar ráfaga (${salvo_size} disparos)`}
        </button>

        {power_ups.salvo_active && (
          <p data-testid="shots-left" data-shots={power_ups.shots_left} className="animate-pulse text-center text-amber-300">
            Quedan {power_ups.shots_left} disparo{power_ups.shots_left === 1 ? '' : 's'} en este turno
          </p>
        )}

        <div data-testid="streak" data-streak={power_ups.streak} className="flex items-center gap-2 text-radar-400">
          Racha de aciertos
          {Array.from({ length: streak_for_reward }, (_, i) => (
            <span key={i} aria-hidden className={`h-2.5 w-2.5 rounded-full ${i < power_ups.streak ? 'bg-amber-400' : 'bg-radar-700'}`} />
          ))}
        </div>

        <ul className="list-disc space-y-0.5 pl-4 text-radar-400">
          <li>Hunda un buque: +1 ráfaga</li>
          <li>{streak_for_reward} aciertos seguidos: +1 ráfaga</li>
          <li>Gane partidas: las ráfagas sobrantes pasan a la siguiente (+1 por victoria, +2 sin perder ningún buque)</li>
        </ul>
      </div>
    </section>
  );
}
