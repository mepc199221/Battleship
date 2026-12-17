---
tipo: diseño
tags: [diseño, audio]
---

# Audio y música

Todo el sonido se **sintetiza con Web Audio** (sin archivos).

## Efectos (`src/services/sound_engine.ts`)
Radar, estampido y silbido del misil al disparar (el enemigo suena más lejano y sordo), chapoteo en agua, impacto, hundimiento, alarma de casco alcanzado, arpegio al ganar una ráfaga, victoria y derrota. «Sonido: OFF» silencia música y efectos.

## Banda sonora (`src/services/music_engine.ts`, `src/data/music_tracks.ts`)
Secuenciador con *lookahead* y **3 pistas** seleccionables (elegir, «Siguiente», pausa y volumen; se recuerdan al recargar):

| Pista | Estilo |
|---|---|
| Trueno de Acero | Hard rock |
| Marcha de Guerra | Épico militar |
| Radar Nocturno | Synthwave |

> **No hay canciones de artistas reales** (p. ej. AC/DC) por derechos de autor. Las tres son composiciones originales generadas por código. Para usar MP3 propios con licencia: copiarlos a `public/music/` y cambiar una entrada de `music_tracks.ts` por `{ kind: 'file', id, title, style, src }`.

La música no arranca sola hasta el primer clic (política de los navegadores) y se detiene al terminar la batalla.
