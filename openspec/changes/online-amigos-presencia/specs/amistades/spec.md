## ADDED Requirements

### Requirement: Enviar solicitud de amistad
El sistema SHALL permitir enviar una solicitud de amistad a otra persona identificada por código de amigo, por apodo exacto o por enlace de invitación, y SHALL registrar la solicitud como `pending`.

#### Scenario: Solicitud por código
- **WHEN** una persona introduce el código de amigo de otra y confirma
- **THEN** se crea una solicitud pendiente dirigida a esa persona

#### Scenario: Solicitud por enlace
- **WHEN** una persona con sesión abre `/invitar/<código>` de otra
- **THEN** ve el apodo de quien invita y puede enviarle una solicitud con un clic

#### Scenario: Enlace sin sesión
- **WHEN** alguien sin sesión abre un enlace de invitación
- **THEN** se le pide iniciar sesión y después vuelve a la invitación

#### Scenario: Solicitud a uno mismo
- **WHEN** una persona usa su propio código
- **THEN** se rechaza con el mensaje «No puedes agregarte a ti mismo»

#### Scenario: Solicitud duplicada
- **WHEN** ya existe una solicitud pendiente o una amistad entre las dos personas
- **THEN** no se crea otra y se informa del estado actual

#### Scenario: Código inexistente
- **WHEN** el código o el apodo no corresponde a nadie
- **THEN** se informa «No encontramos a ese jugador» sin revelar más datos

### Requirement: Responder solicitudes
El destinatario SHALL poder aceptar o rechazar una solicitud pendiente, y el remitente SHALL poder cancelarla.

#### Scenario: Aceptar
- **WHEN** el destinatario acepta una solicitud pendiente
- **THEN** la amistad pasa a `accepted` y ambos se ven en la lista de amigos

#### Scenario: Rechazar
- **WHEN** el destinatario rechaza una solicitud
- **THEN** la solicitud desaparece y no se notifica el rechazo al remitente

#### Scenario: Aceptar una solicitud ajena
- **WHEN** una persona que no es el destinatario intenta aceptarla
- **THEN** la operación se rechaza y nada cambia

### Requirement: Eliminar amigos
Cualquiera de los dos amigos SHALL poder eliminar la amistad.

#### Scenario: Eliminar amistad
- **WHEN** una persona elimina a un amigo
- **THEN** la amistad deja de existir para ambos y la presencia deja de compartirse

### Requirement: Bloquear personas
El sistema SHALL permitir bloquear a otra persona; un bloqueo SHALL impedir nuevas solicitudes entre ambas en cualquier sentido y SHALL eliminar la amistad previa.

#### Scenario: Bloquear a un amigo
- **WHEN** una persona bloquea a un amigo
- **THEN** la amistad se elimina y el bloqueado deja de ver su presencia

#### Scenario: Solicitud a quien me bloqueó
- **WHEN** una persona bloqueada intenta enviar una solicitud a quien la bloqueó
- **THEN** la operación falla con el mismo mensaje que un código inexistente

#### Scenario: Desbloquear
- **WHEN** quien bloqueó retira el bloqueo
- **THEN** pueden volver a enviarse solicitudes

### Requirement: Privacidad y límites
El sistema SHALL mostrar a cada persona solo las relaciones en las que participa y SHALL limitar a 20 las solicitudes pendientes enviadas por persona.

#### Scenario: Consultar amistades ajenas
- **WHEN** un usuario consulta amistades en las que no participa
- **THEN** no obtiene ninguna fila

#### Scenario: Exceso de solicitudes
- **WHEN** una persona intenta enviar su solicitud pendiente número 21
- **THEN** se rechaza con el mensaje «Tienes demasiadas solicitudes pendientes»
