import { useEffect, useMemo, useRef, useState } from 'react';
import { create_chat_client, type chat_client } from '../chat/chat_client';
import { error_code, error_message } from './errors';
import OnlineLobby from './OnlineLobby';
import OnlineRoom from './OnlineRoom';
import JoinPreview from './JoinPreview';
import type { room_rules } from './types';
import { create_room_client, parse_room_code, type room_client } from './room_client';
import { create_polling_events_source, type room_events_source } from './room_events';

export interface rooms_screen_props {
  client?: room_client;
  chat?: chat_client;
  /** Origen de eventos (Realtime en producción). Por defecto, sondeo de respaldo. */
  events?: room_events_source;
  /** Código o enlace recibido en la URL (`/sala/<código>`): se une automáticamente. */
  initial_code?: string | null;
  /** Avisa de los cambios de pantalla para que quien integra actualice la URL (`/sala/<código>` o `/`). */
  on_navigate?: (code: string | null) => void;
  /** Salir del modo online. */
  on_exit?: () => void;
  /** Botón «Ver ranking» en la pantalla final (solo en la app online). */
  on_view_ranking?: () => void;
  /** Botón «Mi récord» en la pantalla final. */
  on_view_record?: () => void;
  /** Botón «Ver mis partidas Artefactos» en la pantalla final de una sala artefactos. */
  on_view_artifacts?: () => void;
  heartbeat_ms?: number;
  retry_ms?: number;
}

/** Punto de entrada del modo salas: lobby ↔ sala. Sin Supabase: todo llega por `client`, `chat` y `events` inyectables. */
export default function RoomsScreen({ client: client_prop, chat: chat_prop, events: events_prop, initial_code = null, on_navigate, on_exit, on_view_ranking, on_view_record, on_view_artifacts, heartbeat_ms, retry_ms }: rooms_screen_props) {
  const client = useMemo(() => client_prop ?? create_room_client(), [client_prop]);
  const chat = useMemo(() => chat_prop ?? create_chat_client(), [chat_prop]);
  const events = useMemo(() => events_prop ?? create_polling_events_source(), [events_prop]);
  const [code, set_code] = useState<string | null>(null);
  const [lobby_error, set_lobby_error] = useState<string | null>(null);
  const [joining, set_joining] = useState(() => !!initial_code);
  const [preview, set_preview] = useState<{ code: string; rules: room_rules } | null>(null);
  const [preview_busy, set_preview_busy] = useState(false);
  const navigate = useRef(on_navigate);
  navigate.current = on_navigate;

  const enter = (next: string | null) => {
    set_code(next);
    navigate.current?.(next);
  };

  // Enlace directo: se une a la sala y entra (o entra si ya participa).
  useEffect(() => {
    if (!initial_code) return;
    const parsed = parse_room_code(initial_code);
    let cancelled = false;
    (async () => {
      if (!parsed) {
        set_lobby_error('El enlace de la sala no es válido.');
        set_joining(false);
        return;
      }
      try {
        // Sala «artefactos» abierta por enlace o reto: se muestra la regla antes de unirse.
        const info = await client.get_room_info(parsed).catch(() => null);
        if (info?.rules === 'artefactos' && info.joinable) {
          if (!cancelled) set_preview({ code: parsed, rules: info.rules });
          return;
        }
        await client.join_room(parsed);
        if (!cancelled) set_code(parsed);
      } catch (e) {
        if (cancelled) return;
        if (error_code(e) === 'cannot_join_own_room') set_code(parsed);
        else set_lobby_error(error_message(e));
      } finally {
        if (!cancelled) set_joining(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [client, initial_code]);

  if (joining) {
    return (
      <section data-testid="rooms-joining" role="status" className="panel mx-auto max-w-lg p-8 text-center text-radar-300">
        Entrando a la sala…
      </section>
    );
  }

  if (preview && !code) {
    const confirm = async () => {
      set_preview_busy(true);
      try {
        await client.join_room(preview.code);
        set_code(preview.code);
      } catch (e) {
        if (error_code(e) === 'cannot_join_own_room') set_code(preview.code);
        else set_lobby_error(error_message(e));
      } finally {
        set_preview(null);
        set_preview_busy(false);
      }
    };
    return <JoinPreview code={preview.code} rules={preview.rules} busy={preview_busy} on_confirm={() => void confirm()} on_cancel={() => { set_preview(null); navigate.current?.(null); }} testid_prefix="rooms-join" />;
  }

  if (code) {
    return <OnlineRoom key={code} code={code} client={client} chat={chat} events={events} heartbeat_ms={heartbeat_ms} retry_ms={retry_ms} on_view_ranking={on_view_ranking} on_view_record={on_view_record} on_view_artifacts={on_view_artifacts} on_leave={() => enter(null)} on_enter_room={(next) => enter(next)} />;
  }
  return <OnlineLobby client={client} on_enter_room={(next) => enter(next)} on_exit={on_exit} initial_error={lobby_error} />;
}
