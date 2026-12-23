## ADDED Requirements

### Requirement: Registro con usuario y clave
El sistema SHALL permitir crear una cuenta con un usuario y una clave mediante la función de servidor `POST /api/auth/register`, y SHALL iniciar la sesión al terminar el registro. El sistema SHALL NOT permitir el registro público directo contra Supabase Auth con la clave anónima.

#### Scenario: Registro correcto
- **WHEN** una persona envía un usuario válido, una clave válida y un token de Turnstile válido
- **THEN** se crea la cuenta, se crea su perfil con ese usuario y la sesión queda iniciada

#### Scenario: Registro directo bloqueado
- **WHEN** alguien llama a `supabase.auth.signUp` con la clave anónima del cliente
- **THEN** Supabase lo rechaza y no se crea ninguna cuenta

#### Scenario: Usuario ya existente
- **WHEN** el usuario elegido ya existe, aunque difiera en mayúsculas
- **THEN** se rechaza con «Ese usuario ya está en uso» y no se crea nada

### Requirement: Formato del usuario
El usuario SHALL tener entre 3 y 14 caracteres con letras, números y guion bajo, SHALL normalizarse a minúsculas y SHALL ser único sin distinguir mayúsculas.

#### Scenario: Usuario válido
- **WHEN** la persona elige «Capitan_7»
- **THEN** se guarda como «capitan_7»

#### Scenario: Usuario inválido
- **WHEN** el usuario tiene menos de 3 o más de 14 caracteres, espacios o caracteres no permitidos
- **THEN** se rechaza indicando la regla incumplida

### Requirement: Calidad de la clave
La clave SHALL tener entre 8 y 72 caracteres, SHALL NOT estar en la lista de claves comunes y SHALL NOT ser igual al usuario.

#### Scenario: Clave aceptada
- **WHEN** la clave cumple longitud y no es común
- **THEN** se acepta

#### Scenario: Clave débil
- **WHEN** la clave tiene menos de 8 caracteres, es común (por ejemplo «12345678») o es igual al usuario
- **THEN** se rechaza indicando el motivo y no se crea la cuenta

### Requirement: Verificación anti-bots en el registro
El sistema SHALL exigir y verificar en el servidor un token de Turnstile en cada registro.

#### Scenario: Sin token o token inválido
- **WHEN** se envía el registro sin token o con un token que Turnstile rechaza
- **THEN** se rechaza con `antibot_invalido` y no se crea la cuenta

#### Scenario: Límite de registros por IP
- **WHEN** una misma IP supera 5 registros en una hora
- **THEN** se rechaza con `429` e indica en cuántos segundos reintentar

### Requirement: Inicio de sesión con usuario y clave
El sistema SHALL permitir iniciar sesión con usuario y clave mediante `POST /api/auth/login` y SHALL mantener la sesión al recargar la página.

#### Scenario: Acceso correcto
- **WHEN** la persona envía usuario y clave correctos
- **THEN** recibe la sesión y entra al juego con sus datos

#### Scenario: Recarga con sesión activa
- **WHEN** una persona con sesión activa recarga la página
- **THEN** sigue con sesión iniciada sin volver a escribir su clave

#### Scenario: Entrar sin distinguir mayúsculas
- **WHEN** escribe su usuario con mayúsculas distintas a las del registro
- **THEN** el acceso funciona igual

### Requirement: Errores que no revelan usuarios
El sistema SHALL responder con el mismo código `credenciales_invalidas`, el mismo texto y un tiempo comparable cuando el usuario no existe y cuando la clave es incorrecta.

#### Scenario: Usuario inexistente
- **WHEN** se intenta entrar con un usuario que no existe
- **THEN** la respuesta es «Usuario o clave incorrectos»

#### Scenario: Clave incorrecta
- **WHEN** se intenta entrar con una clave equivocada de un usuario existente
- **THEN** la respuesta es idéntica a la del usuario inexistente

### Requirement: Límite de intentos con espera creciente
El sistema SHALL limitar los intentos fallidos por usuario y por IP con una espera que crece de forma exponencial hasta 15 minutos, y SHALL reiniciar el contador del usuario tras un acceso correcto.

#### Scenario: Fallos repetidos
- **WHEN** se acumulan 3 intentos fallidos seguidos para un usuario
- **THEN** los siguientes intentos reciben `429` con `reintentar_en` creciente aunque la clave sea correcta, hasta que pase la espera

#### Scenario: Acceso correcto reinicia
- **WHEN** la persona entra bien después de la espera
- **THEN** el contador de fallos de ese usuario vuelve a cero

#### Scenario: IP guardada sin datos personales
- **WHEN** se registra un intento fallido
- **THEN** la IP se guarda solo como hash con sal

### Requirement: Cambio de clave
El sistema SHALL permitir cambiar la clave exigiendo la clave actual y SHALL cerrar todas las demás sesiones de la cuenta, conservando la actual.

#### Scenario: Cambio correcto
- **WHEN** la persona envía la clave actual correcta y una clave nueva válida
- **THEN** la clave cambia y las demás sesiones dejan de ser válidas

#### Scenario: Clave actual incorrecta
- **WHEN** la clave actual no coincide
- **THEN** se rechaza, no cambia nada y cuenta como intento fallido

### Requirement: Cerrar sesión
El sistema SHALL permitir cerrar la sesión en este dispositivo y en todos los dispositivos.

#### Scenario: Cierre en este dispositivo
- **WHEN** la persona pulsa «Cerrar sesión»
- **THEN** deja de tener sesión aquí, las pantallas online se ocultan y puede seguir jugando en local

#### Scenario: Cierre en todos los dispositivos
- **WHEN** pulsa «Cerrar sesión en todos los dispositivos»
- **THEN** todas sus sesiones, incluida esta, dejan de ser válidas

### Requirement: Juego local sin cuenta
El sistema SHALL permitir jugar contra la computadora y en versus local sin cuenta ni conexión con el backend.

#### Scenario: Sin sesión
- **WHEN** una persona no ha iniciado sesión
- **THEN** puede jugar contra la computadora y en versus local, y las funciones online le piden entrar o crear cuenta

### Requirement: Clave y token fuera de los registros
El sistema SHALL NOT enviar a Sentry ni a los registros la clave, la clave nueva ni el token de Turnstile.

#### Scenario: Error durante el registro
- **WHEN** ocurre un error en `register` con la clave en el cuerpo de la petición
- **THEN** el evento de Sentry no contiene la clave ni el token

### Requirement: Aviso de recuperación
La interfaz SHALL advertir, en el registro y en el perfil, que sin un Gmail vinculado una clave olvidada no puede recuperarse.

#### Scenario: Aviso visible
- **WHEN** una persona crea su cuenta o abre su perfil sin Gmail vinculado
- **THEN** ve el aviso y el acceso a «Vincular Gmail» si la segunda etapa está disponible
