## ADDED Requirements

### Requirement: El servidor elige la semilla y el nivel
El sistema SHALL generar la semilla de cada partida en el servidor y tomar el nivel del catálogo de países; rechazar países inexistentes y permitir una sola partida en curso por usuario.

#### Scenario: Inicio válido
- **WHEN** un usuario autenticado inicia la ruta de un país existente
- **THEN** recibe `run_id`, `seed`, `level` y `started_at`

#### Scenario: Segunda partida
- **WHEN** inicia otra ruta con una en curso
- **THEN** la anterior pasa a `invalida`

#### Scenario: Sin sesión
- **WHEN** se llama a la API sin token válido
- **THEN** responde 401

### Requirement: El servidor reejecuta la partida
El sistema SHALL calcular el resultado reejecutando `simular_ruta` con los eventos recibidos, ignorando cualquier puntuación enviada por el cliente.

#### Scenario: Puntuación inflada
- **WHEN** el cliente envía una puntuación mayor a la real
- **THEN** el servidor guarda la que calculó

### Requirement: Rechazo de trampas
El sistema SHALL rechazar un `fin` con duración real menor al 80 % de la ruta, más de 16 disparos en 5 s, más de 600 eventos, tiempos no crecientes o coordenadas fuera de [-1,1], dejando la partida `invalida`.

#### Scenario: Cierre inmediato
- **WHEN** se cierra una partida segundos después de iniciarla
- **THEN** responde 422 `invalid_run`

#### Scenario: Cierre doble
- **WHEN** se cierra dos veces la misma partida
- **THEN** la segunda responde 409 `run_closed` sin cambiar nada

#### Scenario: Partida ajena
- **WHEN** un usuario cierra la partida de otro
- **THEN** responde 404, igual que una inexistente

### Requirement: Conquista y progreso
El sistema SHALL, al completar una ruta, registrar el país como conquistado y conservar la mejor puntuación, el mejor tiempo y las estrellas máximas, contando las veces completado.

#### Scenario: Mejorar récord
- **WHEN** el jugador completa de nuevo un país con más puntos
- **THEN** `best_score` sube y `conquered_at` no cambia

### Requirement: Aislamiento de datos
El sistema SHALL permitir leer solo lo propio (RLS), negar todo acceso a `anon`, impedir que un cliente inserte, actualice o borre filas y borrar los datos al borrar la cuenta.

#### Scenario: Lectura ajena
- **WHEN** un usuario consulta las partidas de otro por PostgREST
- **THEN** no obtiene filas

#### Scenario: Escritura directa
- **WHEN** un cliente intenta insertar en `story_progress`
- **THEN** es rechazado
