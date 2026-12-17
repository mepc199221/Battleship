---
tipo: diseño
tags: [diseño, ia]
---

# IA enemiga (`src/engine/enemy_ai.ts`)

## Dos modos
1. **Búsqueda** (sin impactos pendientes), según el nivel ([[Niveles de dificultad]]):
   - Nivel 1: casilla aleatoria.
   - Nivel 2: patrón de ajedrez (cada buque de ≥2 casillas toca una casilla de cada color).
   - Nivel 3: **densidad de probabilidad**: cuenta de cuántas maneras caben los buques restantes en cada casilla y elige la mejor.
2. **Caza** (hay impactos sin hundir): prueba vecinas y prolonga la línea (`get_hunt_candidates`).

## Con aprendizaje
Si hay memoria ([[Memoria y aprendizaje]]) la IA pondera sus elecciones por **dónde sueles esconder tus barcos**: peso `1 + confianza × 8 × prior` (en el nivel 3 el umbral de densidad baja a `best × 0.85`). Sin memoria, el comportamiento es idéntico al anterior (hay una prueba que lo verifica).

Además defiende mejor: `create_learned_fleet` coloca **su** flota lejos de donde sueles disparar.

La IA no usa potenciadores ([[Potenciadores - Ráfaga]]).
