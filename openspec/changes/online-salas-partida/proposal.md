## Why

Hoy el versus es local (un solo dispositivo). Para retar a un amigo a distancia hace falta una sala compartida por enlace en la que ambos jugadores vean solo lo que les corresponde y en la que un servidor imparcial resuelva cada disparo. Es el camino crítico del MVP online de la semana.

## What Changes

- Crear una sala con enlace `/sala/<código>` y permitir que un segundo jugador entre con su cuenta.
- Despliegue secreto de la flota: cada jugador envía su flota al servidor, que la valida con el motor de `src/engine/`.
- Sorteo del primer turno y disparos resueltos en el servidor, con turno y tiempo decididos por el servidor (45 s por turno).
- Reconexión a una partida en curso, abandono por desconexión prolongada (más de 2 min = derrota), fin de partida y revancha.
- Eventos en tiempo real por el canal `room:<código>` (`player_joined`, `player_ready`, `battle_started`, `shot_resolved`, `turn_changed`, `game_over`).
- Pantallas de lobby, sala y batalla online que reutilizan `TacticalBoard`, `Fleet3D` y `GeneralAvatar`.
- Retar a un amigo desde la lista de amigos: se crea la sala y se envía el enlace.
- Garantía de seguridad: el tablero del rival nunca llega al cliente y el cliente no escribe el estado de la partida.

## Capabilities

### New Capabilities
- `rooms-lifecycle`: crear, unirse, desplegar, marcar listo, iniciar, finalizar y pedir revancha de una sala; retar a un amigo.
- `match-play`: sorteo del turno, resolución de disparos en el servidor, tiempo de turno, fin de partida y eventos en tiempo real.
- `match-reconnection`: reconexión del jugador y abandono por desconexión prolongada.
- `match-security`: aislamiento de tableros (RLS), rechazo de acciones inválidas y límites de escritura del cliente.

### Modified Capabilities
<!-- Ninguna: el juego local y el versus local no cambian de comportamiento. -->

## Impact

- Nuevas funciones serverless en `api/rooms/*` que importan `src/engine/` (`board.ts`, `fleet.ts`, tipos).
- Migraciones en `supabase/migrations/` para `rooms`, `room_boards`, `room_shots`, `match_results` y sus políticas RLS (contrato en `docs/online/CONTRATOS.md`).
- Nuevos componentes de interfaz y una capa cliente de tiempo real; el juego local sin cuenta debe seguir funcionando.
- La suite actual de 255 pruebas debe seguir en verde.
- Seguridad y privacidad: sin tablero del rival en el cliente; Sentry solo con el id interno del usuario.
- Depende de los cambios `online-fundacion` (Supabase, Vercel, Sentry), `online-auth-perfil` (sesión) y `online-amigos-presencia` (retar a un amigo).

## Fuera de alcance

- Partidas de 3 a 4 jugadores y modo espectador.
- Voz y ráfagas en online.
- Puntuación Elo y ligas (el MVP solo cuenta victorias y derrotas).
- Chat de la sala (cambio `online-chat-sala`).
- Matchmaking con desconocidos: solo se entra por enlace o por reto a un amigo.
