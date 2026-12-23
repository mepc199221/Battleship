## ADDED Requirements

### Requirement: Matriz de pruebas E2E con dos navegadores
El sistema SHALL documentar en `docs/online/MATRIZ_E2E.md` qué prueba E2E cubre cada escenario de las specs online, y SHALL tener al menos una prueba por escenario crítico.

#### Scenario: Escenario crítico sin prueba
- **WHEN** se revisa la matriz y un escenario crítico de seguridad o de turnos no tiene prueba asociada
- **THEN** el estado de la revisión es «bloqueado» y se lista el escenario

#### Scenario: Prueba con dos contextos
- **WHEN** se ejecuta una prueba de partida online
- **THEN** usa dos contextos de navegador independientes (anfitrión e invitado) con sesiones distintas

#### Scenario: Matriz actualizada
- **WHEN** se agrega o cambia una spec online
- **THEN** la matriz refleja el cambio antes de fusionar el PR

### Requirement: Escenarios de desconexión y tiempos
El sistema SHALL probar desconexión, reconexión, abandono y turnos agotados con dos navegadores.

#### Scenario: Reconexión durante la batalla
- **WHEN** un jugador cierra la pestaña y la reabre dentro del tiempo de gracia
- **THEN** recupera la partida con el mismo estado y el turno correcto

#### Scenario: Abandono
- **WHEN** un jugador no vuelve tras el tiempo de gracia
- **THEN** pierde la partida y el otro ve la victoria

#### Scenario: Turno agotado
- **WHEN** vence el tiempo del turno sin disparar
- **THEN** el turno pasa al otro jugador

### Requirement: Regresión de la suite existente
El sistema SHALL mantener en verde la suite de pruebas del juego local en cada PR hacia `main-online`.

#### Scenario: Una prueba existente falla
- **WHEN** un PR online rompe alguna de las 255 pruebas existentes
- **THEN** el PR no se fusiona hasta corregirlo

#### Scenario: Juego local sin cuenta
- **WHEN** se ejecuta el juego contra la computadora sin iniciar sesión
- **THEN** funciona igual que antes, sin requerir Supabase

### Requirement: Criterios de listo para promover a main
El sistema SHALL definir como condiciones para promover `main-online` a `main`: suite completa en verde, matriz sin escenarios críticos pendientes, informe de seguridad sin hallazgos abiertos de gravedad alta o media, trazas de Sentry verificadas en QA, migraciones aplicadas primero en producción y una semana de uso real en QA.

#### Scenario: Hallazgo de gravedad alta abierto
- **WHEN** el informe de seguridad tiene un hallazgo de gravedad alta sin cerrar
- **THEN** la promoción a `main` queda bloqueada

#### Scenario: Migraciones sin aplicar en producción
- **WHEN** una migración nueva no se ha aplicado en el proyecto Supabase de producción
- **THEN** la promoción queda bloqueada hasta aplicarla y verificarla

#### Scenario: Todo cumplido
- **WHEN** se cumplen todos los criterios
- **THEN** se puede abrir el PR de `main-online` a `main` con la lista de criterios marcada

#### Scenario: Sentry sin eventos de verificación
- **WHEN** no existe en QA un evento de prueba con traza de punta a punta (clic, API y base de datos)
- **THEN** la promoción queda bloqueada

### Requirement: Informe final de la semana
El sistema SHALL producir `docs/online/INFORME_SEGURIDAD.md` con hallazgos por gravedad, estado y la prueba que cubre cada uno, usando `/security-audit`.

#### Scenario: Hallazgo con evidencia
- **WHEN** se registra un hallazgo
- **THEN** el informe incluye gravedad, descripción, estado y la prueba automática que lo cubre

#### Scenario: Informe sin hallazgos
- **WHEN** no hay hallazgos
- **THEN** el informe lo indica explícitamente y lista los controles ejecutados con su resultado
