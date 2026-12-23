## Context

El motor (`src/engine/`) es puro e inmutable: `fire_at(board, coord)` resuelve un disparo, `place_ship`/`can_place_ship` validan despliegues, `fleet_specs` define la flota y `is_fleet_sunk` detecta el fin. Se ejecuta en Node sin cambios, así que las funciones serverless lo importan directamente. El contrato de datos y de API está en `docs/online/CONTRATOS.md`; este diseño lo respeta y lista sus ajustes mínimos. Vercel no mantiene WebSockets: todo el tiempo real pasa por Supabase Realtime y el servidor es un conjunto de funciones sin estado. Ver `proposal.md` para el motivo.

## Goals / Non-Goals

**Goals**
- Servidor sin estado en memoria: todo el estado de la sala vive en Postgres, por lo que reconexión y reinicios de función no pierden partidas.
- Cada disparo es atómico: nunca hay dos disparos con el mismo número ni dos cambios de turno.
- Turnos y abandono verificables sin un proceso permanente.

**Non-Goals**
- No se diseña la capa de amigos ni de chat; solo se consume la amistad aceptada para retar.
- No hay lógica de ranking: solo se escribe `match_results`.

## Decisions

### D1. Máquina de estados de la sala
```
waiting --(invitado entra)--> placing --(ambos listos)--> battle --(último buque / abandono)--> finished | abandoned
waiting|placing --(30 min sin actividad)--> abandoned
finished --(ambos piden revancha)--> sala nueva en placing
```
Las transiciones solo las hace el servidor y cada una verifica el estado de partida (`status` esperado), de modo que una petición repetida o tardía no cambia nada. Cada transición emite el evento Realtime correspondiente.

### D2. Funciones sin estado con el motor reutilizado
Cada petición de `api/rooms/*` verifica el JWT de Supabase, carga la sala y los tableros con la clave de servicio, reconstruye el tablero del objetivo a partir de `room_boards.ships` más los disparos guardados y llama a `fire_at`. Alternativa descartada: un servidor Node con WebSockets propio (no es posible en Vercel y añade infraestructura).

### D3. Atomicidad del disparo
El número de disparo `n` se calcula como `max(n)+1` y `room_shots` tiene restricción única `(room_id, n)`. El cambio de turno se hace con un `UPDATE rooms ... WHERE id=… AND status='battle' AND turn_player_id=<tirador> AND shot_count=<esperado>`; si afecta 0 filas, la petición pierde la carrera y responde `not_your_turn`. Alternativa descartada: bloqueo pesimista `SELECT … FOR UPDATE` desde la función serverless (las conexiones HTTP efímeras lo hacen frágil); se admite hacerlo dentro de una función SQL si la prueba de carrera lo exige.

### D4. Mapeo del resultado del motor al contrato
El motor devuelve `outcome` (`water|hit|sunk`) y `ship_name`; la API devuelve el contrato (`result`, `ship_id`) usando `fleet_specs` para pasar de nombre a id. Para `hit` el cliente recibe el `ship_id` solo si el contrato lo permite; el MVP lo devuelve en `hit` y `sunk` y el cliente no lo usa para inferir posiciones.

### D5. Tiempos sin proceso permanente
- El límite (`turn_deadline`) lo escribe el servidor al cambiar de turno (ahora + 45 s). Los relojes de los clientes son solo visuales.
- **Evaluación perezosa:** cada petición (`shoot`, `ready`, `state`) comprueba si el turno venció y, si es así, aplica primero la pérdida de turno de forma idempotente.
- **Barrido programado:** una función SQL `expire_rooms()` ejecutada por `pg_cron` de Supabase cada minuto aplica turnos vencidos, abandonos y salas inactivas aunque nadie haga peticiones.
- **Empuje del cliente:** cuando la cuenta atrás llega a cero el cliente llama al endpoint idempotente `POST /api/rooms/tick` para que el cambio llegue al instante en lugar de esperar al barrido.
Alternativa descartada: Vercel Cron (el plan gratuito solo permite ejecuciones diarias).

### D6. Detección de desconexión
Cada jugador envía un latido (`POST /api/rooms/heartbeat`, cada 20 s) que actualiza `host_seen_at` o `guest_seen_at`; además se usa Presence del canal `room:<code>` para mostrar «Rival desconectado» al instante. El abandono (más de 2 min) se decide por los sellos de tiempo en el barrido y en las peticiones, nunca solo por Presence, para evitar abandonos falsos por caídas breves de Realtime.

### D7. Reconexión
`GET /api/rooms/state?code=` devuelve la vista del jugador: su flota con los disparos recibidos, los resultados de sus disparos (`room_shots`), el turno, el límite y el estado. Tras reconectar, el cliente se suscribe de nuevo a `room:<code>` y reconcilia por el número de disparo `n`, descartando eventos ya aplicados.

### D8. Seguridad (RLS y escritura)
- `room_boards`: política `SELECT USING (player_id = auth.uid())`; sin políticas de INSERT, UPDATE ni DELETE (solo la clave de servicio, que ignora RLS).
- `rooms` y `room_shots`: `SELECT` para participantes (anfitrión, invitado o invitado por reto); sin escritura desde el cliente.
- `match_results`: sin acceso directo de cliente; el ranking lo lee a través de una vista.
- Las funciones validan el JWT y que el usuario pertenezca a la sala antes de cualquier acción. La clave de servicio solo existe en variables de entorno del servidor.
- Los eventos de Realtime se emiten desde el servidor, con solo datos públicos.
- La flota completa del rival se revela tras `game_over` leyendo un endpoint que verifica `status in (finished, abandoned)`.

### D9. Retos a amigos
Se añade `rooms.invited_id`. Al retar, la función verifica amistad aceptada y ausencia de bloqueo, crea la sala con `invited_id` y notifica por Broadcast al canal privado del amigo. Solo el invitado (o nadie más) puede unirse a esa sala. Alternativa descartada: tabla de invitaciones aparte (más piezas para el MVP).

### D10. Cliente
Una capa `online_client` (cliente de Supabase + fetch a `api/`) expone `create_room`, `join_room`, `submit_fleet`, `shoot`, `leave`, `get_state` y una suscripción tipada a los eventos. Los componentes `TacticalBoard`, `Fleet3D`, `GeneralAvatar` se reutilizan; el tablero rival se pinta solo con resultados. El enlace `/sala/<código>` se resuelve con enrutado por URL (requiere reescritura a `index.html` en Vercel). El juego local no importa Supabase (carga diferida) para seguir funcionando sin cuenta.

### Ajustes al contrato (a aplicar en `docs/online/CONTRATOS.md` en la tarea 1.1)
- `rooms`: columnas nuevas `invited_id uuid null`, `shot_count int default 0`, `host_seen_at`, `guest_seen_at`, `last_activity_at`, `host_rematch bool`, `guest_rematch bool`, `end_reason text null ('victory'|'abandon'|'timeout_abandon'|'inactive')`.
- API nueva: `GET /api/rooms/state`, `POST /api/rooms/heartbeat`, `POST /api/rooms/tick`, `POST /api/rooms/challenge`.
- Función SQL `expire_rooms()` y su programación en `pg_cron`.

## Risks / Trade-offs

- [Carrera entre dos disparos simultáneos] → restricción única `(room_id, n)` y actualización condicional del turno; prueba de carrera obligatoria.
- [Arranque en frío de las funciones afecta la latencia del disparo] → función mínima, sin dependencias pesadas, y objetivo de p95 < 1 s en QA medido con Sentry.
- [Reloj del cliente desincronizado] → el servidor es la autoridad y envía `turn_deadline` absoluto; el cliente muestra la diferencia con la hora del servidor devuelta en cada respuesta.
- [Cuenta gratuita de Supabase: límite de conexiones Realtime] → un solo canal por sala y por usuario; medir en QA.
- [Abandono falso por mala red] → umbral de 2 min, latido cada 20 s y decisión por sellos de tiempo.
- [Fuga accidental del tablero rival] → política RLS restrictiva por defecto y prueba automática con la sesión del rival (spec `match-security`).
- [Trampas por reintentos] → todas las acciones son idempotentes o se rechazan con código estable.

## Migration Plan

1. Aplicar las migraciones y las políticas RLS en el proyecto Supabase de QA (`main-online`) y activar `pg_cron`.
2. Desplegar las funciones y el cliente en el despliegue de QA de Vercel; sin cambios para quien juega localmente.
3. Verificar con la suite E2E y la revisión de seguridad antes de promover a producción.
4. Reversión: las migraciones son aditivas; basta con desactivar la ruta `/sala/*` y el menú online (bandera de entorno) sin tocar el juego local.

## Open Questions

- Si el invitado de un reto, estando desconectado, debe seguir viendo la invitación 24 h o hasta que caduque la sala (por defecto: hasta que caduque la sala).
