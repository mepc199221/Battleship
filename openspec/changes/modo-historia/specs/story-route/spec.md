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

### Requirement: Recompensas Reparación y Radio
El sistema SHALL generar, de forma determinista desde la semilla y con un generador independiente del de los obstáculos, cajas recogibles que viajan por los carriles: ninguna en el nivel 1, 1 Reparación y 1 Radio en el nivel 2, 2 y 2 en el nivel 3, separadas al menos 12 s, ninguna en los 6 primeros segundos ni llegando al barco en los últimos 25 s. Una caja se recoge si al llegar a la línea del barco el carril del barco es el de la caja; la Reparación da +1 de casco (máximo 5) y el Radio se guarda en una bodega de máximo 2. El uso del Radio (evento `usos`) SHALL lanzar 4 misiles de 2 de daño sobre los obstáculos visibles (salvo el jefe), los más próximos primero, con enfriamiento de 1,5 s, sin contar como disparos ni aciertos. El servidor SHALL calcular puntos y estrellas reejecutando la simulación con los `usos` y rechazar (422) los usos imposibles.

#### Scenario: Calendario de obstáculos intacto
- **WHEN** se genera la ruta de una semilla con el generador de recompensas añadido
- **THEN** las apariciones de obstáculos son idénticas a las de antes

#### Scenario: Sin recompensas en el nivel 1
- **WHEN** se genera la ruta del nivel 1
- **THEN** no contiene cajas

#### Scenario: Separación y límites
- **WHEN** se genera cualquier ruta del nivel 2 o 3
- **THEN** las cajas distan ≥ 12 s, aparecen después de 6 s y llegan al barco antes de los últimos 25 s

#### Scenario: Recogida correcta
- **WHEN** una caja llega al barco y este está en su carril
- **THEN** se recoge: la Reparación suma 1 de casco (tope 5) y el Radio entra en la bodega (tope 2)

#### Scenario: Recogida fallida
- **WHEN** una caja llega al barco y este está en otro carril
- **THEN** la caja se pierde y no cambia casco ni bodega

#### Scenario: Reparto de la ráfaga
- **WHEN** se usa el Radio con 3 obstáculos visibles
- **THEN** los 4 misiles dan 4, 2 y 2 de daño del más próximo al más lejano y el jefe no es objetivo

#### Scenario: Uso sin Radio o en enfriamiento
- **WHEN** se usa el Radio sin tenerlo, o antes de 1,5 s desde el uso anterior
- **THEN** no ocurre nada; si el cliente lo envía al servidor, `fin` responde 422

#### Scenario: Puntos sin inflar la precisión
- **WHEN** el Radio derriba un obstáculo
- **THEN** suma sus puntos pero no cuenta como disparo ni acierto

#### Scenario: Cliente antiguo
- **WHEN** `fin` llega sin `usos`
- **THEN** se procesa como antes

