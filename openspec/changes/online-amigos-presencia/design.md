## Contexto

Depende de `online-fundacion` y `online-auth-perfil`. Contrato en `docs/online/CONTRATOS.md` (`friendships`, canal `presence:global`).

## Decisiones

- **Modelo:** `friendships(id, requester_id, addressee_id, status 'pending'|'accepted'|'blocked', created_at)` con restricción de par único independiente del orden (índice único sobre `least(requester_id, addressee_id), greatest(...)`) y `check requester_id <> addressee_id`. En `blocked`, `requester_id` es quien bloquea.
- **Escrituras solo por funciones SQL (RPC)** `security definer` con `search_path` fijo: `send_friend_request(code_or_nickname)`, `respond_friend_request(id, accept)`, `cancel_friend_request(id)`, `remove_friend(user_id)`, `block_user(user_id)`, `unblock_user(user_id)`. Validan límites (20 pendientes), bloqueos y autoría usando `auth.uid()`. El cliente no tiene `insert/update/delete` directo.
- **RLS:** `select` solo si `auth.uid()` es `requester_id` o `addressee_id`; un bloqueo no es visible para el bloqueado (la vista lo excluye).
- **Búsqueda:** la RPC resuelve por `friend_code` o por `lower(nickname)` exacto; ante bloqueo o inexistencia devuelve el mismo error.
- **Enlace de invitación:** `/invitar/<friend_code>`; el cliente guarda el código pendiente en `sessionStorage`, pide iniciar sesión (usuario y clave) si hace falta y luego muestra la confirmación.
- **Presencia:** Supabase Realtime Presence en `presence:global`; carga `{ user_id, status }`. Como un canal público expone todos los estados a quien se una, se usa un canal **privado** con autorización por RLS de `realtime.messages`: solo se permite recibir la presencia de usuarios que son amigos aceptados. Si no fuera viable en el plan gratuito, la alternativa es un canal por persona `presence:user:<id>` al que se suscriben solo sus amigos (decisión a confirmar en la tarea 2.1).
- **Estados:** `online` al conectar; `away` tras 5 minutos de inactividad o `visibilitychange` oculto; `in_game` lo fija la sala (cambio posterior) mediante una función del cliente `set_presence_status`. Expiración de 60 s con latidos propios de Realtime.
- **Cliente:** `friends.ts` (llamadas RPC), `presence.ts` (suscripción y publicación), `FriendsPage` (lista, solicitudes, agregar por código/apodo, copiar enlace, bloquear).

## Riesgos

- La autorización fina de presencia en Realtime es lo más delicado; se cubre con la prueba de seguridad y el plan alternativo.
- Spam de solicitudes: límite por persona y respuesta idéntica ante bloqueo.
- Condiciones de carrera al enviar solicitudes cruzadas simultáneas: el índice único de par más una regla que convierte la solicitud cruzada en aceptación.

## Plan de migración

Migración `0004_amistades.sql` (tabla, índices, RLS, RPC) aplicada primero en QA; sin datos previos.

## Decisión 2.1 (presencia): canal privado POR PERSONA `presence:user:<uuid>`

El modelo previsto (un canal global privado con autorización por amistad) **no sirve**: en Realtime la política de `realtime.messages` decide si una conexión puede *unirse* a un topic y recibir mensajes de él, no qué entradas de Presence ve cada miembro. En `presence:global` todo el que entra vería el estado de todos. Se adopta la alternativa prevista:

- Cada persona publica (`track`) solo en su canal privado `presence:user:<su user_id>`; la carga sigue siendo `{ user_id, status }`.
- Sus amigos aceptados se suscriben al canal de cada amigo. La política `presencia_leer_amigos` (select sobre `realtime.messages`, extensión `presence`) usa `public.can_read_presence(topic)`: dueño o amistad `accepted`. La política `presencia_publicar_propia` (insert) usa `public.can_publish_presence(topic)`: solo el dueño; ni un amigo puede suplantar el estado.
- Quitar al amigo o bloquear borra la fila `accepted`, así que el acceso se corta en la siguiente comprobación. Una solicitud `pending` no da presencia. Aviso: Realtime cachea la autorización al unirse al canal; el cliente debe volver a unirse (o la lista de amigos refrescarse) tras eliminar o bloquear, y el bloqueo se aplica de inmediato en el siguiente join.
- `canal global` del contrato (`presence:global`) queda sustituido: ver `docs/online/CONTRATOS.md`.

Límites del plan gratuito de Supabase Realtime (a revalidar en el panel antes de lanzar; cifras conocidas a la fecha de esta nota): 200 conexiones simultáneas, 100 canales por conexión, 100 mensajes/s y 100 uniones a canal/s en el proyecto, 10 eventos de presencia/s por canal. Consecuencias: cada cliente abre 1 + N canales (N amigos), así que se recomienda limitar a unos 50 amigos por persona (no impuesto todavía: pendiente de decidir) y suscribirse de forma perezosa (solo con la lista de amigos abierta o en línea). Con 200 conexiones concurrentes el tope real de jugadores simultáneos es ese. Sin Realtime la lista se muestra sin estados (degradación ya prevista).

Verificación: las políticas se prueban en PGlite (`tests/online/amistades.spec.ts`, bloque «presencia»), con una simulación de `realtime.messages`; **no** hay prueba de concepto contra un Realtime real (no se llamó a Supabase). La demostración con tres clientes Realtime reales (tareas 2.1/2.2/4.4) queda pendiente en QA.
