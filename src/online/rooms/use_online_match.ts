import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { board } from '../../engine/types';
import { board_to_ships } from './fleet_codec';
import { error_code, error_message, fatal_room_errors, is_network_error } from './errors';
import type { room_client } from './room_client';
import type { room_event, room_events_source } from './room_events';
import type { room_shot, room_state } from './types';

export interface online_match_options {
  code: string;
  client: room_client;
  events: room_events_source;
  /** Intervalo del latido (20 s en producción). */
  heartbeat_ms?: number;
  /** Espera entre reintentos tras perder la conexión. */
  retry_ms?: number;
}

export type match_phase = 'loading' | 'ready' | 'error';
export type match_connection = 'online' | 'reconnecting';

/**
 * Aplica un disparo recibido por evento al estado, solo si es el siguiente número (`n`).
 * Duplicados y eventos viejos se descartan; los saltos obligan a pedir el estado completo (devuelve null).
 */
export function apply_shot_event(state: room_state, shot: room_shot): room_state | null {
  const last = state.shots.length ? state.shots[state.shots.length - 1].n : 0;
  if (shot.n <= last) return state;
  if (shot.n !== last + 1) return null;
  return { ...state, shots: [...state.shots, shot] };
}

/**
 * Estado de la partida online: se reconcilia con `GET /api/rooms/state` y se acelera con los eventos
 * de Realtime. Gestiona latido, reloj sincronizado con el servidor, reconexión y empuje de `tick`.
 */
export function use_online_match({ code, client, events, heartbeat_ms = 20_000, retry_ms = 1500 }: online_match_options) {
  const [phase, set_phase] = useState<match_phase>('loading');
  const [state, set_state] = useState<room_state | null>(null);
  const [error, set_error] = useState<{ code: string; message: string } | null>(null);
  const [connection, set_connection] = useState<match_connection>('online');
  const [busy, set_busy] = useState(false);
  const [action_error, set_action_error] = useState<string | null>(null);
  /** Casilla que acabo de pulsar y aún espera la respuesta del servidor (actualización optimista). */
  const [pending_cell, set_pending_cell] = useState<string | null>(null);
  const pending_lock = useRef(false);
  /** Mi último disparo confirmado, hasta que un estado del servidor lo incluya (evita parpadeos por respuestas viejas). */
  const confirmed_shot = useRef<room_shot | null>(null);
  const [tick_now, set_tick_now] = useState(() => Date.now());
  const skew = useRef(0);
  const state_ref = useRef<room_state | null>(null);
  const in_flight = useRef(false);
  const queued = useRef(false);
  const alive = useRef(true);
  const ticked_for = useRef<string | null>(null);

  const apply = useCallback((incoming: room_state) => {
    let next = incoming;
    const mine = confirmed_shot.current;
    if (mine) {
      if (next.shots.some((s) => s.n >= mine.n)) confirmed_shot.current = null;
      else if (next.shots.length === mine.n - 1) next = { ...next, shots: [...next.shots, mine], turn_player_id: next.opponent?.id ?? next.turn_player_id };
    }
    skew.current = Date.parse(next.server_time) - Date.now();
    state_ref.current = next;
    set_state(next);
    set_phase('ready');
    set_error(null);
    set_connection('online');
  }, []);

  const refresh = useCallback(async (): Promise<void> => {
    if (in_flight.current) {
      queued.current = true;
      return;
    }
    in_flight.current = true;
    try {
      apply(await client.get_state(code));
    } catch (e) {
      if (!alive.current) return;
      if (is_network_error(e)) set_connection('reconnecting');
      else if (fatal_room_errors.has(error_code(e)) || !state_ref.current) {
        set_error({ code: error_code(e), message: error_message(e) });
        set_phase('error');
      }
    } finally {
      in_flight.current = false;
      if (queued.current && alive.current) {
        queued.current = false;
        void refresh();
      }
    }
  }, [apply, client, code]);

  // Carga inicial y suscripción a eventos.
  useEffect(() => {
    alive.current = true;
    void refresh();
    const unsubscribe = events.subscribe(code, (event: room_event) => {
      if (event.type === 'chat') return;
      if (event.type === 'shot_resolved' && state_ref.current) {
        const next = apply_shot_event(state_ref.current, event.shot);
        if (next && next !== state_ref.current) {
          state_ref.current = next;
          set_state(next);
        }
      }
      void refresh();
    });
    return () => {
      alive.current = false;
      unsubscribe();
    };
  }, [code, events, refresh]);

  // Reintento mientras no hay conexión.
  useEffect(() => {
    if (connection !== 'reconnecting') return;
    const timer = setInterval(() => void refresh(), retry_ms);
    return () => clearInterval(timer);
  }, [connection, refresh, retry_ms]);

  // Ritmo del sondeo de respaldo: rápido mientras se espera al rival, lento en reposo.
  const waiting_rival = state?.status === 'waiting' || state?.status === 'placing' || (state?.status === 'battle' && state.turn_player_id !== state.me.id);
  useEffect(() => {
    events.set_pace?.(waiting_rival);
    return () => events.set_pace?.(false);
  }, [events, waiting_rival]);

  // Latido (detección de desconexión en el servidor).
  const live_status = state?.status;
  const heartbeat_on = live_status === 'waiting' || live_status === 'placing' || live_status === 'battle';
  useEffect(() => {
    if (!heartbeat_on) return;
    const beat = () => {
      client.heartbeat(code).catch((e) => {
        if (alive.current && is_network_error(e)) set_connection('reconnecting');
      });
    };
    beat();
    const timer = setInterval(beat, heartbeat_ms);
    return () => clearInterval(timer);
  }, [client, code, heartbeat_ms, heartbeat_on]);

  // Cambios de red del navegador.
  useEffect(() => {
    const on_offline = () => set_connection('reconnecting');
    const on_online = () => void refresh();
    window.addEventListener('offline', on_offline);
    window.addEventListener('online', on_online);
    return () => {
      window.removeEventListener('offline', on_offline);
      window.removeEventListener('online', on_online);
    };
  }, [refresh]);

  // Reloj visual (el servidor decide; esto solo pinta la cuenta atrás).
  useEffect(() => {
    const timer = setInterval(() => set_tick_now(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);

  const server_now = tick_now + skew.current;
  const deadline_ms = state?.turn_deadline ? Date.parse(state.turn_deadline) : null;
  const seconds_left = state?.status === 'battle' && deadline_ms !== null ? Math.max(0, Math.ceil((deadline_ms - server_now) / 1000)) : null;
  const abandon_ms = state?.opponent_abandon_at ? Date.parse(state.opponent_abandon_at) : null;
  const abandon_seconds_left = !state?.opponent_connected && abandon_ms !== null ? Math.max(0, Math.ceil((abandon_ms - server_now) / 1000)) : null;

  // Al llegar a cero, empuja el cambio de turno (idempotente en el servidor).
  useEffect(() => {
    if (seconds_left !== 0 || !state?.turn_deadline || ticked_for.current === state.turn_deadline) return;
    const deadline = state.turn_deadline;
    ticked_for.current = deadline;
    client
      .tick(code)
      .catch(() => {
        if (ticked_for.current === deadline) ticked_for.current = null;
      })
      .finally(() => void refresh());
  }, [seconds_left, state?.turn_deadline, client, code, refresh]);

  const act = useCallback(
    async (run: () => Promise<unknown>): Promise<boolean> => {
      set_busy(true);
      set_action_error(null);
      try {
        await run();
        await refresh();
        return true;
      } catch (e) {
        set_action_error(error_message(e));
        if (is_network_error(e)) set_connection('reconnecting');
        else void refresh();
        return false;
      } finally {
        if (alive.current) set_busy(false);
      }
    },
    [refresh],
  );

  /**
   * Disparo optimista: la casilla queda en `pending_cell` al instante (sin `busy`), la respuesta de `shoot` se
   * aplica al estado local y el estado completo se reconcilia en segundo plano. Un cerrojo por referencia
   * impide un segundo disparo mientras el primero vuela.
   */
  const shoot = useCallback(
    async (cell: string): Promise<boolean> => {
      if (pending_lock.current) return false;
      pending_lock.current = true;
      set_pending_cell(cell);
      set_action_error(null);
      try {
        const response = await client.shoot(code, cell);
        const current = state_ref.current;
        if (current && alive.current) {
          const shot: room_shot = {
            n: (current.shots.length ? current.shots[current.shots.length - 1].n : 0) + 1,
            shooter_id: current.me.id,
            // Desvío: el servidor informa dónde cayó el misil (agua); la casilla apuntada no se marca.
            cell: response.deflected && response.cell ? response.cell : cell,
            result: response.result,
            ...(response.deflected ? { deflected: true as const } : {}),
            ...(response.ship_id ? { ship_id: response.ship_id } : {}),
            ...(response.sunk_cells ? { sunk_cells: response.sunk_cells } : {}),
          };
          const next = apply_shot_event(current, shot);
          if (next && next !== current) {
            confirmed_shot.current = shot;
            const handed_over = !response.game_over && current.opponent ? { turn_player_id: current.opponent.id } : {};
            state_ref.current = { ...next, ...handed_over };
            set_state(state_ref.current);
          }
        }
        void refresh();
        return true;
      } catch (e) {
        if (alive.current) {
          set_action_error(error_message(e));
          if (is_network_error(e)) set_connection('reconnecting');
          else void refresh();
        }
        return false;
      } finally {
        pending_lock.current = false;
        if (alive.current) set_pending_cell(null);
      }
    },
    [client, code, refresh],
  );

  const actions = useMemo(
    () => ({
      mark_ready: (b: board, item?: string | null) => act(() => client.submit_fleet(code, board_to_ships(b), item ?? undefined)),
      shoot,
      abandon: () => act(() => client.abandon(code)),
      rematch: () => act(() => client.rematch(code)),
      clear_action_error: () => set_action_error(null),
    }),
    [act, client, code, shoot],
  );

  return {
    phase,
    state,
    error,
    connection,
    busy,
    pending_cell,
    action_error,
    seconds_left,
    abandon_seconds_left,
    refresh,
    ...actions,
  };
}
