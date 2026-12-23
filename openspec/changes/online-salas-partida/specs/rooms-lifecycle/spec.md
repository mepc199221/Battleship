## ADDED Requirements

### Requirement: Crear una sala con enlace
El sistema SHALL permitir que un usuario autenticado cree una sala y reciba un código único y un enlace `/sala/<código>`. El creador SHALL ser el anfitrión y la sala SHALL quedar en estado `waiting`.

#### Scenario: Crear sala
- **WHEN** un usuario autenticado solicita crear una sala
- **THEN** el sistema devuelve un código único y la sala queda en estado `waiting` con el usuario como anfitrión

#### Scenario: Crear sala sin sesión
- **WHEN** una persona sin sesión solicita crear una sala
- **THEN** el sistema rechaza la petición con un error de autenticación y no crea ninguna sala

### Requirement: Unirse a una sala por enlace
El sistema SHALL permitir que un segundo usuario autenticado se una a una sala en estado `waiting` usando su código. Al unirse, la sala SHALL pasar a `placing` y se SHALL emitir el evento `player_joined`.

#### Scenario: Invitado entra
- **WHEN** un usuario autenticado distinto del anfitrión abre `/sala/<código>` de una sala en `waiting`
- **THEN** queda registrado como invitado, la sala pasa a `placing` y ambos reciben `player_joined`

#### Scenario: Sala llena
- **WHEN** un tercer usuario intenta unirse a una sala que ya tiene anfitrión e invitado
- **THEN** el sistema responde con el error `room_full` y la sala no cambia

#### Scenario: Código inexistente
- **WHEN** un usuario abre un enlace con un código que no existe
- **THEN** el sistema responde con un error de sala no encontrada y la interfaz ofrece volver al inicio

#### Scenario: El anfitrión intenta unirse a su propia sala
- **WHEN** el anfitrión intenta unirse como invitado a su sala
- **THEN** el sistema rechaza la petición y la sala no cambia

### Requirement: Despliegue secreto de la flota
El sistema SHALL recibir la flota de cada jugador, validarla con las reglas del juego (5 buques de 5, 4, 3, 3 y 2 casillas, dentro del tablero de 10×10, sin solaparse, en línea recta) y guardarla de forma que solo su dueño y el servidor puedan leerla. Al validar la flota del jugador, el sistema SHALL marcarlo como listo y emitir `player_ready` sin incluir las posiciones.

#### Scenario: Flota válida
- **WHEN** un jugador envía una flota completa y válida estando la sala en `placing`
- **THEN** el sistema guarda la flota, marca al jugador como listo y emite `player_ready` sin datos de posición

#### Scenario: Flota inválida
- **WHEN** un jugador envía una flota con buques solapados, fuera del tablero, incompleta o con tamaños incorrectos
- **THEN** el sistema responde con el error `invalid_fleet`, no marca al jugador como listo y no guarda la flota

#### Scenario: Flota fuera de fase
- **WHEN** un jugador envía una flota cuando la sala está en `waiting` o en `battle`
- **THEN** el sistema rechaza la petición y no modifica la flota guardada

### Requirement: Inicio de la batalla
Cuando ambos jugadores estén listos, el sistema SHALL pasar la sala a `battle`, sortear quién dispara primero y emitir `battle_started` con el jugador que tiene el turno.

#### Scenario: Ambos listos
- **WHEN** el segundo jugador queda listo con una flota válida
- **THEN** la sala pasa a `battle`, el servidor sortea el primer turno y ambos reciben `battle_started` con el id del jugador que dispara

### Requirement: Fin de partida y revancha
El sistema SHALL finalizar la sala cuando todos los buques de un jugador estén hundidos, registrar al ganador y emitir `game_over`. A petición de ambos jugadores, el sistema SHALL crear una sala nueva con los mismos participantes (revancha).

#### Scenario: Victoria
- **WHEN** un disparo hunde el último buque restante del rival
- **THEN** la sala pasa a `finished`, se registra al ganador y ambos reciben `game_over` con el ganador

#### Scenario: Revancha aceptada por ambos
- **WHEN** ambos jugadores piden revancha en una sala `finished`
- **THEN** se crea una sala nueva en `placing` con los mismos dos jugadores y ambos reciben el código nuevo

#### Scenario: Revancha pedida por uno solo
- **WHEN** solo uno de los jugadores pide revancha
- **THEN** la sala nueva no se crea hasta que el otro acepte y el primero ve el estado «esperando rival»

### Requirement: Retar a un amigo
El sistema SHALL permitir que un usuario cree una sala desde la lista de amigos eligiendo a un amigo aceptado, y SHALL hacer llegar el enlace al amigo. Solo se SHALL poder retar a amigos con amistad aceptada.

#### Scenario: Reto a un amigo
- **WHEN** un usuario pulsa «Retar» junto a un amigo aceptado
- **THEN** se crea una sala, el amigo recibe el enlace y, si está en línea, una invitación visible

#### Scenario: Reto a quien no es amigo
- **WHEN** un usuario intenta retar a alguien sin amistad aceptada o que lo ha bloqueado
- **THEN** el sistema rechaza el reto y no crea la sala
