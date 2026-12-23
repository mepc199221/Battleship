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

Migración `0003_friendships.sql` (tabla, índices, RLS, RPC) aplicada primero en QA; sin datos previos.
