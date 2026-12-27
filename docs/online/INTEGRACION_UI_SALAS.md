# Integración de la interfaz de salas y chat

Rama `online/ui-salas-chat`. Cambios OpenSpec: `online-salas-partida` (sección 4-5) y `online-chat-sala` (sección 3).

## Qué hay
- `src/online/rooms/`: `RoomsScreen` (lobby ↔ sala), `OnlineLobby`, `OnlineRoom` (espera, despliegue secreto con `FleetPlacement`, batalla con `TacticalBoard`/`Fleet3D`/`GeneralAvatar`, fin y revancha), `use_online_match`, `room_client`, servidor simulado `mock_rooms_api.ts` y origen de eventos `room_events_source`.
- `src/online/chat/`: `RoomChat`, `chat_client`, reglas (mensajes rápidos, emojis, silencio en `localStorage`).
- Todo se exporta desde `src/online/rooms/index.ts` y `src/online/chat/index.ts`. Nada importa Supabase.
- `online-dev.html` + `src/online/rooms/dev_entry.tsx`: página de desarrollo (no entra en el build de producción) con `?mode=duo` (dos jugadores en la misma página) y `?mode=http&user=ana` (usa `fetch` a `/api/*`, que las pruebas E2E interceptan).

## Cómo conectarlo en `src/App.tsx` (pendiente, fuera de esta rama)
```tsx
import { RoomsScreen } from './online/rooms';
// Con backend real: create_room_client() usa el cliente HTTP compartido (set_access_token tras el login).
<RoomsScreen
  events={eventos_realtime}          // implementa room_events_source sobre Supabase Realtime (canal room:<code>)
  initial_code={codigo_de_la_url}    // /sala/<código> → se une solo
  on_navigate={(c) => history.pushState(null, '', c ? `/sala/${c}` : '/')}
  on_exit={salir_del_modo_online}
/>
```
Sin `events` se usa el sondeo de respaldo (`GET /api/rooms/state` cada 2,5 s). Vercel debe reescribir `/sala/*` a `index.html` (tarea 4.2, sin hacer).

## Supuestos sobre el contrato (a confirmar con el backend)
El contrato no fija estos detalles; la interfaz y el servidor simulado asumen:
1. `ships` de `POST /api/rooms/ready`: `[{ id: 'carrier'|…, cells: ['A1','B1',…] }]`.
2. `GET /api/rooms/state?code=` devuelve `room_state` (ver `src/online/rooms/types.ts`): además de lo del diseño, `opponent_connected`, `opponent_abandon_at` (para la cuenta atrás de desconexión), `rematch {me, opponent}`, `rematch_code` y `opponent_ships` solo tras `finished`/`abandoned`. El reloj del turno usa `server_time` y `turn_deadline`.
3. `shot` (respuesta y evento `shot_resolved`) añade `sunk_cells` cuando `result = 'sunk'`, para pintar el buque hundido en el radar.
4. Historial de chat: `GET /api/rooms/chat?code=` → `{ messages: [{ id, sender_id, sender_nickname?, body, created_at }] }` (últimos 50). `POST /api/rooms/chat` → `{ message }`. `POST /api/rooms/chat/report` `{ code, message_id, reason }`. `rate_limited` indica los segundos en el texto del mensaje («Espere 3 s…»).
5. Códigos de error extra usados: `room_not_found`, `cannot_join_own_room`, `not_in_room`, `wrong_phase`, `already_ready`, `not_in_battle`, `invalid_cell`, `message_not_found`.
6. Abrir `/sala/<código>` ejecuta `POST /api/rooms/join`; se espera que sea idempotente para quien ya participa (si responde `cannot_join_own_room` al anfitrión, la interfaz entra igualmente).
7. Eventos `presence` (`{ user_id, online }`) y `resync` (local) se añaden a los del contrato; la revancha y el abandono se reconcilian con `state`.
