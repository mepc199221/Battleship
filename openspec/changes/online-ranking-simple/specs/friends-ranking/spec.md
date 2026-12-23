## ADDED Requirements

### Requirement: Ranking entre amigos aceptados
El sistema SHALL mostrar a cada jugador una clasificación que incluye solo a él y a sus amigos con amistad aceptada, con victorias, derrotas y precisión.

#### Scenario: Ranking con amigos
- **WHEN** un jugador con dos amigos aceptados abre el ranking
- **THEN** ve tres filas (él y sus dos amigos) con victorias, derrotas y precisión

#### Scenario: Solicitud pendiente no cuenta
- **WHEN** un jugador tiene una solicitud de amistad pendiente
- **THEN** esa persona no aparece en su ranking

#### Scenario: Amigo bloqueado
- **WHEN** un jugador bloquea a un amigo
- **THEN** el bloqueado desaparece del ranking del bloqueador

#### Scenario: Sin amigos
- **WHEN** un jugador sin amigos abre el ranking
- **THEN** ve solo su propia fila y una invitación a agregar amigos

### Requirement: Criterio de orden
El sistema SHALL ordenar el ranking por victorias descendentes; en empate, por precisión descendente; y si persiste el empate, por apodo en orden alfabético.

#### Scenario: Empate en victorias
- **WHEN** dos jugadores tienen las mismas victorias y distinta precisión
- **THEN** va primero el de mayor precisión

#### Scenario: Empate total
- **WHEN** dos jugadores tienen las mismas victorias y la misma precisión
- **THEN** se ordenan por apodo alfabéticamente

### Requirement: Cálculo de la precisión
El sistema SHALL calcular la precisión como los impactos propios entre los disparos propios en partidas online terminadas, mostrándola en porcentaje con un decimal, y 0,0 % cuando no hay disparos.

#### Scenario: Precisión con disparos
- **WHEN** un jugador acumula 13 impactos en 40 disparos
- **THEN** su precisión es 32,5 %

#### Scenario: Sin disparos
- **WHEN** un jugador no tiene partidas online
- **THEN** su precisión es 0,0 % y no hay error por división entre cero

### Requirement: Privacidad del ranking
El sistema SHALL mostrar en el ranking únicamente apodo, general y cifras; SHALL NOT exponer correos ni identificadores de proveedores de identidad.

#### Scenario: Contenido de la respuesta
- **WHEN** el cliente pide el ranking
- **THEN** la respuesta contiene apodo, general, victorias, derrotas y precisión de cada fila, y ningún correo

#### Scenario: Usuario no autenticado
- **WHEN** alguien sin sesión pide el ranking
- **THEN** el sistema responde con el código `unauthenticated`

### Requirement: Presentación en la interfaz
El sistema SHALL mostrar el ranking y el historial en pantallas con estados de carga, vacío y error, utilizables en móvil.

#### Scenario: Error de carga
- **WHEN** la petición del ranking falla
- **THEN** la pantalla muestra un mensaje de error y un botón para reintentar

#### Scenario: Pantalla estrecha
- **WHEN** se abre el ranking en un viewport de 390 px
- **THEN** no hay desborde horizontal
