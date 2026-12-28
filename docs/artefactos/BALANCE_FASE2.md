# Balance de la Fase 2 · poderes elementales y Escudo

Reproducible: `node scripts/balance_poderes.mjs [semillas] [nivel]` (bot determinista `bot_jugar` + `bot_usar_equipo` de `src/engine/historia/bot.ts`; semillas `1000 + k·7919`). La prueba `tests/unit/historia_poderes.spec.ts` (bloque «balance») verifica los criterios de abajo con 200 semillas en cada ejecución.

## Reglas implementadas (números de `design.md` §3)
| Artículo | Motor | Efecto |
|---|---|---|
| Escudo (`escudo`, 250) | `escudo` | Tras usarlo absorbe los próximos 2 impactos al casco (sin límite de tiempo). 1 por ruta |
| Munición incendiaria (`poder_fuego`, 400) | `fuego` | 12 s activa; cada disparo que acierta quema al objetivo 1/s durante 3 s; no se acumula (refresca); jefe incluido. 1 por ruta |
| Ola de hielo (`poder_hielo`, 400) | `hielo` | 6 s con todo lo visible (también el jefe y su cadencia de misiles) al 50 %; no frena los misiles del jefe que ya volaban al usarlo. 1 por ruta |
| Rayo (`poder_rayo`, 900) | `rayo` | 5 de daño al objetivo más cercano al cursor y cadena a los 2 siguientes (cada uno el más cercano al anterior) con 2; el jefe nunca recibe más de 5. 1 por ruta |
| Corrosión (`poder_corrosion`, 400) | `corrosion` | El objetivo más cercano al cursor pierde 1 cada 2 s hasta 4 (jefe: 2); no se acumula. 1 por ruta |

Decisiones propias (no estaban en la propuesta): enfriamiento común de **3 s** entre poderes elementales; el Escudo no entra en él; un poder sin objetivo (Rayo/Corrosión con pantalla vacía) no se consume; los daños de efecto (rayo, quemadura, corrosión) dan los puntos del obstáculo pero **no cuentan como disparo ni acierto** (la precisión y las estrellas se calculan igual); las cajas no se frenan con el hielo.

Límites de equipo por ruta: ≤ 4 unidades en total, ≤ 2 de Reparación y de Radio, **1** de Escudo y de cada poder, y **como máximo 2 de entre Escudo y poderes** (`max_poderes_ruta`). Máximo de usos aceptados por `fin`: 6.

## Resultados (nivel 3, 300 semillas; bot)
| Equipo | Gana % | 3 estrellas % | Casco medio | Duración media (s) | Puntos medios | Puntos máx. |
|---|---|---|---|---|---|---|
| sin equipo | 98,0 | 64,3 | 4,28 | 91,7 | 1297 | 1465 |
| Escudo | 100,0 | 88,7 | 4,83 | 91,7 | 1363 | 1465 |
| Reparación ×2 (Fase 1) | 100,0 | 77,3 | 4,77 | 91,7 | 1357 | 1465 |
| Radio ×2 (Fase 1) | 100,0 | 75,3 | 4,56 | 91,1 | 1340 | 1480 |
| Fuego | 98,0 | 65,7 | 4,32 | 84,8 | 1247 | 1420 |
| Hielo | 99,0 | 76,3 | 4,58 | 92,2 | 1345 | 1495 |
| Rayo | 99,3 | 75,0 | 4,55 | 90,9 | 1335 | 1480 |
| Corrosión | 98,7 | 69,3 | 4,38 | 91,5 | 1314 | 1465 |
| Hielo + Rayo | 99,7 | 88,0 | 4,81 | 91,4 | 1373 | 1465 |
| Escudo + Hielo | 100,0 | 95,7 | 4,92 | 92,2 | 1385 | 1495 |
| Escudo + Hielo + Rep ×2 | 100,0 | 97,0 | 4,97 | 92,2 | 1389 | 1495 |
| Escudo + Rayo + Rep ×2 | 100,0 | 96,0 | 4,96 | 90,9 | 1379 | 1480 |
| Rayo + Fuego + Radio ×2 | 100,0 | 85,7 | 4,78 | 83,6 | 1308 | 1410 |
| *(no permitido)* 4 poderes | 100,0 | 94,0 | 4,90 | 84,4 | 1329 | 1445 |
| *(no permitido)* Escudo + 3 poderes | 100,0 | 99,0 | 4,98 | 84,6 | 1337 | 1440 |

Nivel 1 y 2: el bot ya gana el 100 % con 3 estrellas sin equipo, así que no discriminan (la curva se mide en el nivel 3).

## Lectura y criterios
- **Victoria:** ningún artículo sube la victoria más de 2 puntos (criterio de la tarea 2.5: ≤ 25 pp) ni la baja. El nivel 3 sin equipo sigue exigente (98 % victorias, 64 % con 3 estrellas) y el contraste de la Fase 1 (`historia_recompensas.spec.ts`: 90 % < victorias < 99,5 %, 3 estrellas < 80 %) no cambia.
- **Estrellas:** el Escudo es el más fuerte para las 3 estrellas (+24 pp con una unidad, porque no tiene el tope de 5 de casco de la Reparación). Una sola unidad nunca da más de +30 pp ni pasa del 95 %; los cócteles de 2 poderes + Reparación llegan al 92–97 %: es el techo que permiten los límites (con 4 poderes sería 94–99 %, de ahí `max_poderes_ruta = 2`).
- **Puntos:** la puntuación máxima con cualquier equipo permitido es ≤ 1,02 × la del bot sin equipo (1495 frente a 1465): los poderes no inflan el ranking, solo evitan perder casco o tiempo.
- **Duración:** solo el Fuego acorta la ruta (≈ 7 s menos, el jefe cae antes); el resto no cambia el tiempo simulado, así que la comprobación anti-trampa (tiempo real ≥ 80 % del simulado) sigue siendo válida.
- **Valor por Ancla:** Corrosión es el más débil (4 de daño en 8 s: +5 pp de 3 estrellas por 400 ⚓) y Fuego casi no mejora la victoria (acorta el jefe). Rayo (900 ⚓, épico) rinde como Hielo (400 ⚓). **Recomendación al dueño** (no aplicada, los precios de la propuesta se respetan): bajar Corrosión a ≈ 250 o subir su daño total a 6; revisar Rayo a ≈ 600 tras ver datos reales. Los precios son datos de `item_catalog`, se cambian sin tocar código.
- **Economía:** repetir una ruta de nivel 3 paga como máximo 20 + 30 + 30 = 80 ⚓ y conquistarla la primera vez 250 + 90; una sola unidad de poder cuesta 250–900 ⚓ y se gasta si se usa. Usar poderes en cada ruta es un sumidero neto, no una granja (prueba incluida). Lo no usado se devuelve.

## Qué no cubre
El bot no es un jugador humano: un humano pierde más rutas que el bot (98 %), así que el efecto real en victorias será mayor; hay que medirlo con datos reales (métricas de la propuesta §8) antes de tocar números. No se ha medido latencia en Vercel; la reejecución en el motor tarda unos ms por ruta (la suite ejecuta cientos de rutas completas en segundos).
