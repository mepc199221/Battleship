## ADDED Requirements

### Requirement: Entornos aislados qa y production
El sistema SHALL usar dos proyectos Supabase independientes, `qa` y `production`, con claves distintas, y cada despliegue de Vercel SHALL apuntar únicamente al proyecto de su entorno.

#### Scenario: Despliegue de QA
- **WHEN** se hace push a la rama `main-online`
- **THEN** Vercel publica el despliegue de QA configurado con las variables del proyecto Supabase `qa`

#### Scenario: Despliegue de producción
- **WHEN** se fusiona un cambio en la rama `main`
- **THEN** Vercel publica el despliegue de producción configurado con las variables del proyecto Supabase `production`

#### Scenario: Preview de una rama de trabajo
- **WHEN** se abre un PR desde una rama `online/<tema>`
- **THEN** su preview usa el proyecto Supabase `qa` y nunca el de `production`

### Requirement: Migraciones versionadas
El esquema de la base de datos SHALL definirse solo mediante migraciones SQL numeradas en `supabase/migrations/`, y la migración `0001` SHALL crear las extensiones y utilidades base y SHALL activar RLS por defecto para las tablas de `public`.

#### Scenario: Aplicar migraciones en un proyecto vacío
- **WHEN** se aplican todas las migraciones sobre un proyecto Supabase nuevo
- **THEN** termina sin errores y las tablas del esquema `public` tienen RLS activo

#### Scenario: Migración repetida
- **WHEN** se vuelven a aplicar migraciones ya aplicadas
- **THEN** no se produce ningún cambio ni error

### Requirement: Secretos fuera del repositorio
El repositorio SHALL incluir `.env.example` con todas las variables requeridas y descripciones, pero sin valores secretos, y el bundle del cliente SHALL contener solo la URL pública y la clave anónima de Supabase.

#### Scenario: Revisión de secretos
- **WHEN** se escanea el repositorio y el bundle de producción
- **THEN** no aparece la clave de servicio de Supabase ni el token de Sentry

#### Scenario: Variable obligatoria ausente en las funciones
- **WHEN** una función de `api/` arranca sin una variable obligatoria
- **THEN** responde un error de configuración claro sin exponer valores

### Requirement: Integración continua
Cada PR hacia `main-online` o `main` SHALL ejecutar typecheck y la suite de pruebas, y SHALL validar las migraciones; el PR no SHALL poder fusionarse si alguna etapa falla.

#### Scenario: PR con error de tipos
- **WHEN** un PR introduce un error de TypeScript
- **THEN** la CI falla y lo indica antes de fusionar

#### Scenario: Juego local sin backend
- **WHEN** la aplicación se ejecuta sin variables de Supabase
- **THEN** el juego contra la computadora y el versus local funcionan con normalidad
