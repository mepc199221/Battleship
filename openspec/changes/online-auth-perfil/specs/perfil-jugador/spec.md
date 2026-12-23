## ADDED Requirements

### Requirement: Perfil creado automáticamente
El sistema SHALL crear un perfil con un `friend_code` único y una semilla de general en el primer inicio de sesión, y SHALL exigir elegir un apodo antes de usar las funciones online.

#### Scenario: Alta de perfil
- **WHEN** una persona inicia sesión por primera vez
- **THEN** existe su perfil con un código de amigo único y sin apodo definido

#### Scenario: Funciones online sin apodo
- **WHEN** la persona intenta usar amigos o salas sin apodo
- **THEN** se le pide elegirlo primero

### Requirement: Apodo único y válido
El apodo SHALL tener entre 3 y 14 caracteres, solo letras, números, guion bajo y espacios simples, y SHALL ser único sin distinguir mayúsculas.

#### Scenario: Apodo válido
- **WHEN** la persona guarda el apodo «Capitán_7»
- **THEN** queda guardado y aparece en su perfil

#### Scenario: Apodo duplicado
- **WHEN** la persona guarda un apodo que ya usa otra cuenta, aunque difiera en mayúsculas
- **THEN** se rechaza con el mensaje «Ese apodo ya está en uso» y no se modifica el perfil

#### Scenario: Apodo inválido
- **WHEN** el apodo tiene menos de 3 o más de 14 caracteres, o caracteres no permitidos
- **THEN** se rechaza indicando la regla incumplida

### Requirement: Visibilidad y propiedad del perfil
Cualquier persona autenticada SHALL poder leer el apodo, el código de amigo y la semilla del general de otros perfiles, y SHALL poder modificar solamente el suyo. El correo SHALL NOT ser accesible a otras personas.

#### Scenario: Leer perfil ajeno
- **WHEN** un usuario autenticado consulta el perfil de otro
- **THEN** obtiene apodo, código de amigo y semilla, y ningún dato de contacto

#### Scenario: Modificar perfil ajeno
- **WHEN** un usuario intenta actualizar el perfil de otro
- **THEN** la base de datos lo rechaza y no cambia nada

#### Scenario: Consulta sin sesión
- **WHEN** alguien sin sesión consulta perfiles
- **THEN** no obtiene datos

### Requirement: Borrado de cuenta
El sistema SHALL permitir a la persona borrar su cuenta y todos sus datos tras una confirmación explícita, y la operación SHALL ser irreversible.

#### Scenario: Borrado confirmado
- **WHEN** la persona confirma «Borrar mi cuenta»
- **THEN** su usuario, perfil y datos asociados se eliminan y la sesión se cierra

#### Scenario: Borrado cancelado
- **WHEN** la persona cancela la confirmación
- **THEN** no se borra nada

#### Scenario: Borrado por otra persona
- **WHEN** se llama a la función de borrado sin sesión o con un token distinto
- **THEN** solo puede borrarse la cuenta del propietario del token, o se rechaza la petición
