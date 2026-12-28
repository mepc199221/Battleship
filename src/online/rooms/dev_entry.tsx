/**
 * Entrada de desarrollo y pruebas (`/online-dev.html`), independiente de `src/App.tsx`.
 *   ?mode=duo               dos jugadores (Ana y Beto) en la misma página contra un servidor simulado en memoria
 *   ?mode=http&user=ana     un jugador que habla por `fetch` con /api/* (las pruebas E2E interceptan esas rutas)
 *   &rt=fake&backup=MS      (con mode=http) eventos por un Realtime FALSO, expuesto en `window.__rt__` (el sondeo normal es `poll`)
 *   &sala=CÓDIGO            abre el enlace de una sala (como /sala/CÓDIGO)
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../index.css';
import { set_access_token } from '../http';
import { create_chat_client } from '../chat/chat_client';
import RoomsScreen from './RoomsScreen';
import { create_mock_rooms_server, type mock_user } from './mock_rooms_api';
import { create_room_client } from './room_client';
import { create_polling_events_source, type room_events_source } from './room_events';
import { create_fake_realtime_client } from '../app/fake_realtime';
import { create_realtime_room_events } from '../app/room_realtime';

const params = new URLSearchParams(window.location.search);
const mode = params.get('mode') ?? 'duo';
const sala = params.get('sala');

const server = create_mock_rooms_server({ first_turn: 'host' });
(window as unknown as { __online_dev__: unknown }).__online_dev__ = { server };
const ana: mock_user = { id: 'ana', nickname: 'ana' };
const beto: mock_user = { id: 'beto', nickname: 'beto' };
const duo_users = [ana, beto].map((user) => ({ user, client: create_room_client(server.transport_for(user)), chat: create_chat_client(server.transport_for(user)) }));

function Duo() {
  return (
    <div className="grid gap-6 p-3 lg:grid-cols-2">
      {duo_users.map(({ user, client, chat }) => (
        <div key={user.id} data-testid={`pane-${user.id}`} className="min-w-0">
          <div className="mb-2 text-xs uppercase tracking-widest text-radar-400">Jugador: {user.nickname}</div>
          <RoomsScreen client={client} chat={chat} events={server.events} initial_code={user.id === 'beto' ? sala : null} />
        </div>
      ))}
    </div>
  );
}

/** `&rt=fake`: eventos por Realtime simulado (las pruebas emiten y cortan el canal desde `window.__rt__`). */
function make_events(): room_events_source {
  const poll = Number(params.get('poll') ?? 400);
  if (params.get('rt') !== 'fake') return create_polling_events_source(poll);
  const client = create_fake_realtime_client(null);
  (window as unknown as { __rt__: unknown }).__rt__ = client;
  const backup = Number(params.get('backup') ?? 60_000);
  return create_realtime_room_events({ access_token: 'fake', load_client: async () => client, fallback_idle_ms: poll, live_backup_ms: backup, live_hidden_ms: backup });
}
const http_events = make_events();

function Http() {
  const user = params.get('user') ?? 'ana';
  set_access_token(user);
  return (
    <div className="p-3">
      <RoomsScreen events={http_events} initial_code={sala} />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode>{mode === 'http' ? <Http /> : <Duo />}</StrictMode>);
