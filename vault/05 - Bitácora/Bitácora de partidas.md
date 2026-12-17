---
tipo: indice
generada: true
tags: [bitacora]
---

# Bitácora de partidas

> Historial real de partidas, generado desde `memoria.json` (la memoria de la IA). No se edita a mano: se regenera al jugar (servidor de desarrollo) o con `npm run vault:bitacora`. Las horas están en UTC.

**Partidas:** 2 · **Victorias:** 0 · **Derrotas:** 2 · **Confianza de la IA:** 20.0 %

Detalle de la IA y mapas de calor en [[Estadísticas de la IA]]. Cómo aprende: [[Memoria y aprendizaje]].

| Fecha (UTC) | País | Nivel | Resultado | Sus disparos | Precisión | Duración | Nota |
|---|---|---|---|---:|---:|---|---|
| 2026-12-17 02:23 | Japón | Élite | 💀 derrota | 38 | 28.9 % | 1 min 59 s | [[05 - Bitácora/Partidas/2026-12-17 02-23 Japón (derrota)\|ver]] |
| 2026-12-17 01:10 | Brasil | Veterano | 💀 derrota | 40 | 32.5 % | 1 min 37 s | [[05 - Bitácora/Partidas/2026-12-17 01-10 Brasil (derrota)\|ver]] |

## Consulta con Dataview (opcional)

Si tienes el plugin Dataview, esta consulta lista las partidas desde sus propiedades:

```dataview
TABLE pais AS País, nivel_nombre AS Nivel, resultado AS Resultado, disparos_jugador AS Disparos, precision_jugador AS Precisión
FROM "05 - Bitácora/Partidas"
SORT inicio DESC
```
