## ADDED Requirements

### Requirement: Iniciar sesión con Google
El sistema SHALL permitir iniciar sesión con una cuenta de Google mediante Supabase Auth y SHALL mantener la sesión al recargar la página.

#### Scenario: Primer inicio de sesión
- **WHEN** una persona sin cuenta pulsa «Iniciar sesión con Google» y completa el consentimiento
- **THEN** vuelve al juego con sesión iniciada y se le pide elegir su apodo

#### Scenario: Recarga con sesión activa
- **WHEN** una persona con sesión activa recarga la página
- **THEN** sigue con sesión iniciada sin volver a autenticarse

#### Scenario: Consentimiento rechazado
- **WHEN** la persona cancela el consentimiento de Google
- **THEN** vuelve al juego sin sesión y se muestra un mensaje claro sin error técnico

### Requirement: Cerrar sesión
El sistema SHALL permitir cerrar sesión y SHALL eliminar la sesión local.

#### Scenario: Cierre de sesión
- **WHEN** la persona pulsa «Cerrar sesión»
- **THEN** deja de tener sesión, las pantallas online se ocultan y puede seguir jugando en local

### Requirement: Juego local sin cuenta
El sistema SHALL permitir jugar contra la computadora y en versus local sin iniciar sesión.

#### Scenario: Sin sesión
- **WHEN** una persona no ha iniciado sesión
- **THEN** puede jugar contra la computadora y en versus local, y las funciones online le piden iniciar sesión

#### Scenario: Backend no disponible
- **WHEN** no hay configuración de Supabase o el servicio no responde
- **THEN** el juego local funciona y el botón de cuenta muestra que el modo online no está disponible
