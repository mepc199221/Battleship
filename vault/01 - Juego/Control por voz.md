---
tipo: juego
tags: [juego, voz]
---

# Control por voz

Funciona en **Chrome y Edge** (Web Speech API). Botón de micrófono con escucha continua, idiomas `es-ES`, `es-MX`, `es-AR`, `es-419`. El cuartel general responde con `SpeechSynthesis`; mientras habla, el reconocimiento ignora lo que oye (para no responderse a sí mismo).

Si el navegador no soporta voz o se niega el permiso, aparece un aviso y el cuadro **Orden escrita** usa el **mismo parser** (las órdenes escritas se ejecutan al instante, sin confirmación).

## Órdenes
| Fase | Ejemplos |
|---|---|
| Mapa | `Atacar Japón`, `Seleccionar Brasil`, `Desplegar flota` |
| Despliegue | `Coloca el portaaviones en B3 vertical`, `Acorazado en C4 horizontal`, `Pon el submarino en F7`, `Coloca en G2` (el siguiente buque), `Vertical`, `Rotar`, `Despliegue automático`, `Iniciar batalla` |
| Combate | `Fuego en B4`, `Lanzar misil a C diez`, `Atacar Alfa 5`, `Disparar en D-7`, `ce diez`, `be cuatro`, `Ráfaga` |
| Confirmar | `Sí` / `Confirmo` / `Ejecutar` / `Adelante` / `Fuego` |
| Cancelar | `No` / `Cancelar` / `Negativo` / `Abortar` |

## Confirmación de órdenes por voz
Al dar una orden de **disparo** o de **colocación** por voz, el HQ repite lo que entendió y espera respuesta:
- *«Fuego en C4. ¿Confirma, General?»* + la casilla C4 queda marcada (⌖) en el radar.
- *«Entendí: Portaaviones en B3, vertical. ¿Confirma?»* + buque fantasma en 3D.

Se responde con la voz o con los botones *Ejecutar* / *Cancelar*. Una orden nueva reemplaza a la pendiente; **caduca a los 20 s**. Si el buque se sale del tablero o choca, avisa sin pedir confirmación. El interruptor **Confirmar voz: ON/OFF** la desactiva; clic y texto nunca la piden.

## El parser (`src/services/voice_command_parser.ts`)
- Normaliza (minúsculas, sin acentos, separa `b4` → `b 4`).
- Letras: be/ce/ve/jota… y alfabeto fonético (alfa, bravo, charlie…). Números hasta «diez»; «uno cero» = 10.
- Disparo: exige verbo de fuego, salvo coordenada «desnuda» (*«be cuatro»*).
- Colocación: nombre del buque (portaaviones/porta aviones, acorazado, crucero, submarino, destructor) + coordenada (prefiere la que sigue a «en»: *«crucero de tres en B4»* → B4) + orientación opcional.
- Respuestas cortas (`sí`, `no`…) solo valen como frase completa: *«impacto confirmado»* no confirma nada.
- En el [[Modo versus]] la voz no está disponible.

Ver [[Decisiones de diseño]] y [[Pruebas]].
