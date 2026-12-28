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
El contrato solo define las RPC; el cliente usa: `GET /api/friends`, `POST /api/friends/{request,respond,cancel,remove,block,unblock}`, `GET /api/friends/invite?code=`. Ranking: `GET /api/ranking` → `{ rows: [{ user_id, nickname, general_seed, wins, losses, accuracy (0-100), is_self? }] }`; `GET /api/matches?cursor=` → `{ matches: [{ id, opponent_nickname, result, shots, hits, finished_at }], next_cursor }`; `GET /api/matches/export?id=` → `{ filename, markdown }`. Los nombres exactos de campos deben confirmarse con `BS-dev-backend-online`.

## Banco de pruebas
`/src/online/friends/harness.html?view=friends|ranking|history|invite` (solo desarrollo; no entra en el build). Lo usan las E2E de `tests/e2e/online_amigos.spec.ts`.

## Artefactos (pestaña «Artefactos», Fase 1)
Código en `src/online/artefactos/`; contrato en `docs/artefactos/CONTRATO.md`. Visible solo con sesión (`online-menu-artifacts`, con el saldo); sin cuenta no se monta y el juego local no cambia. No requiere Supabase.
- `ArtefactosPage` (`on_back`, `on_balance?`): saldo en Anclas, bonificación diaria, pestañas Tienda / Inventario / Movimientos (`role="tablist"`, flechas, Inicio y Fin), filtros (categoría, modo, rareza, «los que puedo pagar»), confirmación de compra (`CompraDialog`: una `idem_key` por intento, reutilizada si falla la red) y equipar/desequipar cosméticos. Región `aria-live` (`artefactos-anuncio`) para los resultados.
- `EquipoSelector` («Mi equipo»): lo usa `HistoriaApp` antes de zarpar con sesión; Reparación y Radio, máx. 2 por artículo, siempre «Sin artículos». `HistoriaJuego` recibe `equipo`, muestra el botón Reparación (tecla E) y el Radio con las unidades llevadas; el diálogo final muestra las Anclas ganadas, el aviso de tope diario y lo devuelto.
- `textos.ts`: TODOS los textos (nombres, descripciones, motivos, errores por código) en un solo objeto, y la moneda como constante única (`moneda.simbolo`/`uno`/`otros`: «⚓», «Ancla/Anclas»; inglés previsto «Anchor/Anchors»).
- `artefactos_api.ts`: cliente de `/api/artefactos/<acción>` sobre `http.ts`; `mock_artefactos_api.ts` es el simulado (también dentro de `create_sim_backend`, con 300 Anclas de arranque solo en desarrollo).
- Banco de pruebas: `/src/online/artefactos/harness.html?saldo=500&view=page|equipo&inv=radio:2&falla=500|401&latencia=300` (solo desarrollo). E2E: `tests/e2e/artefactos.spec.ts` y `tests/e2e/artefactos_online.spec.ts`; unitarias: `tests/unit/artefactos_cliente.spec.ts`.
- Pendiente: vista previa 3D con `Fleet3D` (hoy icono 2D), aplicar cosméticos equipados a la flota y a la escena de historia, atajos 1/2/3, «Mi equipo» en salas `artefactos` (Fase 3).
