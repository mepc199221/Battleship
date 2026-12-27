## ADDED Requirements

### Requirement: Ruta determinista por semilla
El sistema SHALL generar la misma ruta (oleadas, tipos, posiciones y jefe) para la misma semilla y nivel, y rutas distintas para semillas o niveles distintos, sin usar `Math.random` ni la hora.

#### Scenario: Misma semilla
- **WHEN** se genera la ruta dos veces con la misma semilla y nivel
- **THEN** ambas rutas son idénticas

#### Scenario: Nivel distinto
- **WHEN** se genera la ruta del nivel 3 y la del nivel 1
- **THEN** la del nivel 3 dura más y sus obstáculos tienen más vida

### Requirement: Obstáculos con vida
El sistema SHALL ofrecer rocas, barcos pequeños, misiles y un jefe final, cada uno con vida que baja de uno en uno por impacto, multiplicada por el nivel del país (×1, ×1,5, ×2, redondeado hacia arriba), y derribado al llegar a cero.

#### Scenario: Derribar una roca
- **WHEN** el jugador impacta una roca de 4 de vida cuatro veces
- **THEN** la roca se destruye y suma sus puntos

#### Scenario: Misil
- **WHEN** un misil recibe un impacto
- **THEN** se destruye; si llega al barco quita 1 de casco

### Requirement: Casco, victoria y derrota
El sistema SHALL dar 5 puntos de casco; cada obstáculo o misil que llega al barco quita 1; con casco 0 hay derrota; derribar al jefe completa la ruta, y si sigue vivo 25 s después del final también hay derrota.

#### Scenario: Derrota por casco
- **WHEN** llegan cinco amenazas al barco
- **THEN** la partida termina en derrota

### Requirement: Puntuación y estrellas
El sistema SHALL puntuar por objetos derribados y, solo al completar la ruta, sumar 100 por punto de casco restante y hasta 200 por precisión; 1 estrella por completar, 2 con casco ≥ 3, 3 con casco 5 y precisión ≥ 70 %.

#### Scenario: Ruta perfecta
- **WHEN** se completa la ruta con casco 5 y precisión de 80 %
- **THEN** obtiene 3 estrellas

### Requirement: Cadencia de disparo
El sistema SHALL limitar el disparo a una recarga de 0,35 s; los disparos que la incumplen no cuentan.

#### Scenario: Ráfaga imposible
- **WHEN** se envían cinco disparos en un segundo
- **THEN** solo cuentan los que respetan la recarga
