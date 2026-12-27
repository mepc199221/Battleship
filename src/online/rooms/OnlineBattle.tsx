import { useEffect, useRef, useState } from 'react';
import TacticalBoard from '../../components/TacticalBoard';
import GeneralAvatar from '../../components/GeneralAvatar';
import { coord_to_label, label_to_coord } from '../../engine/board';
import { play_turn_alert } from '../../services/sound_engine';
import { build_ally_board, build_enemy_board, is_my_turn, last_shot_of, shots_by } from './room_view';
import { turn_seconds, type room_state } from './types';

export interface online_battle_props {
  state: room_state;
  seconds_left: number | null;
  busy: boolean;
  /** Casilla recién pulsada que espera respuesta (disparo optimista). */
  pending_cell?: string | null;
  action_error: string | null;
  on_shoot: (cell: string) => void;
  on_abandon: () => void;
}

/**
 * Batalla online. El radar del rival se construye solo con los resultados que informa el servidor
 * (ver `build_enemy_board`): nunca recibe la posición de buques sanos.
 */
export default function OnlineBattle({ state, seconds_left, busy, pending_cell = null, action_error, on_shoot, on_abandon }: online_battle_props) {
  const [confirm_abandon, set_confirm_abandon] = useState(false);
  const mine = is_my_turn(state);
  const opponent_name = state.opponent?.nickname ?? 'Rival';
  const urgent = seconds_left !== null && seconds_left <= 10;
  const live = state.status === 'battle';
  const [flash, set_flash] = useState(false);
  const was_mine = useRef<boolean | null>(null);

  // Pasa de «turno del rival» a «mi turno»: destello, sonido corto y vibración breve (no al abrir la pantalla).
  useEffect(() => {
    const now_mine = live && mine;
    const regained = was_mine.current === false && now_mine;
    was_mine.current = live ? mine : null;
    if (!regained) return;
    set_flash(true);
    play_turn_alert(); // respeta el mute global del motor de sonido
    try {
      navigator.vibrate?.(120);
    } catch {
      /* sin vibración */
    }
    const timer = setTimeout(() => set_flash(false), 1800);
    return () => clearTimeout(timer);
  }, [live, mine]);
  const paused = live && !mine;
  const pending = pending_cell ? label_to_coord(pending_cell) : null;

  return (
    <div data-testid="room-battle" className="space-y-3">
      <div className="panel flex flex-wrap items-center gap-3 p-3">
        <GeneralAvatar seed={opponent_name} level={2} label={`General ${opponent_name}`} size={56} testid="online-rival-avatar" />
        <div className="min-w-0 flex-1">
          <div className="text-xs uppercase tracking-widest text-radar-400">General rival</div>
          <div data-testid="online-rival-name" className="truncate font-bold text-amber-400">
            {opponent_name}
          </div>
        </div>
        <div className="text-right">
          <div data-testid="online-turn-indicator" data-turn={live ? (mine ? 'mine' : 'rival') : 'none'} className={`font-bold uppercase tracking-widest ${mine ? 'text-radar-400' : 'text-radar-300'}`}>
            {!live ? 'Partida terminada' : mine ? 'Su turno: dispare' : `Turno de ${opponent_name}`}
          </div>
          {live && seconds_left !== null && (
            <div data-testid="online-turn-countdown" data-seconds={seconds_left} data-urgent={urgent ? 'true' : 'false'} className={`text-lg tabular-nums ${urgent ? 'animate-blink text-alert-400' : 'text-radar-300'}`}>
              {seconds_left} s <span className="text-xs text-radar-400">de {turn_seconds}</span>
            </div>
          )}
        </div>
      </div>

      {action_error && (
        <p data-testid="room-action-error" role="alert" className="rounded border border-alert-500 px-3 py-2 text-sm text-alert-400">
          {action_error}
        </p>
      )}

      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <div data-testid="online-turn-banner" data-kind={paused ? 'pause' : flash ? 'flash' : pending_cell ? 'shooting' : 'idle'} aria-live="polite" role="status" className="empty:hidden">
            {paused && (
              <p data-testid="online-pause-banner" className="rounded border-2 border-amber-400 bg-amber-400/10 px-3 py-2 text-center font-bold text-amber-300">
                ⏸ En pausa · turno de {opponent_name} — le avisaremos cuando le toque
                {seconds_left !== null && (
                  <span data-testid="online-pause-countdown" className="ml-2 tabular-nums text-amber-400">
                    ({seconds_left} s)
                  </span>
                )}
              </p>
            )}
            {!paused && flash && (
              <p data-testid="online-your-turn-flash" className="rounded border-2 border-radar-400 bg-radar-400/20 px-3 py-2 text-center font-bold uppercase tracking-widest text-radar-300 motion-safe:animate-pulse">
                ¡Es su turno! Dispare
              </p>
            )}
            {!paused && !flash && pending_cell && (
              <p data-testid="online-shooting" className="rounded border border-amber-400 px-3 py-1 text-center text-sm text-amber-300">
                Disparando a {pending_cell}…
              </p>
            )}
          </div>
          <div data-testid="online-enemy-wrap" data-dimmed={paused ? 'true' : 'false'} className={`transition-opacity ${paused ? 'pointer-events-none opacity-50' : ''}`}>
            <TacticalBoard
              variant="enemy"
              title={`Radar de ${opponent_name}`}
              board={build_enemy_board(state)}
              reveal_ships={state.status === 'finished' || state.status === 'abandoned'}
              interactive={live && mine && !busy && !pending_cell}
              last_shot={last_shot_of(state, true)}
              target={pending}
              show_counter={false}
              on_cell_click={(c) => on_shoot(coord_to_label(c))}
            />
          </div>
        </div>
        <TacticalBoard variant="ally" title="Nuestra flota" board={build_ally_board(state)} reveal_ships interactive={false} last_shot={last_shot_of(state, false)} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-radar-400">
        <span>
          Disparos: <b data-testid="online-shots-mine">{shots_by(state, true)}</b> propios · <b data-testid="online-shots-rival">{shots_by(state, false)}</b> del rival
        </span>
        {live &&
          (confirm_abandon ? (
            <span className="flex items-center gap-2">
              ¿Abandonar? Perderá la partida.
              <button type="button" data-testid="room-abandon-confirm" className="btn btn-danger" onClick={on_abandon}>
                Sí, abandonar
              </button>
              <button type="button" data-testid="room-abandon-cancel" className="btn" onClick={() => set_confirm_abandon(false)}>
                No
              </button>
            </span>
          ) : (
            <button type="button" data-testid="room-abandon" className="btn btn-danger" onClick={() => set_confirm_abandon(true)}>
              Abandonar partida
            </button>
          ))}
      </div>
    </div>
  );
}
