## ADDED Requirements

### Requirement: Restablecer la clave entrando con Gmail
El sistema SHALL permitir fijar una clave nueva sin conocer la actual cuando la persona ha entrado con su Gmail vinculado en los últimos 10 minutos.

#### Scenario: Recuperación correcta
- **WHEN** entra con Google y establece una clave nueva válida
- **THEN** la clave cambia, las demás sesiones se cierran y puede entrar con usuario y la clave nueva

#### Scenario: Entrada antigua
- **WHEN** intenta establecer clave con una sesión de Google de hace más de 10 minutos
- **THEN** se rechaza y se le pide volver a entrar con Google

#### Scenario: Sesión iniciada con usuario y clave
- **WHEN** intenta usar «Establecer nueva clave» con una sesión que no viene de Google
- **THEN** se rechaza y se le indica usar «Cambiar clave» con la clave actual

### Requirement: Mismas reglas de clave
La clave nueva SHALL cumplir las reglas de calidad y los límites de intentos de `acceso-usuario-clave`.

#### Scenario: Clave débil
- **WHEN** la clave nueva es común o corta
- **THEN** se rechaza indicando el motivo
