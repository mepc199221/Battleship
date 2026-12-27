## ADDED Requirements

### Requirement: Solo los participantes de la sala usan el chat
El sistema SHALL permitir leer y enviar mensajes de una sala únicamente a su anfitrión y a su invitado.

#### Scenario: Un participante envía un mensaje
- **WHEN** el anfitrión envía el mensaje "¡Buen disparo!" en su sala
- **THEN** el mensaje se guarda con su autor y la hora, y el invitado lo recibe en tiempo real por el evento `chat`

#### Scenario: Un tercero intenta leer la sala
- **WHEN** un usuario que no es anfitrión ni invitado consulta los mensajes de la sala
- **THEN** no obtiene ningún mensaje

#### Scenario: Un tercero intenta enviar
- **WHEN** un usuario que no participa en la sala intenta enviar un mensaje
- **THEN** el sistema lo rechaza con el código de error `not_in_room` y no guarda nada

#### Scenario: El cliente intenta escribir directamente en la tabla
- **WHEN** un cliente intenta insertar en `room_messages` sin pasar por la API del servidor
- **THEN** la base de datos lo rechaza

### Requirement: Longitud máxima del mensaje
El sistema SHALL aceptar mensajes de 1 a 280 caracteres después de recortar espacios y rechazar el resto.

#### Scenario: Mensaje de exactamente 280 caracteres
- **WHEN** un jugador envía un mensaje de 280 caracteres
- **THEN** el mensaje se acepta

#### Scenario: Mensaje demasiado largo
- **WHEN** un jugador envía un mensaje de 281 caracteres
- **THEN** el sistema lo rechaza con el código `message_too_long` y no lo guarda

#### Scenario: Mensaje vacío
- **WHEN** un jugador envía un mensaje que solo contiene espacios
- **THEN** el sistema lo rechaza con el código `message_empty`

### Requirement: Límite de frecuencia por jugador
El sistema SHALL limitar a cada jugador a 1 mensaje por segundo y 20 mensajes por minuto, aplicando el límite en el servidor.

#### Scenario: Dos mensajes en menos de un segundo
- **WHEN** un jugador envía dos mensajes con menos de un segundo de diferencia
- **THEN** el segundo se rechaza con el código `rate_limited` y se indica cuántos segundos esperar

#### Scenario: Más de 20 mensajes en un minuto
- **WHEN** un jugador ya envió 20 mensajes en los últimos 60 segundos e intenta enviar otro
- **THEN** el sistema lo rechaza con el código `rate_limited`

#### Scenario: El límite se recupera
- **WHEN** pasa el tiempo de espera indicado tras un rechazo por frecuencia
- **THEN** el jugador puede volver a enviar mensajes

### Requirement: Filtro básico de insultos
El sistema SHALL enmascarar los insultos de una lista básica en español antes de guardar y entregar el mensaje, ignorando mayúsculas y acentos.

#### Scenario: Mensaje con un insulto
- **WHEN** un jugador envía un mensaje que contiene un insulto de la lista
- **THEN** el mensaje se guarda y se entrega con el insulto sustituido por asteriscos

#### Scenario: Variante con acentos o mayúsculas
- **WHEN** el insulto se escribe con mayúsculas o sin acentos
- **THEN** también se enmascara

#### Scenario: Palabra legítima que contiene letras de un insulto
- **WHEN** un mensaje contiene una palabra normal que solo comparte letras con un insulto
- **THEN** la palabra no se modifica

### Requirement: Texto siempre escapado
El sistema SHALL mostrar el contenido de los mensajes como texto plano, sin interpretar HTML ni scripts.

#### Scenario: Mensaje con etiquetas HTML
- **WHEN** un jugador envía `<img src=x onerror=alert(1)>`
- **THEN** el receptor ve esas mismas letras como texto y no se ejecuta ningún código

### Requirement: Mensajes rápidos y emojis
El sistema SHALL ofrecer mensajes rápidos predefinidos y un selector de emojis, que se envían igual que un mensaje normal y respetan los mismos límites.

#### Scenario: Enviar un mensaje rápido
- **WHEN** un jugador toca el mensaje rápido «¡Buen disparo!»
- **THEN** el mensaje aparece en la sala de ambos como cualquier otro

#### Scenario: El mensaje rápido respeta el límite de frecuencia
- **WHEN** un jugador toca varios mensajes rápidos en menos de un segundo
- **THEN** solo se acepta el primero y la interfaz indica que debe esperar

### Requirement: Silenciar a otro jugador
El sistema SHALL permitir a un jugador silenciar al otro, ocultando sus mensajes solo en la vista de quien silencia y de forma reversible.

#### Scenario: Silenciar al rival
- **WHEN** el invitado silencia al anfitrión
- **THEN** deja de ver los mensajes del anfitrión, y el anfitrión sigue viendo los del invitado sin ser avisado

#### Scenario: Quitar el silencio
- **WHEN** el invitado quita el silencio
- **THEN** vuelve a ver los mensajes nuevos del anfitrión

### Requirement: Reportar un mensaje
El sistema SHALL permitir reportar un mensaje del otro jugador con un motivo, guardando solo el id del mensaje, el id del reportante, el motivo y la hora.

#### Scenario: Reportar un mensaje ajeno
- **WHEN** un jugador reporta un mensaje del rival indicando un motivo
- **THEN** el reporte queda guardado y la interfaz confirma que se envió

#### Scenario: Reportar el propio mensaje
- **WHEN** un jugador intenta reportar un mensaje suyo
- **THEN** el sistema lo rechaza con el código `cannot_report_self`

#### Scenario: Reporte duplicado
- **WHEN** un jugador reporta dos veces el mismo mensaje
- **THEN** el sistema conserva un solo reporte

### Requirement: Privacidad del chat
El sistema SHALL NOT enviar el texto de los mensajes a Sentry ni registrarlo en los registros del servidor.

#### Scenario: Un error ocurre al enviar un mensaje
- **WHEN** falla el envío de un mensaje y se reporta el error
- **THEN** el evento enviado a Sentry no contiene el texto del mensaje

### Requirement: Chat en cualquier fase de la sala
El sistema SHALL mantener el chat disponible en las fases de espera, despliegue, batalla y partida terminada.

#### Scenario: Chatear tras terminar la partida
- **WHEN** la partida termina y los jugadores siguen en la sala
- **THEN** pueden seguir enviando mensajes hasta que cierren la sala

#### Scenario: Reconexión recupera el historial reciente
- **WHEN** un jugador se reconecta a la sala
- **THEN** ve los últimos 50 mensajes de la sala
