# Guion del video de demostración (58 s, sin sonido)

Se genera solo con `node scripts/grabar_demo.mjs` (modo de prueba: flota enemiga fija y semilla fija, así sale siempre la misma partida). Viewport 1280x720, cursor ámbar y globo de texto superpuestos. Resultado: `public/demo/partida.webm` (VP9, unos 5,5 MB), `poster.jpg` y subtítulos `partida.es.vtt`. No hay ffmpeg del sistema: el script recomprime con Chromium (MediaRecorder) y remuxa con el ffmpeg de Playwright.

1. 0-4 s, portada. Globo: «Batalla Naval · Centro de mando». Se ve el título y los botones.
2. 4-10 s, elegir enemigo. El cursor pulsa «Jugar contra la computadora», toca Brasil y «Desplegar flota».
3. 10-16 s, despliegue por clic. Se vacía la flota y se colocan portaaviones (B2) y acorazado (B4).
4. 16-27 s, despliegue por voz. Se activa el micrófono; «Coloca el crucero en B6 horizontal» y «sí»; «Pon el submarino en B8 horizontal» y «sí». El destructor vuelve a ir por clic (H10).
5. 27-31 s, disparos. «Iniciar batalla»; J10 es agua, A9 es impacto.
6. 31-34 s, hundir un buque. B9 hunde el destructor: cartel «¡Hundido!» y sacudida del tablero.
7. 34-38 s, fuego por voz. «Fuego en A7» y «sí».
8. 38-54 s, ráfaga de disparos que hunde el resto de la flota enemiga.
9. 54-59 s, victoria. Aparece «¡Victoria!» y el globo final.

Los tiempos exactos de los subtítulos salen de la propia grabación. Para cambiar el ritmo se editan las pausas de `scripts/grabar_demo.mjs`.
