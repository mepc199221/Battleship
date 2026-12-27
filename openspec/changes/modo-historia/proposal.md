## Why

La batalla clásica por turnos es el único modo de juego. El modo historia añade variedad y un motivo para volver: se navega un barco por la ruta de un país, se derriban obstáculos apuntando con el cursor y, al completar la ruta, se conquista el país. El progreso vive en la cuenta online para que no se pierda.

## What Changes

- Motor puro y determinista de rutas y combate (`src/engine/historia/`), compartido entre cliente y servidor.
- Escena 3D con three.js (vista 2D de respaldo sin WebGL), HUD con timeline, casco, puntos y pantalla final.
- Una ruta por país, con dificultad según el nivel del país (1 Recluta, 2 Veterano, 3 Élite) y conquista al completarla.
- Tablas `story_runs` y `story_progress` con RLS y una API `api/historia/[accion].ts` (inicio, fin, progreso) donde el servidor elige la semilla y reejecuta la partida.
- Entrada desde la portada y el menú de modos; selector de país y marcas de conquista en el mapa.

## Capabilities

### New Capabilities
- `story-route`: generación determinista de rutas, obstáculos, vida, daño, puntuación y estrellas.
- `story-progress`: partidas y conquistas guardadas en la cuenta, con validación y reejecución en el servidor.
- `story-client`: escena, HUD, controles, accesibilidad y modo sin sesión.

### Modified Capabilities
<!-- Ninguna. -->

## Fuera de alcance

- Modo cooperativo o competitivo entre jugadores, ranking global de historia y mejoras o tienda dentro de la ruta.
- Música propia del modo y narración con voz (se reutiliza `MusicPlayer`).
- Anti-bots avanzado: un bot que apunte con precisión sigue siendo posible; no afecta a otros jugadores.

## Impacto

- **Seguridad y privacidad:** las tablas solo se leen por su dueño (RLS) y solo escribe `service_role`; la semilla la elige el servidor; el resultado se calcula en el servidor, nunca se acepta una puntuación del cliente; los datos se borran en cascada con la cuenta; sin PII en registros.
- **Código compartido:** `src/engine/historia/` se importa desde `api/`; sus importaciones llevan extensión `.js` (Node ESM en Vercel).
- **Datos:** migración `0010_historia.sql` (base compartida entre QA y producción; aditiva).
- **Documentos:** `docs/historia/DISENO.md` es el diseño base y esta especificación lo formaliza.
