## Context

`match_results` y la vista `friends_ranking` ya están definidos en `docs/online/CONTRATOS.md`. El cierre de partida lo ejecuta la función de servidor que resuelve el último disparo o el abandono. La bitácora de Obsidian existe (`scripts/vault_bitacora.ts`) y trabaja con el formato de `memoria.json`.

## Goals / Non-Goals

**Goals:**
- Resultados confiables, escritos solo por el servidor y una sola vez por partida.
- Ranking y historial simples, rápidos y sin filtrar datos privados.

**Non-Goals:**
- Elo, ligas, temporadas, ranking global.
- Reconstruir partidas ya jugadas fuera de línea.

## Decisions

- **Escritura en el cierre:** la función que termina la partida inserta en `match_results` en la misma transacción que marca la sala como `finished`; una restricción `UNIQUE(room_id)` evita duplicados. Una revancha crea una sala nueva, por lo que genera otro registro.
- **Vista `friends_ranking`:** se define como vista con `security_invoker` que parte del jugador autenticado, une `friendships` aceptadas (en ambos sentidos), excluye bloqueos y agrega victorias, derrotas y precisión desde `match_results`. Así RLS y la relación de amistad quedan en la base de datos y no en el cliente.
- **Precisión:** impactos entre disparos propios; los impactos se obtienen de `room_shots` (resultado `hit` o `sunk`) agregados al cerrar y guardados en `match_results` como `winner_shots`/`loser_shots`. Se añade el campo de impactos si el contrato actual no los trae (actualizar `CONTRATOS.md`).
- **Endpoints de lectura:** `GET /api/ranking` y `GET /api/matches?cursor=`; ambos exigen JWT y devuelven solo datos de amigos aceptados o propios; paginación por cursor de 20.
- **Exportación a bitácora:** función pura que convierte una partida terminada al formato de `resumir_memoria`/`nota_partida`; no escribe en `memoria.json` del juego local para no mezclar partidas online y contra la IA. Alternativa descartada: guardar las partidas online en `memoria.json`, porque contaminaría lo que aprende la IA.
- **Abandono:** cuenta como derrota del que abandona; los disparos hasta ese momento se registran.
- **Anti-amaño mínimo:** se ignoran para el ranking partidas terminadas con menos de 5 disparos totales. El anti-amaño completo queda para la segunda etapa.

## Risks / Trade-offs

- Una vista que recorre `match_results` puede ser lenta con muchos datos; con el volumen del MVP es aceptable y se indexa por jugador.
- Ignorar partidas muy cortas puede excluir partidas legítimas; el umbral es configurable.
- Depende de `online-amigos-presencia` (amistades) y de `online-salas-partida` (cierre de partida).
