# Guion del video de la portada (50 s, con audio)

El video `public/demo/partida.mp4` (H.264+AAC) y `partida.webm` (VP9+Opus) lleva audio incrustado: narración en español, efectos de sonido y música de fondo, todo generado localmente (sin audios de terceros). Se compone con Remotion en la carpeta independiente `video/` (su propio `package.json`; no toca las dependencias del proyecto). No se reproduce solo: `DemoVideo.tsx` usa controles, subtítulos grabados en la imagen (más una pista `partida.es.vtt` opcional) y, al terminar, el panel `home-demo-cta` («Ven y prueba» / «Te reto a una batalla naval», botón de jugar y «Ver otra vez»).

## Cómo regenerarlo (Windows)

1. Raíz del repositorio: `npm ci` y `node scripts/grabar_demo.mjs --crudo` (metraje limpio sin globos + `marcas.json` con el tiempo y la caja en pantalla de cada clic y disparo) en `video/public/generado/`.
2. `cd video && npm install && npm run render`. Hace: copia logo y fuente; narración con SAPI (`scripts/voces.ps1`, voz «Microsoft Helena Desktop», es-ES); síntesis de efectos y música (`scripts/lib/`); mezcla con «ducking» (`scripts/generar_audio.mjs`); render con Remotion; póster; copia a `public/demo/`. `npm run render -- --solo-audio` solo genera audio y plan; `--sin-audio` reutiliza el ya generado.
3. Los tiempos salen de `scripts/plan.mjs` (guion, aceleraciones, señales, zooms, efectos) a partir de las marcas y de la duración real de cada frase.

## Estructura

| Tiempo | Contenido |
|---|---|
| 0-3,2 s | Intro: logo, «BATALLA NAVAL», lema «Centro de mando: usted da las órdenes.»; golpe de sonido |
| 3-9 s | Paso 1 «Elige al enemigo»: círculo en «Jugar contra la computadora» y en Brasil |
| 9-13 s | Paso 2 «Despliega tu flota»: señal en la casilla de proa |
| 13-23 s | Despliegue por voz (etiqueta POR VOZ, x1,4) y último buque; «Iniciar batalla» |
| 23-32 s | Paso 3 «¡Dispara!»: agua, impacto, zoom suave al hundir el destructor |
| 32-36 s | Disparo por voz |
| 36-41 s | Ráfaga final acelerada x3,3 |
| 41-44 s | Victoria |
| 44-50 s | Cierre: «Ven y prueba» + «Te reto a una batalla naval» + `battleship-online-roan.vercel.app`; fanfarria, y la voz dice la frase |

Capas: rótulo de paso, círculos/recuadros ámbar con flecha y etiqueta, subtítulos con estilo, barra de progreso con muescas 1-2-3, viñeta y esquinas de visor.

## Audio

- Narración: Helena (es-ES), un WAV por frase, velocidad ajustada (Rate +3). Limitación: este equipo no tiene voz española latinoamericana sin conexión (Chromium/Edge sin voces es-* en modo sin cabeza; Pablo y Laura son es-ES de OneCore, sin acceso desde SAPI). Si se instala una voz es-MX/es-419 en SAPI, cambiar `VOZ` en `video/scripts/plan.mjs`.
- Efectos (WAV PCM 16-bit sintetizados en Node): clic, radio, ping, whoosh, cañonazo, silbido+salpicadura, impacto, explosión, hundimiento, golpe de intro, fanfarria.
- Música: marcha en La menor a 96 BPM (bajo, pad, bombo, caja, motivo de metales, ping), con fundido de entrada/salida; baja 70 % bajo la voz.
- Niveles del resultado: media -16,3 dB, pico -2 dB, -14 LUFS.

## Licencia de Remotion

Remotion es gratuito para personas y organizaciones de hasta 3 personas; las empresas mayores necesitan una licencia de empresa (https://www.remotion.dev/docs/license). Solo se usa para producir el video (no se distribuye con la app). Confirmar qué caso aplica al propietario antes de publicar.
