## ADDED Requirements

### Requirement: Identificación por JWT
Toda función de `api/` SHALL exigir un JWT de Supabase válido en la cabecera `Authorization: Bearer` y SHALL obtener de él el id del usuario; no SHALL aceptar ningún identificador de usuario enviado en el cuerpo.

#### Scenario: Petición sin token
- **WHEN** se llama a una función sin cabecera `Authorization`
- **THEN** responde 401 con `{ "error": { "code": "unauthenticated", "message": "..." } }`

#### Scenario: Token inválido o caducado
- **WHEN** el JWT no es válido o expiró
- **THEN** responde 401 con código `invalid_token`

#### Scenario: Token válido
- **WHEN** el JWT es válido
- **THEN** la función recibe el id del usuario autenticado y continúa

### Requirement: Formato de error estable
Todos los errores de `api/` SHALL responder con `{ "error": { "code", "message" } }`, con códigos estables en minúsculas y estados HTTP coherentes, sin trazas internas.

#### Scenario: Método no permitido
- **WHEN** se llama a una función con un método HTTP no soportado
- **THEN** responde 405 con código `method_not_allowed`

#### Scenario: Error interno
- **WHEN** una función falla por un error inesperado
- **THEN** responde 500 con código `internal_error` sin detalles internos y el error se registra en Sentry
