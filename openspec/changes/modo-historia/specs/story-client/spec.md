## ADDED Requirements

### Requirement: Entrada y selección de país
El sistema SHALL ofrecer el modo historia desde la portada y el menú de modos, con selector de país (mapa y lista accesible) que muestra el nivel y los países conquistados.

#### Scenario: Elegir país
- **WHEN** el jugador elige un país
- **THEN** ve su nivel y puede zarpar

### Requirement: Escena de juego
El sistema SHALL mostrar el barco avanzando solo, obstáculos con barra de vida y un timeline superior con oleadas y jefe; apuntar con el cursor y disparar con clic, toque o Espacio; con vista 2D de respaldo si no hay WebGL.

#### Scenario: Disparar a un objeto
- **WHEN** el jugador hace clic sobre un obstáculo
- **THEN** su vida baja y suena el cañonazo, salvo que el sonido esté silenciado

### Requirement: Pantalla final
El sistema SHALL mostrar victoria o derrota con puntos, estrellas, «Reintentar» y «Volver al mapa», y mover el foco al título.

#### Scenario: Victoria
- **WHEN** se completa la ruta
- **THEN** aparece la victoria con las estrellas obtenidas

### Requirement: Guardado con sesión y juego sin sesión
El sistema SHALL guardar el resultado en la cuenta cuando hay sesión (también si la web se abrió directamente en el modo historia) y, sin sesión o con el servidor caído, permitir jugar sin guardar con un aviso visible.

#### Scenario: Sin sesión
- **WHEN** el jugador no ha iniciado sesión
- **THEN** puede jugar y ve «el progreso no se guarda»

### Requirement: Accesibilidad y adaptación
El sistema SHALL funcionar en 390 px sin desborde, respetar `prefers-reduced-motion` y el silencio global, y liberar los recursos 3D al salir.

#### Scenario: Móvil
- **WHEN** se juega en una pantalla de 390 px
- **THEN** no hay desplazamiento horizontal
