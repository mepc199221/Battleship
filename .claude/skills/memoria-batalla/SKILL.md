---
name: memoria-batalla
description: Analiza, valida y mantiene la memoria de la IA de Batalla Naval (memoria.json en la raíz del repo), que contiene la bitácora de partidas y lo que la IA enemiga ha aprendido (mapas de calor de dónde el jugador coloca sus barcos y dónde dispara). Úsalo cuando se pida revisar la bitácora o el historial de partidas, saber qué ha aprendido la IA, resumir cómo juega el General, validar, consolidar o reiniciar memoria.json, resolver un conflicto de merge en ese archivo, o ajustar cómo la IA usa su historial.
---

# Memoria de la IA — Batalla Naval

`memoria.json` (raíz del repo) es la memoria persistente de la IA enemiga. La escribe el juego en desarrollo
(`npm run dev`, vía el plugin `scripts/memoria_plugin.ts`) al terminar cada partida. **No se edita a mano.**

## Qué contiene

| Clave | Contenido |
|---|---|
| `partidas[]` | Bitácora: por partida, país, nivel, resultado, ambas flotas (celdas) y todos los disparos en orden. Máx. 500 (las más recientes). |
| `aprendizaje.mapa_barcos_jugador` | Matriz 10×10 (filas 1-10, columnas A-J): cuántas veces el jugador colocó un barco en cada celda. |
| `aprendizaje.mapa_disparos_jugador` | Matriz 10×10: cuántas veces el jugador disparó a cada celda. |
| `aprendizaje.*` (contadores) | Partidas, victorias, derrotas, disparos y aciertos de ambos bandos; `por_pais`. |

Cómo lo usa la IA (código en `src/engine/`):

- **Ataque** (`enemy_ai.ts`): en modo búsqueda pondera las celdas por `mapa_barcos_jugador`, para buscar primero donde el jugador suele esconder sus barcos. El modo caza (tras un impacto) no cambia.
- **Defensa** (`fleet.ts → create_learned_fleet`): coloca sus barcos prefiriendo celdas donde el jugador casi nunca dispara (`mapa_disparos_jugador`).
- **Confianza** (`memory.ts → confianza_ia`): `min(1, partidas / 10)`. Con 0 partidas la IA juega igual que sin memoria. El peso máximo está en `learning_strength` (`src/engine/learning.ts`).
- En `?test_mode=true` la memoria está **desactivada** (partidas deterministas); se activa con `&memoria=on`.

## Comandos (ejecutar desde la raíz del repo)

```bash
npm run memoria:resumen            # estadísticas, celdas favoritas, últimas partidas (añade -- --mapas para ver las matrices)
npm run memoria:validar            # formato correcto + aprendizaje coherente con las partidas
npm run memoria:consolidar         # recalcula `aprendizaje` desde `partidas`
npm run memoria:reiniciar -- --confirmar   # DESTRUCTIVO: respalda y deja la memoria vacía
```

## Cómo trabajar con ella

1. **Analizar** («¿qué ha aprendido la IA?»): ejecuta `npm run memoria:resumen -- --mapas` y explica en lenguaje claro:
   tasa de victoria, hábitos del jugador (celdas favoritas de barcos y disparos, p. ej. «siempre empieza por los bordes»),
   si la IA tiene suficiente confianza (<10 partidas = poca muestra, no saques conclusiones fuertes) y qué país/nivel domina.
2. **Validar** antes de hacer commit de `memoria.json` o si algo falla al cargar: `npm run memoria:validar`.
3. **Conflicto de merge** en `memoria.json` (dos personas jugaron en ramas distintas): resuelve uniendo ambos arreglos `partidas`
   (sin duplicar `id`), ordena por `fin` y ejecuta `npm run memoria:consolidar`. Los ids son únicos (`p-<timestamp>`).
4. **Reiniciar**: pide confirmación explícita al usuario; el comando guarda un `memoria.respaldo-*.json` antes. No lo ejecutes por iniciativa propia.
5. **Ajustar la IA** (p. ej. «que aprenda más rápido»): cambia `learning_strength` o `partidas_para_confianza_total`
   (`src/engine/learning.ts`, `src/engine/memory.ts`), y corre `npm run test:e2e` (las pruebas `tests/unit/memory.spec.ts` miden el efecto).

## Reglas

- No inventes ni siembres partidas falsas en `memoria.json`: contaminan lo que aprende la IA. Para pruebas usa fixtures en `tests/`.
- No edites `aprendizaje` a mano; si no coincide con `partidas`, usa `consolidar`.
- `consolidar` se niega a correr si el aprendizaje incluye partidas ya recortadas (>500) para no perderlas; `--forzar` lo permite a propósito.
- La memoria solo se escribe en el servidor de desarrollo. En un build estático (`npm run build` + `preview`) el juego guarda en el navegador (`localStorage`).
