## ADDED Requirements

### Requirement: El tablero del rival nunca es legible por el cliente
El sistema SHALL impedir que cualquier cliente autenticado lea las filas de `room_boards` de otro jugador, antes y durante la partida.

#### Scenario: Leer el tablero del rival durante la batalla
- **WHEN** un jugador consulta `room_boards` con su propia sesión durante la batalla
- **THEN** solo obtiene su fila y ninguna del rival

#### Scenario: Consulta directa con la clave pública
- **WHEN** alguien consulta `room_boards` usando la clave pública de Supabase y el JWT de un jugador ajeno a la sala
- **THEN** no obtiene ninguna fila

#### Scenario: Respuestas de la API no filtran la flota
- **WHEN** un jugador dispara y recibe la respuesta de `POST /api/rooms/shoot`
- **THEN** la respuesta solo contiene el resultado del disparo y el id del barco hundido, nunca las casillas de los barcos del rival

### Requirement: Escritura reservada al servidor
El sistema SHALL rechazar cualquier escritura directa de un cliente sobre `rooms`, `room_boards`, `room_shots`, `room_messages`, `match_results` y `chat_reports`.

#### Scenario: Insertar un disparo falso
- **WHEN** un cliente intenta insertar una fila en `room_shots`
- **THEN** la base de datos la rechaza

#### Scenario: Modificar el ganador de una sala
- **WHEN** un cliente intenta actualizar `winner_id` en `rooms`
- **THEN** la base de datos lo rechaza

#### Scenario: Falsificar un resultado
- **WHEN** un cliente intenta insertar o actualizar `match_results`
- **THEN** la base de datos lo rechaza

#### Scenario: Cada tabla protegida tiene RLS activo
- **WHEN** se ejecuta la revisión de esquema sobre las migraciones
- **THEN** todas las tablas del esquema `public` tienen RLS activo y falla si alguna no lo tiene

### Requirement: Validación del juego en el servidor
El sistema SHALL rechazar en el servidor disparos fuera de turno, repetidos o fuera del tablero, y flotas inválidas.

#### Scenario: Disparo fuera de turno
- **WHEN** un jugador dispara cuando no es su turno
- **THEN** recibe el error `not_your_turn` y el turno no cambia

#### Scenario: Casilla ya disparada
- **WHEN** un jugador dispara a una casilla que ya disparó
- **THEN** recibe el error `cell_already_shot` y no pierde el turno

#### Scenario: Casilla inexistente
- **WHEN** un jugador envía la casilla `K11`
- **THEN** recibe un error de validación y no se guarda nada

#### Scenario: Flota inválida
- **WHEN** un jugador envía una flota con barcos solapados, fuera del tablero o con tamaños incorrectos
- **THEN** recibe el error `invalid_fleet` y no queda listo

### Requirement: Autenticación en todos los endpoints
El sistema SHALL exigir un JWT válido de Supabase en todos los endpoints de `api/` y rechazar peticiones sin sesión o con sesión caducada.

#### Scenario: Sin token
- **WHEN** se llama a cualquier endpoint de `api/` sin cabecera de autorización
- **THEN** responde con el código `unauthenticated` y estado 401

#### Scenario: Token manipulado
- **WHEN** se envía un JWT con la firma alterada
- **THEN** responde 401 y no ejecuta la acción

#### Scenario: Actuar como otro usuario
- **WHEN** un cliente envía en el cuerpo un `player_id` distinto al del token
- **THEN** el servidor ignora el campo y usa siempre el usuario del token

### Requirement: Abuso del chat
El sistema SHALL resistir el abuso del chat: mensajes demasiado frecuentes o largos, contenido con HTML y envío desde fuera de la sala.

#### Scenario: Ráfaga de mensajes
- **WHEN** un cliente automatizado envía 30 mensajes en 10 segundos
- **THEN** el servidor rechaza los que superan el límite y la sala sigue funcionando

#### Scenario: Contenido con HTML
- **WHEN** se envía un mensaje con etiquetas HTML o scripts
- **THEN** se muestra como texto y no se ejecuta ningún código

### Requirement: Sin secretos en el repositorio
El sistema SHALL fallar la verificación si el repositorio contiene claves de servicio, tokens o secretos de OAuth, y SHALL permitir solo claves públicas documentadas.

#### Scenario: Clave de servicio de Supabase en el código
- **WHEN** un archivo versionado contiene la clave `service_role` o un token con ese rol
- **THEN** el script de revisión falla e indica el archivo y la línea

#### Scenario: Archivos de entorno
- **WHEN** existe un archivo `.env` versionado con valores reales
- **THEN** la revisión falla, y solo se acepta `.env.example` sin secretos

#### Scenario: Clave pública permitida
- **WHEN** el código contiene la URL de Supabase y la clave `anon`
- **THEN** la revisión no falla, porque son públicas por diseño

### Requirement: Sentry sin datos personales
El sistema SHALL enviar a Sentry únicamente el id interno del usuario como contexto, sin correo, nombre, texto del chat ni tableros.

#### Scenario: Evento con usuario
- **WHEN** se captura un error con un usuario autenticado
- **THEN** el evento contiene solo el id interno del usuario

#### Scenario: Evento con datos sensibles en la petición
- **WHEN** el error ocurre en una petición que incluye correo, mensaje de chat o flota
- **THEN** esos campos se eliminan antes de enviar el evento

#### Scenario: Pruebas automáticas
- **WHEN** se ejecutan las pruebas de Playwright
- **THEN** Sentry está desactivado y no se envía ningún evento

### Requirement: CORS y cookies por entorno
El sistema SHALL permitir solo los orígenes configurados para cada entorno y SHALL emitir cookies de sesión con `Secure`, `HttpOnly` y `SameSite`.

#### Scenario: Origen no permitido
- **WHEN** una página de un origen no listado llama a la API
- **THEN** el navegador no recibe cabeceras CORS permisivas y la llamada falla

#### Scenario: Entornos separados
- **WHEN** se despliega QA
- **THEN** los orígenes permitidos de QA no incluyen el dominio de producción y viceversa

#### Scenario: Atributos de la cookie
- **WHEN** el servidor establece una cookie de sesión
- **THEN** incluye `Secure`, `HttpOnly` y `SameSite`
