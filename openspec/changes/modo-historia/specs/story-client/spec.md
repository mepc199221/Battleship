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

### Requirement: Controles de la ruta
El sistema SHALL permitir mover el barco con botones grandes, deslizando sobre la escena (arrastre horizontal de más de 40 px, con dedo o ratón) y con el teclado (flechas, A/D), y disparar con toque o clic corto, Espacio o Enter; un deslizamiento NO dispara. El disparo SHALL nacer en el cañón del barco en su posición actual y viajar hasta el punto de impacto. Opcionalmente, y apagado por defecto, SHALL ofrecer control por voz en español con un botón con estado, que solo pide el micrófono al activarlo y lo apaga al terminar la ruta y al salir. Las acciones SHALL ser eventos normales de la simulación (`carriles` y disparos con la recarga de 0,35 s).

#### Scenario: Deslizar
- **WHEN** el jugador desliza más de 40 px a la derecha sobre la escena
- **THEN** el barco pasa un carril a la derecha y no se registra ningún disparo

#### Scenario: Toque corto
- **WHEN** el jugador toca la escena sin desplazarse
- **THEN** dispara al punto tocado

#### Scenario: Origen del disparo
- **WHEN** el jugador dispara estando el barco en cualquier carril o entre dos carriles
- **THEN** el rayo parte del cañón del barco y llega al punto de impacto

#### Scenario: Voz
- **WHEN** el jugador activa «Voz» y dice «dispara al misil»
- **THEN** se dispara al misil más cercano, o se responde «Sin objetivo» si no hay ninguno

#### Scenario: Sin soporte de voz
- **WHEN** el navegador no soporta reconocimiento de voz
- **THEN** se avisa y el resto de controles siguen funcionando

### Requirement: Campaña
El sistema SHALL mostrar en el selector y el mapa un candado en los países bloqueados y no permitir zarpar con ellos, distinguir los abiertos de los conquistados, mostrar los puntos y estrellas totales y «Conquistados N de M», y anunciar «¡Nuevo país desbloqueado!» con sus nombres al conquistar. Sin sesión SHALL calcular el desbloqueo en el cliente; ante un 403 `country_locked` SHALL volver al mapa con un mensaje claro.

#### Scenario: País bloqueado
- **WHEN** el jugador elige un país bloqueado
- **THEN** ve el candado, «Bloqueado» y no puede zarpar

#### Scenario: Conquista
- **WHEN** el jugador conquista un país nuevo
- **THEN** el diálogo final dice «¡Nuevo país desbloqueado!» y nombra los países abiertos
