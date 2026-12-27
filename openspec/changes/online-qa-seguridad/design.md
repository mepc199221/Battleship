## Context

El contrato (`docs/online/CONTRATOS.md`) fija que el cliente nunca escribe las tablas de juego y nunca lee el tablero del rival. Las pruebas del proyecto usan Playwright (E2E y unitarias). Existen los skills `/security-audit` y los agentes `security-engineer` y `network-programmer`. Los cambios `online-fundacion`, `online-auth-perfil`, `online-amigos-presencia`, `online-salas-partida`, `online-chat-sala` y `online-ranking-simple` definen los escenarios que esta matriz referencia.

## Goals / Non-Goals

**Goals:**
- Que la seguridad se compruebe con pruebas automáticas desde el día 2, no al final.
- Una matriz clara que muestre qué prueba cubre qué escenario.
- Criterios objetivos para decidir la promoción a `main`.

**Non-Goals:**
- Pruebas de carga o de penetración, y cumplimiento legal formal.
- Sustituir la revisión humana del informe final.

## Decisions

- **Pruebas de RLS como pruebas de API:** se ejecutan contra el proyecto Supabase de QA (o una base local de Supabase) con tres identidades: anfitrión, invitado y tercero. Cada prueba intenta la acción prohibida con la clave pública y el JWT del usuario. Alternativa descartada: probar solo mirando las políticas SQL, porque no detecta políticas mal combinadas.
- **Revisión de esquema:** un script lee `supabase/migrations/` y falla si una tabla de `public` no tiene `ENABLE ROW LEVEL SECURITY`.
- **Secretos:** script `scripts/revisar_secretos.mjs` que busca patrones (`service_role`, JWT con rol de servicio, claves privadas, `GOCSPX-`, tokens de Sentry) en archivos versionados, y se ejecuta en CI y en una prueba unitaria. Las claves `anon` y la URL de Supabase se permiten explícitamente.
- **Sentry sin PII:** la función `beforeSend` común elimina correo, nombre, cuerpo del chat y flota; se prueba con eventos simulados. En Playwright se desactiva con una variable de entorno.
- **CORS y cookies:** lista de orígenes por entorno en variables; prueba que verifica las cabeceras de respuesta de la API en QA.
- **Matriz E2E:** archivo `docs/online/MATRIZ_E2E.md` con columnas de escenario, spec, prueba y estado; una prueba unitaria `tests/unit/matriz_e2e.spec.ts` comprueba que cada archivo de prueba citado existe.
- **Dos navegadores:** helper `crear_pareja_online` que abre dos contextos de Playwright con sesiones de prueba distintas y los cierra al terminar.
- **Criterios de promoción:** lista de comprobación en el informe final; el agente `online-release` la usa antes de abrir el PR a `main`.
- **Cierre:** el informe final se genera con `/security-audit` y se complementa con la revisión de las pruebas.

## Risks / Trade-offs

- Las pruebas que necesitan Supabase real dependen de que QA esté disponible; se mitiga con un modo de doble de pruebas para lo que no requiere red.
- La revisión de secretos por patrones puede dar falsos positivos; se admite una lista de excepciones comentada.
- La matriz puede quedar desactualizada; la prueba que verifica que los archivos citados existen reduce ese riesgo, pero no sustituye la revisión.
- Depende de que las specs de los otros cambios existan para enlazar escenarios con precisión; la matriz se completa al terminar cada cambio.
