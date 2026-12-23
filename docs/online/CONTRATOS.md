# Contratos del modo online (MVP de 1 semana)

Fuente de verdad compartida por las specs de OpenSpec y los agentes. Cambiar un contrato = actualizar este archivo y las specs afectadas.

## Stack
Cliente React (Vercel) · Supabase (Postgres + Auth Google + Realtime) · funciones serverless en `api/` (Vercel, Node/TypeScript) que reutilizan `src/engine/` · Sentry (`@sentry/react` y `@sentry/node`). Entornos: `qa` (rama `main-online`) y `production` (rama `main`).

## Tablas (esquema `public`, todas con RLS activo)
- `profiles(id uuid pk = auth.users.id, nickname text unique 3-14, friend_code text unique, general_seed text, created_at, last_seen_at)`
- `friendships(id, requester_id, addressee_id, status 'pending'|'accepted'|'blocked', created_at)` · par único
- `rooms(id, code text unique, host_id, guest_id null, status 'waiting'|'placing'|'battle'|'finished'|'abandoned', turn_player_id null, turn_deadline timestamptz null, winner_id null, created_at, finished_at null)`
- Columnas adicionales de `rooms` (diseño de `online-salas-partida`): `invited_id`, `shot_count`, `host_seen_at`, `guest_seen_at`, `last_activity_at`, banderas de revancha y `end_reason`.
- `room_boards(room_id, player_id, ships jsonb, ready bool)` · **SELECT solo del propio jugador**; el servidor (service role) lee ambos
- `room_shots(id, room_id, n int, shooter_id, cell text 'A1'..'J10', result 'water'|'hit'|'sunk', ship_id text null, created_at)` · legible por los dos participantes, solo contiene resultados
- `room_messages(id, room_id, sender_id, body text ≤280, created_at)` · legible y escribible solo por participantes
- `match_results(id, room_id, winner_id, loser_id, winner_shots, loser_shots, finished_at)` · solo escribe el servidor
- Vista `friends_ranking`: victorias, derrotas y precisión entre amigos aceptados.

## Seguridad no negociable
- El cliente nunca escribe `rooms`, `room_boards`, `room_shots` ni `match_results`: solo las funciones del servidor.
- Un cliente nunca puede leer `room_boards` del rival (prueba automática obligatoria).
- Validación de la flota y de cada disparo con `src/engine/` en el servidor; el turno y el tiempo los decide el servidor.
- Sentry: solo el id interno del usuario; nunca correo ni nombre.

## API serverless (todas exigen el JWT de Supabase)
- `POST /api/rooms` → crea sala y devuelve `{ code }`
- `POST /api/rooms/join` `{ code }`
- `POST /api/rooms/ready` `{ code, ships }` (valida la flota)
- `POST /api/rooms/shoot` `{ code, cell }` → `{ result, ship_id?, game_over? }`
- `POST /api/rooms/abandon` `{ code }` · `POST /api/rooms/rematch` `{ code }`
- Adicionales: `GET /api/rooms/state`, `POST /api/rooms/heartbeat`, `POST /api/rooms/tick` y `POST /api/rooms/challenge` (retar a un amigo).
- Expiración de salas y abandonos: función SQL `expire_rooms()` programada con `pg_cron` de Supabase (no Vercel Cron: el plan gratuito solo permite ejecuciones diarias).
- Chat: `POST /api/rooms/chat` y `POST /api/rooms/chat/report` (tabla `chat_reports`). Ranking: `GET /api/ranking`, `GET /api/matches`, `GET /api/matches/export`; `match_results` añade el campo de impactos.
- Errores: `{ error: { code, message } }` con códigos estables (`not_your_turn`, `invalid_fleet`, `cell_already_shot`, `room_full`, …).

## Realtime
- Presencia: canal `presence:global`, carga `{ user_id, status: 'online'|'in_game'|'away' }`.
- Sala: canal `room:<code>`; eventos `player_joined`, `player_ready`, `battle_started`, `shot_resolved`, `turn_changed`, `game_over`, `chat`.
