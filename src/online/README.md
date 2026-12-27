# Interfaz online: amigos, presencia y ranking

Todo se expone desde `src/online/friends/index.ts` y `src/online/ranking/index.ts`. Nada de aquí requiere Supabase: sin cuenta el juego local no cambia.

## Piezas
- `FriendsPage` (`presence`, `on_challenge(friend_id)`, `on_back?`): lista con estados (en línea, en partida, ausente, desconectado), agregar por código/apodo/enlace, solicitudes recibidas y enviadas (aceptar, rechazar, cancelar, bloquear), eliminar y desbloquear. «Retar» solo llama a `on_challenge`; la sala la crea otro módulo.
- `InvitePage` (`code`, `signed_in`, `on_login_required`, `on_done`): destino de `/invitar/<código>`. Sin sesión guarda el código en `sessionStorage` (`pending_invite`) para volver tras iniciar sesión.
- `RankingPage` y `MatchHistoryPage` (historial con «Cargar más» y exportar a bitácora).
- `presence_source` (interfaz) + `create_mock_presence` (simulada) + `create_presence_tracker` (publica `online`/`away`/`in_game`; temporizadores inyectables). La implementación real sobre el canal `presence:global` de Realtime queda pendiente; mientras tanto `unavailable_presence` muestra la lista sin estados.
- Dobles de API que implementan `http_transport`: `create_mock_friends_api`, `create_mock_ranking_api` (se instalan con `set_transport` de `src/online/http.ts`).

## Integración pendiente en `src/App.tsx` (no tocado en esta rama)
1. Elegir la pantalla en un estado `screen` (como el resto de la app) y montar `<FriendsPage presence={...} on_challenge={...} />`, `<RankingPage />`, `<MatchHistoryPage />`.
2. Detectar `location.pathname` con `parse_invite_path` y montar `<InvitePage />`; al iniciar sesión, leer `pending_invite.read()`.
3. Llamar a `create_presence_tracker(source).start()` al tener sesión, `set_visible` con `visibilitychange`, `activity` con puntero/teclado y `set_in_game` desde la sala.
4. `set_access_token` de `http.ts` ya añade el JWT; en desarrollo sin backend usar los dobles.

## Rutas de amistades (propuestas, a acordar con backend)
El contrato solo define las RPC; el cliente usa: `GET /api/friends`, `POST /api/friends/{request,respond,cancel,remove,block,unblock}`, `GET /api/friends/invite?code=`. Ranking: `GET /api/ranking` → `{ rows: [{ user_id, nickname, general_seed, wins, losses, accuracy (0-100), is_self? }] }`; `GET /api/matches?cursor=` → `{ matches: [{ id, opponent_nickname, result, shots, hits, finished_at }], next_cursor }`; `GET /api/matches/export?id=` → `{ filename, markdown }`. Los nombres exactos de campos deben confirmarse con `online-backend-BS-dev`.

## Banco de pruebas
`/src/online/friends/harness.html?view=friends|ranking|history|invite` (solo desarrollo; no entra en el build). Lo usan las E2E de `tests/e2e/online_amigos.spec.ts`.
