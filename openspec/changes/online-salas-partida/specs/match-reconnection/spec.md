## ADDED Requirements

### Requirement: Reconexión a una partida en curso
El sistema SHALL permitir que un jugador que perdió la conexión vuelva a la misma partida abriendo de nuevo el enlace con su cuenta, y SHALL entregarle el estado actual: su tablero con los disparos recibidos, los resultados de sus disparos, de quién es el turno y el tiempo restante.

#### Scenario: Recargar la página durante la batalla
- **WHEN** un jugador recarga la página en mitad de la batalla
- **THEN** vuelve a la sala con el estado exacto de la partida y el temporizador sincronizado con el servidor

#### Scenario: Reconexión durante el despliegue
- **WHEN** un jugador cierra la pestaña mientras la sala está en `placing` y vuelve a abrir el enlace
- **THEN** recupera su flota guardada si ya estaba lista o el despliegue vacío si no

#### Scenario: Usuario ajeno con el enlace
- **WHEN** un usuario que no es anfitrión ni invitado abre el enlace de una sala en curso
- **THEN** el sistema responde `room_full` y no le entrega ningún dato de la partida

### Requirement: Abandono por desconexión prolongada
El sistema SHALL considerar que un jugador abandonó si permanece desconectado más de 2 minutos durante la batalla. En ese caso la sala SHALL pasar a `abandoned`, el rival SHALL ser el ganador y se SHALL emitir `game_over` indicando el abandono.

#### Scenario: Desconexión de 2 minutos
- **WHEN** un jugador lleva más de 2 minutos desconectado en una sala en `battle`
- **THEN** la sala pasa a `abandoned`, se registra la victoria del rival y este recibe `game_over` con motivo de abandono

#### Scenario: Vuelve antes de 2 minutos
- **WHEN** el jugador se reconecta antes de cumplirse los 2 minutos
- **THEN** la partida continúa sin penalización y el rival ve que volvió

#### Scenario: Aviso al rival
- **WHEN** un jugador se desconecta durante la batalla
- **THEN** el rival ve «Rival desconectado» con la cuenta atrás hasta el abandono

### Requirement: Abandono voluntario
Un jugador SHALL poder abandonar la partida de forma voluntaria; en ese caso pierde y el rival gana de inmediato.

#### Scenario: Abandonar
- **WHEN** un jugador confirma que abandona durante la batalla
- **THEN** la sala pasa a `abandoned`, el rival gana y ambos reciben `game_over`

### Requirement: Salas inactivas
El sistema SHALL cerrar las salas en `waiting` o `placing` sin actividad durante 30 minutos para que no queden abiertas indefinidamente.

#### Scenario: Sala olvidada
- **WHEN** una sala en `waiting` supera 30 minutos sin actividad
- **THEN** pasa a `abandoned` y su enlace deja de admitir jugadores
