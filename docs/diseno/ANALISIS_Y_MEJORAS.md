# Análisis de diseño y lista de mejoras

Capturas del estado anterior a este trabajo en `docs/diseno/capturas/` (`01_inicio`, `02_despliegue`, `03_batalla`, `04_movil_inicio`, `05_movil_batalla`). Se regeneran con `BASE=http://localhost:5273 node scripts/capturas_diseno.mjs`. Las capturas posteriores llevan el prefijo `nuevo_`.

## Qué se ve plano hoy

- Todo es verde sobre casi negro con un solo grosor de borde: los paneles (`.panel`) son rectángulos iguales sin luz ni sombra propia, así que nada pasa "delante" de nada. Mapa, ayuda, arsenal, música y bitácora pesan lo mismo.
- Los tableros son una rejilla de casillas planas con un fondo azul que se desliza. Los barcos 3D son lo único con volumen, pero el mar no tiene reflejo ni borde, así que parecen pegados sobre la pantalla (`03_batalla`).
- La tipografía es una monoespaciada del sistema (la fuente "Share Tech Mono" ni siquiera se carga) con mayúsculas espaciadas en todo: título, etiquetas, botones y encabezados. No hay jerarquía: el título de la portada y una etiqueta pequeña usan la misma voz (`01_inicio`).
- El impacto y el hundimiento solo cambian el color de una casilla, un destello suave y una sacudida. En una partida larga cuesta notar que se acaba de hundir un buque.
- Los botones primarios y secundarios son idénticos; en la portada no se sabe cuál es "el" botón.
- Estados vacíos y esperas son texto gris ("—", "El enemigo maniobra…") sin dirección sobre qué hacer. La explicación de la portada son tres tarjetas de texto: se lee, pero no se practica.
- En 390 px (`05_movil_batalla`) los dos tableros se apilan y el cuartel de voz ocupa la primera pantalla entera; el tablero queda bajo el pliegue.

## Mejoras priorizadas (impacto / esfuerzo)

1. Profundidad en paneles y tableros (alto / bajo): luz rasante arriba, sombra interior abajo, viñeta y reflejo de cristal sobre el mar. Hecho en `index.css` (`.panel`, `.sea-depth`).
2. Feedback de impacto y hundido (alto / bajo): onda expansiva en la casilla, cartel «¡Impacto!» / «¡Hundido!» sobre el tablero que desaparece solo, casillas con brillo interior. Hecho en `TacticalBoard`.
3. Jerarquía de la portada (alto / bajo): título condensado enorme con sombra, subtítulo ámbar en frase normal, un botón primario relleno y los demás en contorno, encabezados de sección en tipografía de display. Hecho.
4. Tutorial interactivo sobre la UI real (alto / medio): resalta el elemento verdadero y avanza cuando la persona actúa. Hecho (`GuidedTour`).
5. Vídeo de una partida en la portada (alto / medio): reproducible y determinista con `scripts/grabar_demo.mjs`. Hecho.
6. Barra de estado de turno con presencia (medio / bajo): un solo indicador grande con color y forma distintos para "su turno" y "el enemigo maniobra", en lugar de parpadeo de texto. Pendiente.
7. Móvil: tablero primero, cuartel de voz plegado por defecto bajo el tablero (medio / medio). Pendiente.
8. Fuente de display propia, empaquetada con la app (medio / medio): hoy se usa una pila de sistema condensada (Bahnschrift, DIN Condensed, Arial Narrow, Impact), que cambia según el sistema. Pendiente.
9. Estados vacíos con acción (medio / bajo): el mapa sin país y la bitácora vacía deben decir qué tocar y ofrecer el tutorial. Pendiente.
10. Hundido a escala de flota (medio / alto): cámara breve sobre el buque hundido en el 3D y humo persistente. Pendiente, hay riesgo de rendimiento en móvil.

## Mini guía de tokens

Paleta (ya existe en Tailwind, se reutiliza):
- Fondo de consola `#030a07` (radar-950) y panel `#06130d` (radar-900).
- Señal principal `#4ade80` (radar-400); acción primaria rellena `#22c55e` con texto `#030a07`.
- Ámbar `#fbbf24` solo para lo que se debe tocar o mirar ahora (objetivo, foco del tutorial, cartel de hundido).
- Alerta `#ef4444` solo para daño recibido o impacto.
- Mar `#075985` a `#0369a1`, solo dentro de los tableros.

Tipografía con rol:
- Display: pila condensada de sistema (`.font-display`), en minúsculas con mayúscula inicial o en versalitas solo en el título y los carteles. Da el aire de rotulado de casco.
- Datos y cuerpo: la monoespaciada actual, porque las coordenadas (B4, J10) se leen mejor con ancho fijo. Se evita la mayúscula espaciada en etiquetas largas.

Movimiento:
- Poco movimiento autónomo: el barrido del radar y el oleaje son lo único que se mueve solo, y están apagados con `prefers-reduced-motion`.
- Mucho feedback a acciones: onda de impacto, cartel, sacudida, halo del tutorial. Cada uno responde a un clic, una voz o una orden.
- Con movimiento reducido el feedback sigue existiendo (el cartel aparece sin animar y se retira solo), nunca se esconde información.
- Duraciones: 250 ms para confirmar un clic, 700 ms para ondas, 1,3 s para carteles.

Accesibilidad: foco visible (`ring-2 ring-radar-400`), contraste mínimo 4,5:1 sobre `#06130d` para texto, objetivos táctiles de 44 px donde sea posible, y la información de un cartel visual siempre repetida en el registro de batalla.
