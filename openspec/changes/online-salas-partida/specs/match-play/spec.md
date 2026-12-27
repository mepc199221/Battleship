## ADDED Requirements

### Requirement: Resolución de disparos en el servidor
El sistema SHALL resolver cada disparo en el servidor con las reglas del juego. La respuesta SHALL contener solo el resultado (`water`, `hit` o `sunk`), el buque alcanzado cuando corresponda y si la partida terminó. El sistema SHALL guardar el disparo con su número de orden y emitir `shot_resolved`.

#### Scenario: Disparo al agua
- **WHEN** el jugador con turno dispara a una casilla sin buque
- **THEN** el servidor responde `water`, guarda el disparo y emite `shot_resolved` a ambos jugadores

#### Scenario: Impacto
- **WHEN** el jugador con turno dispara a una casilla con un buque que aún tiene otras casillas sanas
- **THEN** el servidor responde `hit` con el buque alcanzado y emite `shot_resolved`

#### Scenario: Buque hundido
- **WHEN** el disparo alcanza la última casilla sana de un buque
- **THEN** el servidor responde `sunk` con el buque y las casillas hundidas visibles para ambos

#### Scenario: Último buque hundido
- **WHEN** el disparo hunde el último buque del rival
- **THEN** la respuesta indica fin de partida y se emite `game_over`

### Requirement: Turnos decididos por el servidor
El servidor SHALL decidir de quién es el turno. Tras un disparo válido el turno SHALL pasar al otro jugador y se SHALL emitir `turn_changed` con el nuevo jugador y la hora límite del turno.

#### Scenario: Cambio de turno
- **WHEN** se resuelve un disparo válido
- **THEN** el turno pasa al otro jugador y ambos reciben `turn_changed` con la hora límite

#### Scenario: Disparo fuera de turno
- **WHEN** el jugador sin turno intenta disparar
- **THEN** el servidor responde `not_your_turn`, no guarda ningún disparo y el turno no cambia

#### Scenario: Casilla ya disparada
- **WHEN** el jugador con turno dispara a una casilla que ya había disparado antes
- **THEN** el servidor responde `cell_already_shot`, no gasta el turno y no guarda un disparo nuevo

#### Scenario: Casilla inválida
- **WHEN** el jugador envía una casilla fuera de A1–J10 o con formato inválido
- **THEN** el servidor responde con un error de casilla inválida y no modifica la partida

#### Scenario: Disparo antes de iniciar
- **WHEN** un jugador dispara cuando la sala no está en `battle`
- **THEN** el servidor rechaza la petición sin modificar nada

### Requirement: Tiempo límite de turno
Cada turno SHALL tener un límite de 45 segundos contado por el servidor. Si el límite vence sin disparo, el jugador SHALL perder el turno y este SHALL pasar al rival con un nuevo límite.

#### Scenario: Turno agotado
- **WHEN** pasan 45 segundos desde el inicio del turno sin que el jugador dispare
- **THEN** el turno pasa al rival, se emite `turn_changed` indicando pérdida de turno y se reinicia el límite

#### Scenario: Disparo con el turno vencido
- **WHEN** un jugador envía un disparo después de vencido su límite
- **THEN** el servidor aplica primero la pérdida de turno y rechaza el disparo con `not_your_turn`

#### Scenario: Disparo dentro del tiempo
- **WHEN** un jugador dispara antes de que venza su límite
- **THEN** el disparo se resuelve normalmente aunque el último evento llegue cerca del límite

### Requirement: Estado visible para cada jugador
Cada jugador SHALL ver su propio tablero completo con los disparos recibidos y, del rival, solo los resultados de sus disparos y los buques hundidos.

#### Scenario: Vista del tablero rival
- **WHEN** un jugador consulta el estado de la partida
- **THEN** el rival se muestra solo con agua, impactos y buques hundidos, sin las posiciones de buques sanos

### Requirement: Pantallas de lobby, sala y batalla
La interfaz SHALL ofrecer un lobby para crear o unirse, una sala de despliegue que reutiliza el tablero de colocación y una batalla que reutiliza los tableros, la flota 3D y el avatar del rival.

#### Scenario: Flujo completo en pantalla
- **WHEN** dos jugadores completan el flujo crear, unirse, desplegar y listo
- **THEN** ambos ven la batalla con su tablero, el radar del rival, el indicador de turno y el tiempo restante

#### Scenario: Estados de carga y error
- **WHEN** falla una petición o la conexión en tiempo real se cae
- **THEN** la interfaz muestra un mensaje claro en español y la opción de reintentar sin perder la partida
