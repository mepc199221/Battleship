import { useEffect, useState } from 'react';
import FleetPlacement from '../../components/FleetPlacement';
import TacticalBoard from '../../components/TacticalBoard';
import { create_empty_board } from '../../engine/board';
import type { board, orientation } from '../../engine/types';
import RoomChat from '../chat/RoomChat';
import type { chat_client } from '../chat/chat_client';
import OnlineBattle from './OnlineBattle';
import ShareLink from './ShareLink';
import LoadoutPanel from './LoadoutPanel';
import LoadoutPicker from './LoadoutPicker';
import RulesBadge from './RulesBadge';
import { sala } from '../artefactos/textos';
import type { room_client } from './room_client';
import type { room_events_source } from './room_events';
import { build_ally_board, outcome_for, shots_by } from './room_view';
import { use_online_match } from './use_online_match';
import { use_proteger_partida } from '../../hooks/use_proteger_partida';
import type { end_reason } from './types';

export interface online_room_props {
  code: string;
  client: room_client;
  chat: chat_client;
  events: room_events_source;
  /** Vuelve al lobby (o al juego). */
  on_leave: () => void;
  /** Entra a otra sala (revancha aceptada por ambos). */
  on_enter_room: (code: string) => void;
  /** Abre el ranking desde el fin de partida. Solo lo pasa la app online; sin él no hay botón. */
  on_view_ranking?: () => void;
  /** Abre «Mi récord» desde el fin de partida. */
  on_view_record?: () => void;
  /** Abre el historial aparte de partidas «artefactos» (solo salas artefactos). */
  on_view_artifacts?: () => void;
  heartbeat_ms?: number;
  retry_ms?: number;
}

const reason_text: Record<end_reason, string> = {
  victory: 'Todos los buques de un bando fueron hundidos.',
  abandon: 'Un jugador abandonó la partida.',
  timeout_abandon: 'Un jugador se desconectó más de 2 minutos.',
  inactive: 'La sala caducó por inactividad.',
};

function Placing({ state, on_ready, on_back, busy, action_error }: { state: NonNullable<ReturnType<typeof use_online_match>['state']>; on_ready: (b: board, item: string | null) => void; on_back: () => void; busy: boolean; action_error: string | null }) {
  const [local, set_local] = useState<board>(create_empty_board);
  const [direction, set_direction] = useState<orientation>('horizontal');
  const opponent_name = state.opponent?.nickname ?? 'el rival';
  const [item, set_item] = useState<string | null>(null);
  const artefactos = state.rules === 'artefactos';

  return (
    <div data-testid="room-placing" className="space-y-3">
      {artefactos && <LoadoutPanel state={state} />}
      {artefactos && !state.my_ready && <LoadoutPicker value={item} on_change={set_item} refresh_key={action_error} disabled={busy} />}
      <p data-testid="room-opponent-ready" data-ready={state.opponent_ready ? 'true' : 'false'} className="panel p-3 text-sm text-radar-300">
        {state.opponent_ready ? `${opponent_name} ya confirmó su flota.` : `${opponent_name} está desplegando su flota en secreto…`}
      </p>
      {state.my_ready ? (
        <div className="space-y-3">
          <p data-testid="room-waiting-opponent" role="status" className="panel animate-pulse p-3 text-center text-amber-400">
            Flota confirmada. Esperando al rival…
          </p>
          <TacticalBoard variant="ally" title="Nuestra flota (confirmada)" board={build_ally_board(state)} reveal_ships interactive={false} show_counter={false} />
        </div>
      ) : (
        <FleetPlacement
          board={local}
          on_change={set_local}
          on_start={() => on_ready(local, item)}
          on_back={on_back}
          country_name={opponent_name}
          direction={direction}
          on_direction_change={set_direction}
          heading="Despliegue secreto de la flota"
          board_title="Despliegue de flota aliada (el rival no la ve)"
          start_label={busy ? 'Confirmando…' : 'Listo'}
          back_label="Abandonar sala"
        />
      )}
    </div>
  );
}

/** Sala online completa: espera, despliegue secreto, batalla, fin de partida, revancha y chat. */
export default function OnlineRoom({ code, client, chat, events, on_leave, on_enter_room, on_view_ranking, on_view_record, on_view_artifacts, heartbeat_ms, retry_ms }: online_room_props) {
  const match = use_online_match({ code, client, events, heartbeat_ms, retry_ms });
  const { state, phase } = match;
  const [confirm_leave, set_confirm_leave] = useState(false);
  // La sala sobrevive a recargar (URL /sala/<código> + estado en el servidor); aun así se avisa antes de salir en plena batalla.
  use_proteger_partida(state?.status === 'battle');

  // Revancha aceptada por ambos: el servidor crea la sala nueva y ambos entran.
  const rematch_code = state?.rematch_code ?? null;
  useEffect(() => {
    if (rematch_code) on_enter_room(rematch_code);
  }, [rematch_code, on_enter_room]);

  if (phase === 'loading') {
    return (
      <section data-testid="room-loading" role="status" className="panel mx-auto max-w-lg p-8 text-center text-radar-300">
        Conectando con la sala {code}…
      </section>
    );
  }
  if (phase === 'error' || !state) {
    return (
      <section data-testid="room-error" role="alert" className="panel mx-auto max-w-lg space-y-3 p-6 text-center">
        <p className="text-alert-400">{match.error?.message ?? 'No se pudo abrir la sala.'}</p>
        <button type="button" data-testid="room-back-lobby" className="btn" onClick={on_leave}>
          Volver al lobby
        </button>
      </section>
    );
  }

  const over = state.status === 'finished' || state.status === 'abandoned';
  const in_game = state.status === 'placing' || state.status === 'battle';
  const opponent_name = state.opponent?.nickname ?? null;
  const outcome = outcome_for(state);

  return (
    <div data-testid="online-room" data-status={state.status} data-code={state.code} className="mx-auto w-full max-w-6xl min-w-0 space-y-3">
      <header data-testid="room-header" className="panel flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs text-radar-300">
        <span>
          Sala <b data-testid="room-code" className="tracking-widest text-amber-400">{state.code}</b>
          {state.rules === 'artefactos' && (
            <>
              {' '}
              <RulesBadge rules={state.rules} />
            </>
          )}
        </span>
        {opponent_name && (
          <span data-testid="room-opponent-status" data-connected={state.opponent_connected ? 'true' : 'false'}>
            {opponent_name}: {state.opponent_connected ? '● conectado' : '○ desconectado'}
          </span>
        )}
      </header>

      {match.connection === 'reconnecting' && (
        <p data-testid="room-connection" data-state="reconnecting" role="status" className="rounded border border-amber-400/70 px-3 py-2 text-sm text-amber-400">
          Conexión perdida. Reconectando… Su partida sigue guardada en el servidor.
        </p>
      )}

      {in_game && !state.opponent_connected && match.abandon_seconds_left !== null && (
        <p data-testid="room-opponent-disconnected" role="alert" className="rounded border border-amber-400/70 px-3 py-2 text-sm text-amber-400">
          Rival desconectado. Si no vuelve, ganará la partida en <b data-testid="room-abandon-countdown">{match.abandon_seconds_left}</b> s.
        </p>
      )}

      {match.action_error && state.status !== 'battle' && (
        <p data-testid="room-action-error" role="alert" className="rounded border border-alert-500 px-3 py-2 text-sm text-alert-400">
          {match.action_error}
        </p>
      )}

      {state.status === 'waiting' && (
        <section data-testid="room-waiting" className="panel mx-auto max-w-lg space-y-3 p-4 text-center">
          <p className="animate-pulse text-sm text-radar-300">Esperando a que su rival entre a la sala…</p>
          <ShareLink code={state.code} testid_prefix="room" />
          <button type="button" data-testid="room-leave" className="btn btn-danger w-full" onClick={() => void match.abandon().then(on_leave)}>
            Cerrar sala
          </button>
        </section>
      )}

      {state.status === 'placing' && <Placing state={state} on_ready={(b, item) => void match.mark_ready(b, item)} on_back={() => set_confirm_leave(true)} busy={match.busy} action_error={match.action_error} />}

      {(state.status === 'battle' || over) && state.opponent && (
        <OnlineBattle state={state} seconds_left={match.seconds_left} busy={match.busy} pending_cell={match.pending_cell} action_error={match.action_error} on_shoot={(cell) => void match.shoot(cell)} on_abandon={() => void match.abandon()} />
      )}

      {state.status === 'placing' && (state.my_ready || confirm_leave) && (
        <div className="flex justify-end">
          {confirm_leave ? (
            <span className="flex items-center gap-2 text-xs text-radar-300">
              ¿Abandonar la sala?
              <button type="button" data-testid="room-abandon-confirm" className="btn btn-danger" onClick={() => void match.abandon()}>
                Sí, abandonar
              </button>
              <button type="button" className="btn" onClick={() => set_confirm_leave(false)}>
                No
              </button>
            </span>
          ) : (
            <button type="button" data-testid="room-abandon" className="btn btn-danger" onClick={() => set_confirm_leave(true)}>
              Abandonar sala
            </button>
          )}
        </div>
      )}

      {over && (
        <section data-testid="room-endgame" data-outcome={outcome} data-reason={state.end_reason ?? ''} role="dialog" aria-label="Fin de la partida" className={`panel space-y-3 p-5 text-center ${outcome === 'victory' ? 'border-radar-400' : outcome === 'defeat' ? 'border-alert-500' : ''}`}>
          <h2 data-testid="room-endgame-title" className={`text-3xl font-bold uppercase tracking-widest ${outcome === 'victory' ? 'text-radar-400' : outcome === 'defeat' ? 'text-alert-400' : 'text-amber-400'}`}>
            {outcome === 'victory' ? '¡Victoria!' : outcome === 'defeat' ? 'Derrota' : 'Sala cerrada'}
          </h2>
          <p data-testid="room-endgame-reason" className="text-sm text-radar-300">
            {outcome === 'victory' && state.end_reason !== 'victory' ? 'Su rival abandonó o se desconectó: la victoria es suya. ' : ''}
            {state.end_reason ? reason_text[state.end_reason] : ''}
          </p>
          {state.opponent && (
            <p className="text-xs text-radar-400">
              Misiles lanzados: <b data-testid="room-endgame-shots">{shots_by(state, true)}</b>
            </p>
          )}
          {state.opponent && state.end_reason !== 'inactive' && (
            <div className="space-y-1">
              <button type="button" data-testid="room-rematch" className="btn" disabled={state.rematch.me || match.busy} onClick={() => void match.rematch()}>
                {state.rematch.me ? 'Revancha pedida' : 'Pedir revancha'}
              </button>
              <p data-testid="room-rematch-status" role="status" className="text-xs text-amber-400">
                {state.rematch.me && !state.rematch.opponent && 'Esperando que el rival acepte la revancha…'}
                {!state.rematch.me && state.rematch.opponent && `${opponent_name ?? 'El rival'} pide la revancha.`}
                {state.rematch.me && state.rematch.opponent && 'Preparando la nueva sala…'}
              </p>
            </div>
          )}
          {state.rules === 'artefactos' && (
            <p data-testid="room-endgame-rules" className="text-xs text-amber-300">
              {sala.regla.fin_nota}
            </p>
          )}
          {state.rules === 'artefactos' && on_view_artifacts && (
            <button type="button" data-testid="room-view-artifacts" className="btn" onClick={on_view_artifacts}>
              {sala.regla.ver_partidas}
            </button>
          )}
          {on_view_ranking && state.rules !== 'artefactos' && (
            <button type="button" data-testid="room-view-ranking" className="btn" onClick={on_view_ranking}>
              Ver ranking
            </button>
          )}
          {on_view_record && state.rules !== 'artefactos' && (
            <button type="button" data-testid="room-view-record" className="btn" onClick={on_view_record}>
              Mi récord
            </button>
          )}
          <button type="button" data-testid="room-back-lobby" className="btn btn-danger" onClick={on_leave}>
            Salir al lobby
          </button>
        </section>
      )}

      <RoomChat code={state.code} me_id={state.me.id} client={chat} events={events} opponent_name={opponent_name} default_collapsed={typeof window !== 'undefined' && window.innerWidth < 640} />
    </div>
  );
}
