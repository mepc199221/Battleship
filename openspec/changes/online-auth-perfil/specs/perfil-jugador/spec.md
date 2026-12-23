## ADDED Requirements

### Requirement: Perfil creado automáticamente
El sistema SHALL crear un perfil al crear la cuenta, con el usuario como apodo, un `friend_code` único y una semilla de general.

#### Scenario: Alta de perfil
- **WHEN** una persona completa su registro
- **THEN** existe su perfil con apodo igual a su usuario, un código de amigo único y una semilla de general

#### Scenario: Funciones online con sesión
- **WHEN** la persona usa amigos o salas
- **THEN** ya tiene apodo porque lo recibió al registrarse

### Requirement: Apodo único y estable
El apodo SHALL ser igual al usuario, SHALL cumplir el formato 3-14 con letras minúsculas, números y guion bajo, SHALL ser único sin distinguir mayúsculas y SHALL NOT poder cambiarse en el MVP.

#### Scenario: Apodo visible a los demás
- **WHEN** otra persona ve el perfil
- **THEN** el apodo coincide con el usuario

#### Scenario: Intento de cambiar el apodo
- **WHEN** el cliente intenta actualizar `nickname` en su perfil
- **THEN** la base de datos lo rechaza y no cambia nada

### Requirement: Visibilidad y propiedad del perfil
Cualquier persona autenticada SHALL poder leer el apodo, el código de amigo y la semilla del general de otros perfiles, y SHALL poder modificar solamente la semilla del suyo. El correo técnico SHALL NOT ser accesible a otras personas.

#### Scenario: Leer perfil ajeno
- **WHEN** un usuario autenticado consulta el perfil de otro
- **THEN** obtiene apodo, código de amigo y semilla, y ningún dato de contacto

#### Scenario: Modificar perfil ajeno
- **WHEN** un usuario intenta actualizar el perfil de otro
- **THEN** la base de datos lo rechaza y no cambia nada

#### Scenario: Consulta sin sesión
- **WHEN** alguien sin sesión consulta perfiles
- **THEN** no obtiene datos

### Requirement: Elegir el general
La persona SHALL poder cambiar la semilla de su general con una vista previa del retrato.

#### Scenario: Cambiar semilla
- **WHEN** elige otra semilla y guarda
- **THEN** su retrato cambia en su perfil y para los demás

### Requirement: Borrado de cuenta
El sistema SHALL permitir a la persona borrar su cuenta y todos sus datos mediante `DELETE /api/account`, tras escribir su usuario y su clave actual, y la operación SHALL ser irreversible.

#### Scenario: Borrado confirmado
- **WHEN** la persona escribe su usuario, su clave actual correcta y confirma
- **THEN** su usuario, perfil y datos asociados se eliminan y la sesión se cierra

#### Scenario: Borrado cancelado o clave incorrecta
- **WHEN** cancela, o la clave actual es incorrecta
- **THEN** no se borra nada

#### Scenario: Borrado por otra persona
- **WHEN** se llama a la función de borrado sin sesión o con un token distinto
- **THEN** solo puede borrarse la cuenta del propietario del token, o se rechaza la petición

#### Scenario: El usuario borrado queda libre
- **WHEN** se borra una cuenta
- **THEN** su usuario queda disponible para un registro nuevo y no quedan filas huérfanas
