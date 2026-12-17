---
tipo: juego
tags: [juego, ia]
---

# Niveles de dificultad

El nivel lo determina el **país** elegido (catálogo de 177 países con alias en español, `src/data/country_catalog.ts`):

| Nivel | Nombre | Cómo busca la [[IA enemiga]] |
|---:|---|---|
| 1 | Recluta | Búsqueda aleatoria |
| 2 | Veterano | Patrón de ajedrez (paridad) |
| 3 | Élite | Densidad de probabilidad |

En los tres, tras un impacto la IA **caza**: prueba casillas vecinas y prolonga la línea. Además puede usar lo aprendido de ti ([[Memoria y aprendizaje]]).
