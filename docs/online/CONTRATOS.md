# Contratos del modo online (MVP de 1 semana)

Fuente de verdad compartida por las specs de OpenSpec y los agentes. Cambiar un contrato = actualizar este archivo y las specs afectadas.

## Stack
Cliente React (Vercel) · Supabase (Postgres + Auth por usuario y clave + Realtime; Google solo como vínculo de segunda etapa) · funciones serverless en `api/` (Vercel, Node/TypeScript) que reutilizan `src/engine/` · Sentry (`@sentry/react` y `@sentry/node`). Entornos: `qa` (rama `main-online`) y `production` (rama `main`).

## Autenticación (MVP: usuario y clave; Gmail vinculable después)
- Supabase Auth exige correo: la cuenta interna usa el **correo técnico** `<usuario>@jugadores.interno` (dominio configurable en `AUTH_EMAIL_DOMAIN`; se verifica en el prototipo del día 1). Nunca se muestra ni recibe mensajes.
- Usuario: `^[a-z0-9_]{3,14}$`, normalizado a minúsculas, único sin distinguir mayúsculas; es el `profiles.nickname` y no cambia en el MVP. Clave: 8-72 caracteres, sin claves comunes.
- El alta pública de Supabase está **desactivada**: las cuentas se crean solo con `POST /api/auth/register` (Turnstile + límite de registros por IP).
- Límite de intentos con espera exponencial (máx. 15 min) por usuario e IP (hash con sal) y error único `credenciales_invalidas`.
- `POST /api/auth/register` `{ usuario, clave, turnstile_token }` → sesión
- `POST /api/auth/login` `{ usuario, clave }` → `{ access_token, refresh_token }`
- `POST /api/auth/change-password` `{ clave_actual, clave_nueva }` (cierra las demás sesiones)
- `POST /api/auth/logout-all` (cierra todas las sesiones)
- `DELETE /api/account` `{ usuario, clave_actual }` (borra cuenta y datos en cascada)
- Respuestas: `register` → `201 { access_token, refresh_token }`; `login` → `200 { access_token, refresh_token }`; el resto → `200 { ok: true }`. `register`, `login` y `change-password`/`account` aceptan solo `POST`/`DELETE` según la ruta (405 en otro caso).
- Errores propios de auth (`{ error: { code, message } }`): `credenciales_invalidas` (401, «Usuario o clave incorrectos», idéntico para usuario inexistente y clave incorrecta, también en `change-password` y `DELETE /api/account`), `usuario_invalido` y `clave_invalida` (400, con la regla incumplida), `usuario_en_uso` (409, «Ese usuario ya está en uso»), `antibot_invalido` (400), `confirmacion_invalida` (400, el usuario escrito no coincide), `demasiados_intentos` (429, con `error.reintentar_en` en segundos; bloqueo tras 3 fallos seguidos por usuario —2^(n-2) s hasta 900 s— y 10 por IP; registros: 5 por hora por IP).
- `profiles` se consulta desde el cliente con la vista `public_profiles(id, nickname, friend_code, general_seed)` (RLS: lectura para autenticados; `select *` sobre `profiles` falla a propósito); el cliente solo puede hacer `update profiles set general_seed = …` de su propia fila. Sin `insert`/`delete`. La IP en `auth_attempts` se guarda como `sha256(ip + AUTH_IP_SALT)`.
- Variables: `AUTH_EMAIL_DOMAIN`, `TURNSTILE_SECRET_KEY`, `VITE_TURNSTILE_SITE_KEY`, `AUTH_IP_SALT`.
- **Segunda etapa (`online-vinculo-gmail`):** `linkIdentity` de Google a la cuenta existente (vinculación manual activada), entrar con Google a la misma cuenta, recuperar clave con `POST /api/auth/set-password` (solo tras acceso con Google de menos de 10 minutos). El ID y secreto de OAuth de Google solo se necesitan en esa etapa y viven en Supabase.
- Tabla interna `auth_attempts(key, kind, failed, locked_until, updated_at)`: solo accesible con la clave de servicio.

## Tablas (esquema `public`, todas con RLS activo)
- `profiles(id uuid pk = auth.users.id, nickname text unique (= usuario, 3-14), friend_code text unique, general_seed text, created_at, last_seen_at)`
- `friendships(id, requester_id, addressee_id, status 'pending'|'accepted'|'blocked', created_at)` · par único
- `rooms(id, code text unique, host_id, guest_id null, status 'waiting'|'placing'|'battle'|'finished'|'abandoned', turn_player_id null, turn_deadline timestamptz null, winner_id null, created_at, finished_at null)`
- Columnas adicionales de `rooms` (diseño de `online-salas-partida`): `invited_id`, `shot_count`, `host_seen_at`, `guest_seen_at`, `last_activity_at`, banderas de revancha (`host_rematch`, `guest_rematch`), `rematch_code` (código de la sala de revancha cuando ya se creó) `end_reason` (`victory`|`abandon`|`timeout_abandon`|`inactive`) y `rev` (versión para concurrencia optimista; solo la usa el servidor).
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
- Adicionales: `GET /api/rooms/state?code=`, `POST /api/rooms/heartbeat` `{ code }`, `POST /api/rooms/tick` `{ code }` y `POST /api/rooms/challenge` `{ friend_id }` (retar a un amigo; `201 { code }`, `403 not_friends` si no es amigo aceptado, sin distinguir bloqueo).
- Respuestas (implementadas en `api/_lib/rooms/servicio.ts`): `POST /api/rooms` → `201 { code }`; `join` → `{ code, status }`; `ready` → `{ ok, status, turn_player_id?, turn_deadline? }`; `shoot` → `{ n, result, ship_id, sunk_cells?, game_over, winner_id?, turn_player_id, turn_deadline }`; `state` → vista del jugador (`player_view`) + `server_now` y, solo con la sala `finished`/`abandoned`, `fleets { own, opponent }`; `rematch` → `{ ok, you_requested, opponent_requested, rematch_code }`; `abandon` → `{ ok, status }`. Nunca se devuelve el tablero del rival antes de `game_over`.
- Persistencia: el servidor guarda cada transición con la función SQL `rooms_save(payload)` (atómica, versión `rev` + `unique (room_id, n)`) y lee con `rooms_load(code)`; ambas, `expire_rooms()` y sus auxiliares solo las ejecuta `service_role`. Eventos: Broadcast REST a `room:<code>` y aviso de reto a `user:<id>` (`challenge_received { code, from_id }`).
- Expiración de salas y abandonos: función SQL `expire_rooms()` programada con `pg_cron` de Supabase (no Vercel Cron: el plan gratuito solo permite ejecuciones diarias).
- Chat: `POST /api/rooms/chat` y `POST /api/rooms/chat/report` (tabla `chat_reports`). Ranking: `GET /api/ranking`, `GET /api/matches`, `GET /api/matches/export`; `match_results` añade los impactos de cada jugador: `winner_hits` y `loser_hits` (la precisión es impactos entre disparos propios).
- Errores: `{ error: { code, message } }` con códigos estables (`not_your_turn`, `invalid_fleet`, `cell_already_shot`, `room_full`, …). Lista implementada en `api/_lib/errors.ts` (salas: `room_not_found`, `room_closed`, `cannot_join_own_room`, `not_invited`, `not_in_room`, `wrong_phase`, `already_ready`, `invalid_cell`, `game_not_over`, `not_friends`, `conflict`; chat: `message_empty`, `message_too_long`, `rate_limited` con `retry_after_s`, `cannot_report_self`, `message_not_found`, `invalid_reason`; ranking: `unauthenticated`, `not_in_match`, `invalid_cursor`).
- Lógica pura del servidor (sin red ni SQL) en `api/_lib/rooms/`, `api/_lib/chat/` y `api/_lib/ranking/`; los endpoints son envoltorios delgados sobre ella. Formato de flota enviado en `ready`: `ships: [{ id: 'carrier'|'battleship'|'cruiser'|'submarine'|'destroyer', cells: ['A1','B1',…] }]`.

## Realtime
- Presencia: canal PRIVADO por persona `presence:user:<user_id>` (sustituye a `presence:global`, ver `online-amigos-presencia/design.md`); carga `{ user_id, status: 'online'|'in_game'|'away' }`. Solo el dueño publica; reciben él y sus amigos aceptados (políticas de `realtime.messages`, migración 0004).
- Sala: canal `room:<code>`; eventos `player_joined`, `player_ready`, `battle_started`, `shot_resolved`, `turn_changed`, `game_over`, `chat`.

## Convención de nombres de agentes
`<área>-BS-<rol>`: **BS** = Battleship (Batalla Naval). Rol `dev` para quienes escriben código y `tester-qa` para quienes prueban. Agentes: `online-backend-BS-dev`, `online-frontend-BS-dev`, `online-e2e-BS-tester-qa`, `online-seguridad-BS-tester-qa` (los `tester-qa` están inactivos por ahora).

## Amistades (migración `0004_amistades.sql`, cambio `online-amigos-presencia`)
- RLS de `friendships`: SELECT solo participantes; un bloqueo solo lo ve quien bloqueó (`requester_id` = quien bloquea). Sin INSERT/UPDATE/DELETE para el cliente: solo RPC `security definer` con `auth.uid()`.
- RPC (solo `authenticated`): `send_friend_request(code_or_nickname)`, `respond_friend_request(request_id, accept)`, `cancel_friend_request(request_id)`, `remove_friend(user_id)`, `block_user(user_id)`, `unblock_user(user_id)`, `lookup_invite(code_or_nickname)`, `list_friendships()`, `my_friend_card()`.
- Búsqueda: código de amigo (sin distinguir mayúsculas) o apodo exacto; si no existe, es ambiguo o la persona me bloqueó, el error es el mismo (`not_found`). Solicitud cruzada = aceptación. Máximo 20 pendientes enviadas.
- Errores SQL/API estables: `self_request` 400, `not_found` 404, `already_friends` 409, `already_pending` 409, `too_many_pending` 429, `user_blocked` 409 (solo a quien bloqueó), `request_not_found` 404 (no existe o no es tuya: indistinguible), `friendship_not_found` 404, `profile_required` 403, `unauthenticated` 401, `invalid_request` 400.

### Rutas HTTP (todas con JWT; un único archivo `api/friends/[accion].ts`; `/api/friends` se reescribe a `/api/friends/list` en `vercel.json`)
| Ruta | Cuerpo / query | Respuesta |
|---|---|---|
| `GET /api/friends` | | `{ my_code, my_nickname, friends: [{user_id,nickname,general_seed}], incoming: [{id,user}], outgoing: [{id,user}], blocked: [{user_id,nickname,general_seed}] }` |
| `GET /api/friends/invite?code=` | | `{ code, nickname, general_seed, is_self }` |
| `POST /api/friends/request` | `{ target }` (código o apodo) | `{ result: 'sent'\|'accepted', id }` |
| `POST /api/friends/respond` | `{ id, accept }` | `{ ok: true }` |
| `POST /api/friends/cancel` | `{ id }` | `{ ok: true }` |
| `POST /api/friends/remove` · `block` · `unblock` | `{ user_id }` | `{ ok: true }` |

Diferencias con lo que asumió `src/online/README.md` (rama `online/ui-amigos-ranking`): las rutas y los nombres de campos coinciden. Cambian solo los códigos de error: `not_addressee` y `not_requester` no existen (se unifican en `request_not_found` para no revelar si la solicitud existe); `rate_limited` no se emite todavía (el límite es `too_many_pending`); nuevos: `user_blocked`, `request_not_found`, `friendship_not_found`, `profile_required`, `invalid_request`. Además `/invite` añade `is_self` y `/request` añade `id`. El frontend debe usar `presence:user:<id>` en lugar de `presence:global` y suscribirse al canal de cada amigo. Cliente en servidor: supabase-js con anon key (`SUPABASE_ANON_KEY` o `VITE_SUPABASE_ANON_KEY`) y el JWT del usuario, inyectable en pruebas.
