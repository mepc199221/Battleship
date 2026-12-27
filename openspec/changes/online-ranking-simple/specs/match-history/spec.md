## ADDED Requirements

### Requirement: Resultado de partida escrito solo por el servidor
El sistema SHALL registrar en `match_results` el resultado de cada partida online terminada, y SHALL NOT permitir que ningún cliente cree, modifique o borre esos registros.

#### Scenario: Una partida termina con victoria
- **WHEN** un jugador hunde la última nave del rival
- **THEN** el servidor guarda un resultado con el ganador, el perdedor, los disparos de cada uno y la hora de fin

#### Scenario: Un cliente intenta escribir un resultado
- **WHEN** un cliente intenta insertar o actualizar un registro de `match_results` directamente
- **THEN** la base de datos lo rechaza

#### Scenario: Partida abandonada
- **WHEN** un jugador abandona o agota el tiempo de reconexión
- **THEN** el servidor registra la derrota del que abandonó y la victoria del otro

#### Scenario: Registro único por partida
- **WHEN** la función de cierre se ejecuta dos veces para la misma sala
- **THEN** existe un solo resultado para esa sala

#### Scenario: Revancha crea otro resultado
- **WHEN** los jugadores juegan una revancha y termina
- **THEN** se guarda un segundo resultado, independiente del primero

### Requirement: Historial personal de partidas
El sistema SHALL mostrar a cada jugador sus propias partidas online, de la más reciente a la más antigua, con rival, resultado, disparos propios y fecha.

#### Scenario: Ver mi historial
- **WHEN** un jugador abre su historial
- **THEN** ve solo las partidas en las que participó, ordenadas de la más reciente a la más antigua

#### Scenario: Sin partidas
- **WHEN** un jugador sin partidas abre su historial
- **THEN** ve el mensaje «Aún no hay partidas online» y no ve datos de otros jugadores

#### Scenario: No se ve el historial ajeno
- **WHEN** un jugador consulta las partidas de otro jugador que no es él
- **THEN** la API no devuelve ninguna partida ajena

#### Scenario: Paginación
- **WHEN** un jugador tiene más de 20 partidas
- **THEN** el historial devuelve 20 por página con una forma de pedir la siguiente

### Requirement: Exportación a la bitácora
El sistema SHALL permitir exportar una partida online del historial al formato de la bitácora de Obsidian, usando solo datos de la propia partida.

#### Scenario: Exportar una partida terminada
- **WHEN** un jugador exporta una partida terminada de su historial
- **THEN** obtiene una nota con rival, resultado, disparos y cronología, sin revelar el tablero del rival antes del final

#### Scenario: El tablero del rival solo tras terminar
- **WHEN** la partida ya terminó
- **THEN** la exportación puede incluir la flota del rival, y nunca antes de terminar

#### Scenario: Partida ajena
- **WHEN** un jugador intenta exportar una partida en la que no participó
- **THEN** el sistema lo rechaza con el código `not_in_match`
