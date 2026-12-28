## ADDED Requirements

### Requirement: Regla de sala
El sistema SHALL guardar en cada sala `rules` ∈ `clasica | artefactos` (por defecto `clasica`), fijada al crearla o retar, visible para el invitado antes de unirse e inmutable después.

#### Scenario: Sala clásica con artículo
- **WHEN** alguien envía `item` en `ready` de una sala `clasica`
- **THEN** responde 409 `items_not_allowed`

#### Scenario: Ranking
- **WHEN** termina una sala `artefactos`
- **THEN** no cuenta para `friends_ranking` ni `ranking_datos`

#### Scenario: Salas existentes
- **WHEN** se aplica la migración
- **THEN** las salas y partidas anteriores quedan como `clasica`

### Requirement: Un artículo declarado y visible
En una sala `artefactos` cada jugador SHALL poder declarar como máximo un artículo de partida poseído en `ready`; ambos jugadores lo ven (`loadout_declared`) antes del primer disparo; se descuenta en el mismo guardado atómico del `ready` y se devuelve si la sala termina sin empezar.

#### Scenario: Declaración válida
- **WHEN** declara `desvio` y lo posee
- **THEN** su inventario baja 1 y el rival recibe `loadout_declared`

#### Scenario: Sin existencias
- **WHEN** declara un artículo que no posee
- **THEN** responde 403 `not_owned` y `ready` no se registra

#### Scenario: Sala abandonada antes de empezar
- **WHEN** la sala expira en `placing`
- **THEN** el artículo vuelve al inventario una sola vez

#### Scenario: Reintento de `ready`
- **WHEN** se repite `ready` por una carrera
- **THEN** no se descuenta dos veces

#### Scenario: Revancha
- **WHEN** se crea la revancha
- **THEN** el artículo no se arrastra y debe declararse de nuevo

### Requirement: Desvío de misil
El sistema SHALL resolver en el servidor, dentro de `shoot` y del mismo `rooms_save`, que un disparo a una casilla ocupada por un buque no impactado del defensor con cargas se sustituya por una casilla elegida uniformemente al azar entre las que no tienen buque del defensor, no han sido disparadas por el tirador y son distintas de la apuntada; resultado `water`, `deflected: true`, una carga menos; la casilla apuntada NO se marca como disparada.

#### Scenario: Desvío sobre buque
- **WHEN** el rival dispara a una casilla ocupada y el defensor tiene 2 cargas
- **THEN** el evento `shot_resolved` trae otra casilla en agua, `deflected: true`, y le queda 1 carga

#### Scenario: Disparo a agua
- **WHEN** el rival dispara a una casilla vacía
- **THEN** se resuelve normal y no se gasta carga

#### Scenario: Casilla ya disparada
- **WHEN** repite una casilla ya disparada
- **THEN** responde `cell_already_shot` y no se gasta carga

#### Scenario: Sin cargas
- **WHEN** no quedan cargas
- **THEN** el disparo impacta normalmente

#### Scenario: Casilla original sigue disponible
- **WHEN** el tirador vuelve a disparar a la casilla desviada
- **THEN** se trata como un disparo nuevo (impacta si no hay cargas)

#### Scenario: Sin fuga de flota
- **WHEN** se revisan respuestas, eventos y filas legibles
- **THEN** no contienen casillas de buque del defensor; el único dato extra es `deflected: true`

#### Scenario: Atomicidad
- **WHEN** `rooms_save` pierde la carrera por `rev`
- **THEN no queda fila de disparo ni carga descontada; el reintento decide de nuevo

#### Scenario: Ráfaga contra computadora
- **WHEN** el jugador con Desvío recibe una ráfaga de 3 disparos de la IA
- **THEN** cada disparo se evalúa por separado y las casillas ya resueltas en la ráfaga se excluyen de las candidatas

### Requirement: Práctica contra computadora
El sistema SHALL permitir en el modo contra computadora usar artículos poseídos sin consumirlos, sin recompensas y sin llamadas de escritura al servidor, y SHALL marcar esas partidas como práctica para que la memoria de la IA no aprenda de ellas.

#### Scenario: Uso en práctica
- **WHEN** el jugador equipa Desvío contra la computadora
- **THEN** funciona igual que en sala y su inventario no cambia

#### Scenario: Sin sesión
- **WHEN** no hay sesión
- **THEN** no hay artículos disponibles y el modo funciona como hoy

### Requirement: Versus local excluido
El versus local de 2–4 jugadores SHALL NOT admitir artículos en la v1.

#### Scenario: Selector de equipo
- **WHEN** se prepara un versus local
- **THEN** no aparece «Mi equipo»
