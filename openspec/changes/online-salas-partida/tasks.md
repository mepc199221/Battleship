## 1. Contrato y base de datos

- [x] 1.1 (online-backend-BS-dev) Actualizar `docs/online/CONTRATOS.md` con los ajustes del diseño (columnas nuevas, endpoints `state`, `heartbeat`, `tick`, `challenge`). Aceptación: el contrato refleja la sección «Ajustes al contrato» de `design.md`. Prueba: revisión de diferencias contra `design.md`. ✅ Verificado: CONTRATOS.md refleja las columnas, endpoints y `expire_rooms()` de «Ajustes al contrato»; ampliado con `rematch_code` y la lista de errores.
- [ ] 1.2 (online-backend-BS-dev) Migración de `rooms` y `room_shots` con restricción única `(room_id, n)` y códigos de sala únicos. Aceptación: la migración se aplica en QA sin errores y rechaza `n` duplicado. Prueba: prueba SQL/integración de inserción duplicada. ⏳ `rooms`/`room_shots` con `unique (room_id, n)` y código único probados en PGlite; falta aplicar `0005_salas.sql` en el proyecto Supabase de QA (`supabase db push` con la cuenta real).
- [x] 1.3 (online-backend-BS-dev) Migración de `room_boards` y `match_results`. Aceptación: tablas creadas con claves foráneas y un solo tablero por jugador y sala. Prueba: prueba de integración de restricciones. ✅ `0005_salas.sql`: FK, un tablero por jugador y sala, resultado único por sala; `npx playwright test tests/online/salas.spec.ts` (20 pruebas, PGlite + dobles).
- [x] 1.4 (online-backend-BS-dev) Políticas RLS: `room_boards` solo lectura del dueño; `rooms`/`room_shots` lectura de participantes; sin escritura de cliente. Aceptación: se cumplen los escenarios de `match-security`. Prueba: tarea 9.1. ✅ políticas en `0005_salas.sql` más revoke de escritura; pruebas de RLS por rol en `npx playwright test tests/online/salas.spec.ts` (20 pruebas, PGlite + dobles) (dueño, rival, ajeno, anónimo; escritura rechazada con `permission denied`).
- [ ] 1.5 (online-backend-BS-dev) Función SQL `expire_rooms()` y programación con `pg_cron` cada minuto. Aceptación: aplica turnos vencidos, abandonos y salas inactivas de forma idempotente. Prueba: prueba de integración con relojes simulados (tarea 8.3). ⏳ `expire_rooms()` hecha y probada en PGlite; la programación con `pg_cron` está en la migración pero solo se activa si la extensión existe: falta activarla en QA (Database > Extensions) y comprobar `select * from cron.job`.

## 2. Núcleo de juego en el servidor

- [x] 2.1 (online-backend-BS-dev) Módulo `api/_lib/room_engine` que valida una flota recibida con `fleet_specs`, `can_place_ship` y límites del tablero. Aceptación: acepta flotas válidas y devuelve `invalid_fleet` para solapes, fuera de rango, incompletas o tamaños erróneos. Prueba: pruebas unitarias con casos válidos e inválidos. ✅ `api/_lib/rooms/room_engine.ts` (`validate_fleet`); `tests/unit/online_rooms.spec.ts`.
- [x] 2.2 (online-backend-BS-dev) Reconstruir el tablero objetivo desde `ships` y los disparos guardados y resolver con `fire_at`, mapeando nombre de buque a `ship_id`. Aceptación: resultados idénticos al motor local para la misma secuencia. Prueba: prueba unitaria comparando con `create_fixed_fleet`. ✅ `resolve_shot`/`rebuild_target_board`; prueba contra `fire_at` y `create_fixed_fleet` en `tests/unit/online_rooms.spec.ts`.
- [x] 2.3 (online-backend-BS-dev) Utilidades de autenticación: verificar el JWT de Supabase y comprobar pertenencia a la sala. Aceptación: token inválido o usuario ajeno devuelve error sin ejecutar acciones. Prueba: pruebas de integración de los endpoints. ✅ `verificar_jwt` + `not_in_room`; token inválido/caducado/ajeno rechazado sin guardar nada (`npx playwright test tests/online/salas.spec.ts` (20 pruebas, PGlite + dobles)).
- [ ] 2.4 (online-backend-BS-dev) Emisor de eventos Realtime desde el servidor con payloads públicos tipados. Aceptación: ningún payload contiene casillas de buques sanos. Prueba: prueba unitaria que inspecciona los payloads de cada evento. ⏳ `room_event` tipados y payloads inspeccionados en pruebas; `deps_reales.ts` difunde por la API REST de Realtime pero no se ha probado contra Supabase real. Además `expire_rooms()` (SQL) no emite eventos: los clientes recuperan el cambio con `state`/`tick`.

## 3. Endpoints de la sala

- [x] 3.1 (online-backend-BS-dev) `POST /api/rooms`: crea sala y devuelve el código. Aceptación: escenarios «Crear sala» y «sin sesión». Prueba: integración. ✅ `api/rooms/index.ts`; con y sin sesión (`npx playwright test tests/online/salas.spec.ts` (20 pruebas, PGlite + dobles)).
- [x] 3.2 (online-backend-BS-dev) `POST /api/rooms/join`: une al invitado, pasa a `placing` y emite `player_joined`. Aceptación: escenarios de invitado, sala llena, código inexistente y propio anfitrión. Prueba: integración. ✅ `api/rooms/join.ts`; invitado, sala llena, inexistente, propio anfitrión, `not_invited` (`npx playwright test tests/online/salas.spec.ts` (20 pruebas, PGlite + dobles)).
- [x] 3.3 (online-backend-BS-dev) `POST /api/rooms/ready`: valida y guarda la flota, emite `player_ready`, inicia la batalla y sortea el turno cuando ambos están listos. Aceptación: escenarios de flota válida, inválida, fuera de fase y «Ambos listos». Prueba: integración. ✅ `api/rooms/ready.ts`; flota válida/inválida/fuera de fase/ambos listos (`npx playwright test tests/online/salas.spec.ts` (20 pruebas, PGlite + dobles)).
- [x] 3.4 (online-backend-BS-dev) `POST /api/rooms/shoot`: resuelve el disparo de forma atómica, cambia el turno y emite `shot_resolved`, `turn_changed` y `game_over`. Aceptación: escenarios de `match-play` y `match-security` sobre disparos. Prueba: integración y prueba de carrera de dos disparos simultáneos. ✅ `api/rooms/shoot.ts`; fuera de turno, repetido, inválido, ajeno y carrera de dos disparos simultáneos (`npx playwright test tests/online/salas.spec.ts` (20 pruebas, PGlite + dobles)).
- [x] 3.5 (online-backend-BS-dev) `GET /api/rooms/state`, `POST /api/rooms/heartbeat` y `POST /api/rooms/tick` idempotentes. Aceptación: el estado coincide con la vista de cada jugador y `tick` no duplica acciones. Prueba: integración. ✅ `api/rooms/state.ts`, `heartbeat.ts`, `tick.ts`; idempotencia comprobada por `rev` sin cambios (`npx playwright test tests/online/salas.spec.ts` (20 pruebas, PGlite + dobles)).
- [x] 3.6 (online-backend-BS-dev) `POST /api/rooms/abandon` y registro en `match_results` al finalizar. Aceptación: abandono voluntario y fin normal guardan ganador y disparos. Prueba: integración. ✅ `api/rooms/abandon.ts`; `match_results` escrito en `rooms_save` al terminar (victoria, abandono voluntario y por desconexión) (`npx playwright test tests/online/salas.spec.ts` (20 pruebas, PGlite + dobles)).
- [x] 3.7 (online-backend-BS-dev) `POST /api/rooms/rematch`: crea la sala nueva cuando ambos aceptan. Aceptación: escenarios de revancha con uno y con ambos. Prueba: integración. ✅ `api/rooms/rematch.ts`; uno solo y ambos (`npx playwright test tests/online/salas.spec.ts` (20 pruebas, PGlite + dobles)).
- [x] 3.8 (online-backend-BS-dev) `POST /api/rooms/challenge`: verifica amistad aceptada, crea la sala con `invited_id` y notifica al amigo. Aceptación: reto a amigo y reto a quien no es amigo o bloqueó. Prueba: integración. ✅ `api/rooms/challenge.ts` contra `friendship_lookup` inyectable (doble en pruebas; la tabla `friendships` la crea otro cambio, `deps_reales.ts` consulta `friendships(requester_id, addressee_id, status)` y NO está probado contra la tabla real) (`npx playwright test tests/online/salas.spec.ts` (20 pruebas, PGlite + dobles)).
- [ ] 3.9 (online-backend-BS-dev) Sentry en las funciones con solo el id interno y el código de sala. Aceptación: un error provocado llega a Sentry de QA sin correo, nombre ni flota. Prueba: prueba unitaria del filtro `beforeSend` más comprobación manual en QA. ⏳ los endpoints reportan a Sentry solo el id interno (handler común); falta añadir el código de sala al contexto y la comprobación manual en QA.

## 4. Capa cliente

- [ ] 4.1 (online-frontend-BS-dev) `online_client`: cliente de Supabase, funciones de API y suscripción tipada a `room:<code>`, con carga diferida para no afectar el juego local. Aceptación: el juego local arranca sin importar Supabase. Prueba: prueba E2E del modo local y comprobación del tamaño del paquete inicial.
- [ ] 4.2 (online-frontend-BS-dev) Enrutado de `/sala/<código>` y reescritura en Vercel hacia `index.html`. Aceptación: abrir el enlace directamente carga la sala. Prueba: prueba E2E con navegación directa.
- [ ] 4.3 (online-frontend-BS-dev) Hook `use_online_match` que reconcilia estado y eventos por el número de disparo `n`, sincroniza el reloj con el servidor y gestiona latido y reconexión. Aceptación: eventos duplicados o desordenados no corrompen el estado. Prueba: prueba unitaria con secuencias de eventos simuladas.

## 5. Pantallas

- [ ] 5.1 (online-frontend-BS-dev) Lobby: «Crear sala», copiar enlace, unirse por código y estados de error. Aceptación: flujo crear y compartir enlace con mensajes en español. Prueba: E2E.
- [ ] 5.2 (online-frontend-BS-dev) Sala de despliegue online reutilizando la colocación de flota y el botón «Listo» con estado del rival. Aceptación: el jugador despliega, ve «esperando al rival» y no ve la flota del otro. Prueba: E2E con dos navegadores.
- [ ] 5.3 (online-frontend-BS-dev) Batalla online con `TacticalBoard`, `Fleet3D`, `GeneralAvatar` del rival, indicador de turno y cuenta atrás de 45 s. Aceptación: el radar del rival muestra solo resultados. Prueba: E2E con dos navegadores.
- [ ] 5.4 (online-frontend-BS-dev) Estados de desconexión («Rival desconectado» con cuenta atrás), pérdida de turno, abandono y pantalla final con revancha. Aceptación: escenarios de `match-reconnection` visibles en pantalla. Prueba: E2E.
- [ ] 5.5 (online-frontend-BS-dev) Botón «Retar» en la lista de amigos y banner de invitación recibida. Aceptación: el amigo en línea ve la invitación y entra con un clic. Prueba: E2E con dos navegadores.
- [ ] 5.6 (online-frontend-BS-dev) Revisión de interfaz con `/ux-review` y comprobación en móvil de 390 px. Aceptación: sin desborde horizontal y casillas tocables. Prueba: prueba E2E móvil.

## 6. Pruebas E2E con dos navegadores

- [ ] 6.1 (online-e2e-BS-tester-qa) Utilidades de prueba: dos contextos (anfitrión e invitado), sesiones de prueba contra el proyecto de QA y Sentry desactivado. Aceptación: un helper abre ambos contextos autenticados. Prueba: ejecución de una prueba de humo.
- [ ] 6.2 (online-e2e-BS-tester-qa) Flujo feliz: crear, unirse, desplegar, listo, disparar hasta ganar y `game_over`. Aceptación: los escenarios de `rooms-lifecycle` y `match-play` pasan. Prueba: E2E.
- [ ] 6.3 (online-e2e-BS-tester-qa) Casos negativos en la interfaz: sala llena, código inexistente, disparo repetido y fuera de turno. Aceptación: mensajes claros y sin cambios en la partida. Prueba: E2E.
- [ ] 6.4 (online-e2e-BS-tester-qa) Revancha con uno y con ambos jugadores. Aceptación: escenarios de revancha. Prueba: E2E.

## 7. Reconexión y tiempos

- [ ] 7.1 (online-e2e-BS-tester-qa) Recarga de página en despliegue y en batalla con recuperación del estado exacto. Aceptación: escenarios de reconexión. Prueba: E2E.
- [ ] 7.2 (online-e2e-BS-tester-qa) Turno agotado con reloj controlado y rechazo de disparo vencido. Aceptación: escenarios de tiempo límite. Prueba: E2E con tiempo acelerado en QA.
- [ ] 7.3 (online-e2e-BS-tester-qa) Desconexión corta (vuelve a tiempo), desconexión larga (abandono) y abandono voluntario. Aceptación: escenarios de abandono. Prueba: E2E con cortes de red simulados.

## 8. Pruebas de servidor

- [x] 8.1 (online-e2e-BS-tester-qa) Prueba de carrera: dos disparos simultáneos del mismo jugador solo registran uno. Aceptación: un único `n` y un solo cambio de turno. Prueba: prueba de integración concurrente. ✅ prueba de carrera de dos disparos simultáneos (`npx playwright test tests/online/salas.spec.ts` (20 pruebas, PGlite + dobles)); sobre PGlite, no sobre Postgres de Supabase con conexiones concurrentes.
- [x] 8.2 (online-e2e-BS-tester-qa) Prueba de idempotencia de `tick` y `expire_rooms()` repetidos. Aceptación: no se duplican pérdidas de turno ni resultados. Prueba: integración. ✅ `tick` repetido y `expire_rooms()` repetido sin cambios (`npx playwright test tests/online/salas.spec.ts` (20 pruebas, PGlite + dobles)).
- [x] 8.3 (online-e2e-BS-tester-qa) Pruebas de `expire_rooms()` con sellos de tiempo manipulados (turno vencido, 2 min sin latido, 30 min inactiva). Aceptación: cada caso lleva a la transición esperada. Prueba: integración. ✅ `expire_rooms(p_now)` con turno vencido, 2 min sin latido y 30 min inactiva, comparado con `expire_match` (`npx playwright test tests/online/salas.spec.ts` (20 pruebas, PGlite + dobles)).

## 9. Seguridad

- [ ] 9.1 (online-qa-seguridad) Pruebas automáticas de RLS con la sesión de cada rol: dueño, rival, ajeno y anónimo, para lectura y escritura de las cuatro tablas. Aceptación: se cumplen todos los escenarios de `match-security` sobre aislamiento y escritura. Prueba: suite de integración de RLS. ⏳ las pruebas de RLS de las cuatro tablas con dueño, rival, ajeno y anónimo están en `tests/online/salas.spec.ts`; pendiente la revisión del agente de seguridad.
- [ ] 9.2 (online-qa-seguridad) Revisión de eventos y respuestas para confirmar que no filtran buques sanos ni flota antes de `game_over`. Aceptación: informe sin fugas y prueba automática de inspección de payloads. Prueba: prueba de integración.
- [ ] 9.3 (online-qa-seguridad) Auditoría con `/security-audit` de claves, CORS, validación de entrada y trazas de Sentry. Aceptación: informe por gravedad sin hallazgos críticos abiertos y sin secretos en el repo. Prueba: informe y búsqueda de secretos en el repositorio.

## 10. Cierre

- [ ] 10.1 (online-e2e-BS-tester-qa) Ejecutar la suite completa (255 pruebas existentes más las nuevas) y `npx tsc -b --noEmit`. Aceptación: todo en verde. Prueba: salida de `npx playwright test` y de `tsc`.
- [ ] 10.2 (online-backend-BS-dev) Documentar el cambio en la bóveda de Obsidian (arquitectura online y flujo de sala). Aceptación: notas enlazadas sin enlaces rotos. Prueba: revisor de enlaces de la bóveda.
