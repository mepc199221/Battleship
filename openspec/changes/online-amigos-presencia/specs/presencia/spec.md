## ADDED Requirements

### Requirement: Publicar mi estado
Una persona con sesión y apodo SHALL publicar su estado en el canal `presence:global` como `online`, `in_game` o `away`, y SHALL dejar de aparecer al desconectarse.

#### Scenario: Conexión
- **WHEN** una persona abre el juego con sesión iniciada
- **THEN** su estado pasa a `online` para sus amigos

#### Scenario: Inactividad
- **WHEN** pasan 5 minutos sin interacción con la pestaña visible o la pestaña queda oculta
- **THEN** su estado pasa a `away`

#### Scenario: En partida
- **WHEN** la persona entra a una sala en batalla
- **THEN** su estado pasa a `in_game`

#### Scenario: Desconexión
- **WHEN** la persona cierra la pestaña o pierde la conexión
- **THEN** deja de aparecer como conectada en un máximo de 60 segundos

### Requirement: Ver a mis amigos conectados
El sistema SHALL mostrar el estado actual solo de los amigos aceptados y SHALL ocultar el de cualquier otra persona.

#### Scenario: Lista de amigos con estados
- **WHEN** una persona abre la lista de amigos
- **THEN** cada amigo muestra `online`, `in_game`, `away` o desconectado, actualizado sin recargar

#### Scenario: Persona no amiga
- **WHEN** alguien que no es amigo ni lo fue observa el canal
- **THEN** no puede obtener el estado de la persona

#### Scenario: Amigo bloqueado
- **WHEN** hay un bloqueo entre dos personas
- **THEN** ninguna ve la presencia de la otra

### Requirement: Presencia mínima
La presencia SHALL contener únicamente el id interno de la persona y su estado.

#### Scenario: Contenido de la presencia
- **WHEN** se inspecciona la carga publicada
- **THEN** contiene solo `user_id` y `status`, sin correo, nombre ni ubicación

#### Scenario: Modo sin tiempo real
- **WHEN** el servicio de tiempo real no está disponible
- **THEN** la lista de amigos se muestra sin estados y el resto del juego funciona
