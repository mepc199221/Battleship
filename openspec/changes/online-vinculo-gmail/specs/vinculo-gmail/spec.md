## ADDED Requirements

### Requirement: Vincular Gmail a la cuenta
El sistema SHALL permitir a una persona con sesión iniciada vincular una identidad de Google a su misma cuenta, sin crear una cuenta nueva.

#### Scenario: Vinculación correcta
- **WHEN** la persona pulsa «Vincular Gmail» y completa el consentimiento de Google
- **THEN** su cuenta conserva usuario, amigos y ranking, y el perfil muestra el Gmail enmascarado

#### Scenario: Consentimiento rechazado
- **WHEN** cancela el consentimiento
- **THEN** vuelve al perfil sin cambios y con un mensaje claro

#### Scenario: Gmail de otra cuenta
- **WHEN** intenta vincular un Gmail que ya pertenece a otra cuenta
- **THEN** se rechaza con un mensaje claro y no se modifica ninguna cuenta

### Requirement: Entrar con Google a la misma cuenta
El sistema SHALL permitir entrar con Google a la cuenta a la que se vinculó el Gmail, con los mismos datos que al entrar con usuario y clave.

#### Scenario: Entrada con Gmail vinculado
- **WHEN** una persona con Gmail vinculado pulsa «Entrar con Google»
- **THEN** inicia sesión en su cuenta existente con el mismo apodo, amigos y ranking

#### Scenario: Ambas formas de acceso
- **WHEN** entra con usuario y clave o con Google
- **THEN** obtiene el mismo identificador de usuario interno

### Requirement: Gmail no vinculado no crea cuentas
El sistema SHALL NOT crear una cuenta nueva cuando una persona entra con un Gmail que no está vinculado, y SHALL ofrecerle vincularlo desde una sesión de usuario y clave.

#### Scenario: Entrada con Gmail desconocido
- **WHEN** alguien entra con Google con un Gmail no vinculado
- **THEN** no se crea ninguna cuenta y se muestra «Ese Gmail no está vinculado. Entra con tu usuario y clave y vincúlalo desde tu perfil»

### Requirement: Aviso mientras no haya Gmail vinculado
La interfaz SHALL mostrar en el perfil un aviso de que sin Gmail vinculado la clave no puede recuperarse, hasta que se vincule.

#### Scenario: Aviso visible y oculto
- **WHEN** la cuenta no tiene Gmail vinculado
- **THEN** el perfil muestra el aviso y el botón «Vincular Gmail»
- **AND WHEN** se vincula
- **THEN** el aviso desaparece

### Requirement: Desvincular Gmail
El sistema SHALL permitir desvincular el Gmail solo si la cuenta conserva acceso por usuario y clave.

#### Scenario: Desvincular
- **WHEN** la persona confirma «Desvincular Gmail»
- **THEN** la identidad de Google se elimina, la cuenta sigue accesible con usuario y clave y reaparece el aviso

### Requirement: Credenciales de OAuth solo en la segunda etapa
El ID y el secreto de cliente de Google SHALL configurarse únicamente en Supabase y SHALL NOT incluirse en el repositorio ni en el cliente.

#### Scenario: Revisión de secretos
- **WHEN** se ejecuta la prueba de secretos del repositorio
- **THEN** no hay ID ni secreto de Google en el código ni en `.env.example` con valores
