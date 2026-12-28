## ADDED Requirements

### Requirement: Diccionarios tipados con paridad comprobada
El sistema SHALL definir los textos de interfaz en `src/i18n/es.ts` y `src/i18n/en.ts` con claves `snake_case` (`<area>.<pantalla>.<elemento>`), de modo que la compilación (`tsc -b`) falle si una clave existe en un idioma y no en el otro, y una prueba unitaria compruebe también las claves de plural y los marcadores `{param}` de ambos idiomas.

#### Scenario: Falta una clave en inglés
- **WHEN** se añade una clave a `es.ts` sin añadirla a `en.ts`
- **THEN** `npm run typecheck` falla y la prueba de paridad también

#### Scenario: Marcadores distintos
- **WHEN** `es` usa `{casilla}` y `en` usa `{cell}` en la misma clave
- **THEN** la prueba de paridad falla

### Requirement: Sin texto en español en componentes
Los componentes, hooks y servicios SHALL obtener todo texto visible, hablado o accesible (`aria-label`, `title`, `alt`, `placeholder`) del diccionario. El motor (`src/engine/`) SHALL devolver ids, claves y parámetros, no frases.

#### Scenario: Registro de batalla
- **WHEN** el jugador hunde un buque y luego cambia de idioma
- **THEN** la entrada del registro se muestra en el idioma nuevo

#### Scenario: Revisión automática
- **WHEN** `scripts/i18n_check.mjs` encuentra un literal en español dentro de JSX o un `aria-label` fuera del diccionario
- **THEN** informa archivo y línea (aviso hasta cerrar la fase 2; error después)

### Requirement: Errores de la API solo por código
La API SHALL devolver errores `{ error: { code, … } }` con códigos estables y el cliente SHALL mostrar el texto de `error.<código>` en el idioma activo, con `error.desconocido` como respaldo. El cliente NO SHALL mostrar `error.message` del servidor. El servidor SHALL conservar `message` mientras puedan existir clientes en caché.

#### Scenario: Sala llena en inglés
- **WHEN** el servidor responde `room_full` y el idioma es `en`
- **THEN** se muestra el texto inglés de `error.room_full`

#### Scenario: Código desconocido
- **WHEN** el servidor responde un código sin clave
- **THEN** se muestra `error.desconocido` y no el `message`

#### Scenario: Espera en límite de ritmo
- **WHEN** el servidor responde `rate_limited` con `retry_after_s = 30`
- **THEN** el texto incluye «30 s» formateado según el idioma

### Requirement: Plurales y formatos por idioma
Los plurales SHALL resolverse con `Intl.PluralRules` (`_one`/`_other`); fechas, horas, números y porcentajes SHALL formatearse con `Intl` y el locale del idioma (`es-ES`, `en-US`).

#### Scenario: Plural en inglés
- **WHEN** quedan 1 y luego 3 disparos
- **THEN** el texto dice «1 shot left» y «3 shots left»

#### Scenario: Porcentaje
- **WHEN** la precisión es 32,5 %
- **THEN** se muestra «32,5 %» en español y «32.5%» en inglés

### Requirement: Orden de datos independiente del idioma
El orden que comparten cliente y servidor (campaña, progreso, ranking de apodos, amigos) SHALL NO depender del idioma activo. El orden de campaña vigente SHALL quedar congelado por una prueba con la lista completa de países (176 `name_en`); solo el orden puramente visual puede usar el idioma activo.

#### Scenario: Campaña idéntica
- **WHEN** se calcula `orden_campana()` con idioma `es` y con idioma `en`
- **THEN** ambas listas son idénticas y coinciden con la lista congelada

#### Scenario: Selector visual
- **WHEN** el selector de países se muestra en inglés
- **THEN** la lista visible va en orden alfabético inglés, pero los candados y el desbloqueo siguen el orden de campaña

#### Scenario: Servidor y cliente
- **WHEN** el servidor decide `country_locked` y el cliente pinta los candados
- **THEN** usan el mismo orden, sin importar el idioma del cliente

### Requirement: Moneda y artículos con nombre traducible
La moneda del juego SHALL tener nombre por clave con plural («Ancla»/«Anclas», «Anchor»/«Anchors») y símbolo ⚓ separado; los artículos SHALL tener id estable y nombre/descripción por clave. La base de datos y la API SHALL guardar ids y cantidades, nunca nombres traducidos.

#### Scenario: Saldo
- **WHEN** el saldo es 1 y luego 5
- **THEN** se muestra «1 Ancla ⚓»/«1 Anchor ⚓» y «5 Anclas ⚓»/«5 Anchors ⚓»

#### Scenario: Accesibilidad
- **WHEN** un lector de pantalla lee el saldo
- **THEN** lee el nombre de la moneda en el idioma activo, no el emoji

### Requirement: Nombres de países, buques y niveles
Los nombres de países SHALL obtenerse con `nombre_pais(país, idioma)`; los buques y los niveles (Recluta/Veterano/Élite) SHALL ir por clave. Los datos persistidos (`name_en` en progreso; `pais` heredado en `memoria.json`) NO SHALL cambiar de formato.

#### Scenario: Historia en inglés
- **WHEN** se conquista Alemania con interfaz en inglés
- **THEN** el mensaje dice «Germany conquered» y se guarda `country = "Germany"`

#### Scenario: Memoria heredada
- **WHEN** `memoria.json` tiene `pais: "Alemania"`
- **THEN** la bitácora lo muestra como «Germany» en inglés sin modificar el archivo
