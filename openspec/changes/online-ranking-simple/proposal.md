## Why

Las partidas online necesitan un resultado persistente y un motivo para volver: ver quién gana más entre amigos. Sin un registro fiable y escrito solo por el servidor, el ranking se puede falsificar. Es parte del MVP de 1 semana, con un ranking simple (sin Elo).

## What Changes

- El servidor escribe un registro en `match_results` al terminar cada partida online (victoria, derrota o abandono).
- Vista `friends_ranking` con victorias, derrotas y precisión entre amigos aceptados.
- Pantalla de ranking entre amigos (tú y tus amigos aceptados, ordenados).
- Pantalla de historial de partidas del jugador con rival, resultado, disparos y fecha.
- Enlace con la bitácora: cada partida online puede exportarse al formato de la bitácora de Obsidian existente.

## Capabilities

### New Capabilities
- `friends-ranking`: clasificación de victorias, derrotas y precisión entre amigos aceptados.
- `match-history`: registro de resultados escrito por el servidor e historial personal de partidas.

### Modified Capabilities
<!-- Ninguna. -->

## Fuera de alcance

- Puntuación Elo, temporadas y ligas privadas (segunda etapa).
- Ranking global público o por país.
- Logros, premios o recompensas por el ranking.
- Anti-amaño avanzado más allá de las reglas mínimas de este cambio.

## Impacto

- **Datos:** `match_results` (contrato existente) y la vista `friends_ranking`; consulta de historial por jugador.
- **API:** `GET /api/ranking` y `GET /api/matches` (extienden el contrato; actualizar `docs/online/CONTRATOS.md`). La escritura ocurre dentro de la función que cierra la partida, no en un endpoint público.
- **Cliente:** pantallas de ranking e historial.
- **Seguridad y privacidad:** el cliente nunca escribe resultados; el ranking solo expone apodo, general y cifras de amigos aceptados, nunca correos; un bloqueado desaparece del ranking del bloqueador.
