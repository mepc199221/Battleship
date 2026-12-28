## ADDED Requirements

### Requirement: Equipo declarado en `inicio`
El sistema SHALL aceptar en `POST /api/historia/inicio` un `equipo` opcional de consumibles y poderes aplicables a historia, validar posesión y límites (≤ 4 unidades, ≤ 2 por id, un poder elemental de cada tipo), descontarlos en la misma transacción que crea la partida y responder igual que hoy si no hay equipo.

#### Scenario: Inicio con equipo
- **WHEN** inicia una ruta con 2 Reparación y 1 Radio que posee
- **THEN** su inventario baja en esas unidades y `story_run_items` lo registra

#### Scenario: Equipo que no posee
- **WHEN** declara un artículo que no tiene
- **THEN** responde 403 `not_owned` y no se crea partida

#### Scenario: Equipo fuera de límites
- **WHEN** declara más de 4 unidades
- **THEN** responde 422 `loadout_invalid`

#### Scenario: Sin equipo
- **WHEN** inicia sin `equipo`
- **THEN** el comportamiento y la respuesta son los de `story-progress`

### Requirement: Usos validados por reejecución
El sistema SHALL aceptar `usos` en `fin` y reejecutar la simulación con ellos; un uso sin existencias, fuera de enfriamiento, repetido de un poder de un solo uso o con tiempos no crecientes SHALL dejar la partida `invalida`.

#### Scenario: Uso legítimo
- **WHEN** el cliente envía un uso de Radio permitido
- **THEN** el servidor aplica el efecto determinista y el resultado coincide con el del cliente

#### Scenario: Uso inventado
- **WHEN** envía usos de un artículo no declarado
- **THEN** responde 422 `invalid_run` y no devuelve el equipo

#### Scenario: Más usos que unidades
- **WHEN** envía 3 usos de Reparación habiendo declarado 2
- **THEN** responde 422 `invalid_run`

#### Scenario: Puntuación intacta
- **WHEN** se usan artículos
- **THEN** las estrellas y la puntuación se calculan con las mismas reglas, sin penalización

### Requirement: Devolución de lo no usado
El sistema SHALL devolver los consumibles declarados y no usados al cerrar como completada o derrota, al cierre voluntario y al invalidar una partida abierta, pero no cuando `fin` se rechaza por trampa.

#### Scenario: Ruta completada con sobrantes
- **WHEN** declara 2 Radio y usa 1
- **THEN** recupera 1 y `qty_used = 1`

#### Scenario: Doble cierre
- **WHEN** se reintenta `fin` o la devolución
- **THEN** no se devuelve dos veces (`inventory_log` único)

### Requirement: Coherencia con los recogibles de la ruta
Los objetos Radio y Reparación comprados SHALL comportarse igual que los recogibles de la ruta (mismos ids, efectos y constantes del motor); los recogibles no se compran ni pasan al inventario.

#### Scenario: Recogible en ruta
- **WHEN** el barco recoge una Reparación de la ruta
- **THEN** se aplica el efecto de la Fase 0 y el inventario no cambia

### Requirement: Poderes elementales (Fase 2)
El sistema SHALL implementar fuego, hielo, rayo y corrosión como funciones puras de `src/engine/artefactos/elementos.ts` con los números del diseño, sin aleatoriedad fuera de la semilla.

#### Scenario: Corrosión sobre jefe
- **WHEN** se aplica Corrosión al jefe
- **THEN** pierde como máximo 2 de vida por la corrosión

#### Scenario: Determinismo
- **WHEN** se simula dos veces la misma entrada con el mismo poder
- **THEN** el resultado es idéntico

### Requirement: Recompensa de historia
El sistema SHALL acreditar Anclas al cerrar una ruta completada dentro de `historia_registrar_fin` (conquista 100 + 50 × nivel, estrellas nuevas 30 c/u, repetición con tope de 150 al día) y SHALL informarlo en `fin.anclas`.

#### Scenario: Primera conquista de nivel 3
- **WHEN** completa por primera vez un país de nivel 3
- **THEN** recibe 250 y la respuesta lo muestra
