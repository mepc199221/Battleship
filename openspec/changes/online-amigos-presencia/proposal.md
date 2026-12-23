## Why

Jugar online con amigos exige poder encontrarlos, agregarlos y saber quién está conectado para retarlo. Es la base social de las salas, el chat y el ranking entre amigos.

## What Changes

- Tabla `friendships` con RLS y pares únicos.
- Agregar amigos por código de amigo, por apodo o abriendo un enlace de invitación.
- Aceptar, rechazar y cancelar solicitudes, eliminar amigos y bloquear personas.
- Lista de amigos y de solicitudes pendientes en la interfaz.
- Presencia en tiempo real en el canal `presence:global` con estados `online`, `in_game` y `away`.
- Los estados de presencia solo son visibles para amigos aceptados.

## Capabilities

### New Capabilities
- `amistades`: solicitudes, aceptación, rechazo, eliminación y bloqueo entre jugadores, con enlaces de invitación.
- `presencia`: estado en línea de los amigos en tiempo real.

### Modified Capabilities

## Impact

- Migración `0003_friendships.sql` con RLS, funciones para operar solicitudes y vista de amigos.
- Funciones de base de datos (RPC) en lugar de escrituras directas, para validar reglas.
- Cliente: `src/services/friends.ts`, `src/services/presence.ts`, pantalla `FriendsPage` y ruta `/invitar/<friend_code>`.
- Depende de `online-fundacion` y `online-auth-perfil` (perfiles y apodos).

### Seguridad y privacidad

- Una persona solo ve las amistades en las que participa; un bloqueo impide nuevas solicitudes en ambos sentidos y oculta la presencia.
- La búsqueda por apodo devuelve solo apodo y código; nunca correo.
- Límite de solicitudes pendientes por persona para evitar acoso por spam.
- La presencia no incluye ubicación ni datos distintos del estado.

### Fuera de alcance

- Chat privado entre amigos (cambio posterior).
- Retar a un amigo y crear salas (cambio `online-salas-partida`).
- Sugerencias de amigos, importación de contactos y notificaciones push.
- Grupos o ligas.
