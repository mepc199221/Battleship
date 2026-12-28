# Guion del video de la portada (50 s, con audio y voz elegible)

> **Actualización (2026-12-27): la portada usa UN solo video con una sola voz.** `public/demo/partida.mp4` / `partida.webm` llevan la narración de **México · Jorge (hombre)** ya mezclada con la música y los efectos (un único flujo de audio, sin pista aparte que se desincronice ni selector de voz). Se generaron mezclando el video base sin voz con `es-MX-JorgeNeural`:
> `ffmpeg -i partida_base.mp4 -i es-MX-JorgeNeural.mp3 -filter_complex "[0:a]volume=0.75[m];[1:a]volume=1.15[v];[m][v]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.7:level=disabled[a]" -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 160k -movflags +faststart partida.mp4` (webm igual con `-c:a libopus`). Resultado medido: −16,5 LUFS, pico −3,5 dBFS. Se retiraron del repositorio el video base y las 15 pistas de voz; se regeneran con la canalización de `video/` (`npm run render:base` y `npm run voces`, descritas más abajo). Las voces dentro del juego (modo narrativo) son las del dispositivo del jugador, no estos archivos.


La portada reproduce `public/demo/partida_base.mp4` (H.264+AAC) / `partida_base.webm` (VP9+Opus): imagen, rótulos, subtítulos, efectos y música, **sin narración**. La narración es una pista aparte por voz (`public/demo/voces/<id>.mp3`, mp3 mono 48 kbps, misma duración que el video, cada frase en su instante). `DemoVideo.tsx` reproduce la voz elegida en un `<audio>` oculto sincronizado por eventos (play, pause, seeking/seeked, timeupdate con corrección si la deriva supera 0,25 s, ratechange, volumechange/muted, waiting, ended). El selector «Voz del narrador» ofrece 15 voces (14 latinoamericanas y Helena de España; predeterminada México · Jorge) y guarda la última elección en `localStorage` (`battleship.voz_demo`). Si la voz no carga, el video sigue con música y efectos y aparece un aviso. No se reproduce solo. Al terminar aparece `home-demo-cta` («Ven y prueba» / «Te reto a una batalla naval», jugar y «Ver otra vez»). Las voces y su metadato están en `public/demo/voces/voces.json` y en `src/data/demo_voces.ts` (una prueba comprueba que coinciden).

Los tiempos de rótulos, pasos y cierre son FIJOS: están en `video/plan_fijo.json` (salidos de la narración Helena). Las voces neuronales se ajustan a esos huecos: se piden a +20 % de velocidad (+30 % para Alex y Paola, más pausados) y ffmpeg aplica `atempo` (máx. +20 %) si aún no cabe; lo que sobre se recorta con fundido (solo 1 frase de Paola).

> **Advertencia sobre edge-tts.** Las voces latinoamericanas se generan con el paquete `edge-tts`, que usa el servicio de lectura en voz alta de Microsoft Edge: no tiene cuenta ni clave, pero es un servicio NO oficial, sin contrato para terceros. Vale para una demo personal. Para uso comercial lo correcto es Azure AI Speech: mismas voces neuronales (es-MX, es-CO, etc.), plan gratuito F0 de 500.000 caracteres al mes, requiere cuenta de Azure.

## Regenerar el video base y las voces (Windows)

1. Raíz: `npm ci` y `node scripts/grabar_demo.mjs --crudo` (metraje limpio + `marcas.json` en `video/public/generado/`). Si se regraba el metraje hay que recalcular `video/plan_fijo.json` (`npm run render` en `video/` deja el plan nuevo en `public/generado/plan.json`; cópielo sobre `plan_fijo.json`).
2. `cd video && npm install`. Video base: `npm run render:base` (genera audio sin voz con el «ducking» de las frases, renderiza con Remotion y copia a `public/demo/`). También deja `pista_voz.wav` (Helena, SAPI).
3. Voces: `python -m venv .venv && .venv/Scripts/pip install edge-tts` (el venv está en `.gitignore`), y `npm run voces`. Convierte con ffmpeg (winget `Gyan.FFmpeg`), escribe los 15 mp3 y `voces.json`. `VOZ_LATAM=es-CO-SalomeNeural npm run voces` cambia la predeterminada. Si edge-tts falla por red reintenta 5 veces y avisa.
4. `npm run render` (sin `--base`) sigue produciendo la versión con Helena horneada (`partida.mp4/webm`), que la portada ya no usa.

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
- Niveles del video con Helena horneada (versión anterior): media -16,3 dB, pico -2 dB, -14 LUFS. Video base sin voz: media -19,9 dB, pico -2,2 dB.

## Licencia de Remotion

Remotion es gratuito para personas y organizaciones de hasta 3 personas; las empresas mayores necesitan una licencia de empresa (https://www.remotion.dev/docs/license). Solo se usa para producir el video (no se distribuye con la app). Confirmar qué caso aplica al propietario antes de publicar.

## Clip vertical para compartir el reto (WhatsApp)

`public/demo/reto_vertical.mp4` (1080x1920, H.264+AAC, ~19,5 s, unos 3,2 MB, menos de 4 MB) con `reto_vertical.jpg` (póster) y `reto_vertical.webm` (VP9+Opus, segunda fuente y verificación en navegadores sin H.264). Guion: gancho «¿Te animas?» (0-2,6 s) → 1 «¡Dispara!» (radar enemigo con zoom al hundimiento) → 2 «¡Sigue atacando!» (ráfaga x3,6) → 3 «¡Victoria!» → cierre «Ven y prueba» / «Te reto a una batalla naval» / `battleship-online-roan.vercel.app` con fanfarria. Narración con `es-MX-JorgeNeural` (edge-tts, velocidad natural; ver la advertencia de arriba): aquí el guion se ajusta a la duración real de la voz. Subtítulos en la zona segura (fuera de los 150 px superiores y los 250 inferiores); audio normalizado a -14 LUFS.

Regenerar (Windows): metraje crudo en la raíz (`node scripts/grabar_demo.mjs --crudo`), `video/.venv` con edge-tts, ffmpeg, y en `video/`: `npm run render:vertical` (`CRF_VERTICAL=26` por defecto; súbalo si el mp4 supera 4 MB; `VOZ_LATAM=...` cambia la voz; `-- --sin-audio` reutiliza el audio). Guion y tiempos: `video/scripts/plan_vertical.mjs`; audio: `generar_vertical.mjs`; composición: `video/src/Vertical.tsx`.

En la app: bloque «Reta a tus amigos» en la portada (`RetoClip.tsx`) y botón «🎬 Compartir clip» en `ShareLink.tsx` (sala de espera y lobby): con Web Share de archivos (`navigator.canShare({files})`) comparte el MP4 y el mensaje del reto; si no, descarga el MP4 con `<a download>` y explica cómo adjuntarlo en WhatsApp.


## Clip 2: modo historia

`public/demo/historia_vertical.mp4` (1080x1920, H.264 High + AAC, +faststart, ~27,7 s, ~3,3 MB), `historia_vertical.webm` (VP9 + Opus, ~2,5 MB) y `historia_vertical.jpg` (póster). Es el «segundo episodio» de `reto_vertical`: mismo fondo de radar, verde/ámbar, Bahnschrift condensada para rótulos y **Share Tech Mono** para el chat y la URL. Formato de **conversación de chat** (cabecera «Capitán Rival», burbujas que llegan con «escribiendo…», hora y doble marca; nombre ficticio, sin cuentas reales ni marca de terceros) arriba y **metraje real del juego** debajo (panel de 1080x860 con recortes a la resolución real del dispositivo, 390x844 CSS a factor 2). Zona segura: nada importante en los 150 px superiores ni en los 250 inferiores.

| Tiempo | Imagen | Chat | Voz (es-MX-JorgeNeural) |
|---|---|---|---|
| 0-2,9 s | «EPISODIO 2 · MODO HISTORIA» | Rival: «¿Te atreves a conquistar los mares? 🧭» | «¿Te atreves a conquistar los mares?» |
| 2,9-7,1 s | 1 · Elige tu país: mapa con candados, clic en Japón (Élite, 🔒 bloqueado) y luego Afganistán (Recluta) | Yo: «Voy por Afganistán ⚓ ¿Cuántos puntos haces tú?» | «Elige un país. Algunos, bloqueados.» |
| 7,1-10,5 s | 2 · Derriba obstáculos: rocas y barco | Rival: «Cuidado con rocas y barcos 😅» | «Navega, dispara y derriba rocas y barcos.» |
| 10,5-13,8 s | 3 · Cambia de carril + misil | Yo: «Esquivo con un deslizar 👆» | «Cambia de carril y esquiva misiles.» |
| 13,8-16 s | 4 · ¡Vence al jefe! (barra de vida) | Rival: «¡Ahí viene el jefe final! 👹» | «Y al final, el jefe.» |
| 16-19,1 s | 5 · ¡Victoria!: panel con 3 estrellas, 1000 puntos y país desbloqueado | Yo: «¡Conquistado! 1000 pts ⭐⭐⭐» | «¡Conquistado! Mil puntos.» |
| 19,1-23 s | 5 · Conquista el mundo: mapa con Afganistán conquistado y Armenia abierta | Rival: «Cada país abre más 🌍 ¿Me superas?» | «Cada victoria abre más. ¿Me superas?» |
| 23-27,7 s | «Ven y prueba» · «Te reto a conquistar los mares» · Jugar ahora · `battleship-online-roan.vercel.app` | — | «Ven y prueba el modo historia. ¡Te reto!» |

Metraje: `scripts/grabar_historia.mjs` levanta (o usa) el servidor de desarrollo con las variables de Supabase/Sentry vacías, abre el modo historia SIN sesión (nada se guarda) y captura con el «screencast» de Chromium a 780x1688 (`--force-device-scale-factor=2`; `recordVideo` de Playwright no escala hacia arriba y deja 390x844 sobre gris). Dos tomas: (a) mapa y navegación manual a velocidad normal (disparos al objeto más cercano, cambios de carril con los botones); (b) `?historia_rapida=1` + `window.__historia__.autojugar(true)` hasta el panel de victoria y vuelta al mapa. Los ganchos de prueba no existen en producción. WebGL por software (SwiftShader): se captura a ritmo real (~40 cuadros/s medidos) y el montaje acelera/ralentiza cada tramo (x0,66-x1,5). Marcas de tiempo (`marcas_historia.json`) → `plan_historia.mjs` elige las ventanas.

Audio: música suave de la marcha del proyecto (nivel bajo) y efectos sintetizados (cañón, impacto, explosión, mensaje de chat, ping, fanfarria) con «ducking» bajo la voz; la voz va en una pista aparte y se mezcla con la receta del video principal: `[1:a]volume=0.75[m];[2:a]volume=1.15[v];[m][v]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.7:level=disabled`. Medido: −16,7 LUFS, pico −3,9 dBFS (mp4), sin recortes. Advertencia de edge-tts: la misma de arriba (servicio no oficial; vale para una demo personal).

Regenerar: `node scripts/grabar_historia.mjs` (raíz; `PW_PORT=5321`), después `cd video && npm run render:historia` (`--sin-audio` reutiliza plan y audio; `--solo-mezcla` solo rehace la mezcla; `CRF_HISTORIA`, `NIVEL_HISTORIA`, `VOZ_LATAM`). Guion y tiempos: `video/scripts/plan_historia.mjs`; audio: `generar_historia.mjs`; composición: `video/src/Historia.tsx`. QC: `node scripts/qc_videos.mjs`.
