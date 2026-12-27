## ADDED Requirements

### Requirement: Aislamiento de los tableros
Ningún cliente SHALL poder leer el tablero del rival. Cada jugador SHALL poder leer únicamente su propia fila de `room_boards`; el servidor es el único que puede leer ambas.

#### Scenario: Lectura del propio tablero
- **WHEN** un jugador consulta su fila de tableros de la sala
- **THEN** recibe su propia flota

#### Scenario: Intento de leer el tablero del rival
- **WHEN** un jugador consulta directamente la base de datos pidiendo el tablero del rival con su sesión
- **THEN** la consulta no devuelve filas del rival

#### Scenario: Usuario ajeno a la sala
- **WHEN** un usuario autenticado que no participa en la sala consulta sus tableros, disparos o mensajes
- **THEN** no obtiene ninguna fila

#### Scenario: Sin sesión
- **WHEN** una consulta se hace sin sesión
- **THEN** no devuelve ninguna fila de salas, tableros ni disparos

### Requirement: El cliente no escribe el estado de la partida
Los clientes SHALL NOT poder insertar, modificar ni borrar filas de `rooms`, `room_boards`, `room_shots` ni `match_results`. Solo el servidor las escribe.

#### Scenario: Intento de escribir un disparo
- **WHEN** un cliente intenta insertar directamente una fila en `room_shots`
- **THEN** la base de datos rechaza la operación

#### Scenario: Intento de cambiar el turno o el ganador
- **WHEN** un cliente intenta actualizar `turn_player_id` o `winner_id` de una sala
- **THEN** la base de datos rechaza la operación y la sala no cambia

#### Scenario: Intento de alterar su flota tras estar listo
- **WHEN** un jugador ya listo intenta modificar su fila de `room_boards`
- **THEN** la operación se rechaza y la flota guardada no cambia

### Requirement: Validación de acciones en el servidor
El servidor SHALL validar toda acción contra el estado guardado y rechazar las inválidas con códigos de error estables, sin modificar la partida.

#### Scenario: Disparo fuera de turno
- **WHEN** el jugador sin turno envía un disparo
- **THEN** se responde `not_your_turn` y no se guarda nada

#### Scenario: Casilla repetida
- **WHEN** se envía un disparo a una casilla ya disparada por ese jugador
- **THEN** se responde `cell_already_shot` y no se guarda nada

#### Scenario: Flota inválida
- **WHEN** se envía una flota que no cumple las reglas
- **THEN** se responde `invalid_fleet` y no se guarda nada

#### Scenario: Sala llena
- **WHEN** un tercer usuario intenta unirse
- **THEN** se responde `room_full`

#### Scenario: Token inválido o caducado
- **WHEN** una petición a la API llega con un token inválido o caducado
- **THEN** se responde con un error de autenticación y no se ejecuta ninguna acción

### Requirement: Eventos sin información secreta
Los eventos en tiempo real SHALL contener solo información pública de la partida (resultados, turnos, estados). Ningún evento SHALL incluir posiciones de buques sanos del rival.

#### Scenario: Contenido de eventos
- **WHEN** se emiten `player_ready`, `shot_resolved`, `turn_changed` y `game_over`
- **THEN** ninguno incluye las casillas de buques que no hayan sido hundidos

#### Scenario: Fin de partida
- **WHEN** termina la partida
- **THEN** la flota completa del rival puede revelarse a ambos jugadores solo después de `game_over`

### Requirement: Observabilidad sin datos personales
Los errores y trazas enviados a Sentry SHALL identificar al usuario solo con su id interno y SHALL NOT incluir correo, nombre ni posiciones de buques.

#### Scenario: Error en un disparo
- **WHEN** una función de salas falla y se reporta a Sentry
- **THEN** el reporte incluye el código de sala y el id interno, y no contiene correo, nombre ni la flota
