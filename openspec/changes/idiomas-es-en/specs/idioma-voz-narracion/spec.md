## ADDED Requirements

### Requirement: Idioma de reconocimiento por idioma de interfaz
El control por voz SHALL usar `es-419` con interfaz en español y `en-US` con interfaz en inglés. Cambiar de idioma con el micrófono activo SHALL detener y reiniciar el reconocimiento con el idioma nuevo.

#### Scenario: Cambio con micrófono activo
- **WHEN** el micrófono está activo y el jugador cambia a inglés
- **THEN** el reconocimiento se reinicia con `en-US` y el botón sigue con `aria-pressed="true"`

### Requirement: Gramática de órdenes por idioma
El analizador de órdenes (batalla, colocación y modo historia) SHALL recibir una gramática por idioma (verbos, números, columnas A–J, buques, orientaciones, confirmaciones, carriles, pausa) con la misma lógica de interpretación, y SHALL aceptar el alfabeto fonético internacional y errores típicos del reconocedor en inglés.

#### Scenario: Disparo en inglés
- **WHEN** el reconocedor devuelve «fire at bravo five»
- **THEN** se interpreta un disparo a B5

#### Scenario: Homófonos
- **WHEN** devuelve «fire at charlie to»
- **THEN** se interpreta un disparo a C2

#### Scenario: Colocación en inglés
- **WHEN** devuelve «place the destroyer at D 4 vertical»
- **THEN** se interpreta colocar el destructor en D4, vertical

#### Scenario: Confirmación estricta
- **WHEN** devuelve «hit confirmed»
- **THEN** no cuenta como «yes»

#### Scenario: Historia en inglés
- **WHEN** devuelve «fire at the missile» o «move left»
- **THEN** se interpretan como disparar al misil más próximo y cambiar a carril izquierdo

#### Scenario: Español intacto
- **WHEN** se ejecutan las pruebas del analizador en español
- **THEN** pasan todas sin cambios

### Requirement: Países por voz en ambos idiomas
La selección de país por voz SHALL aceptar `name_en` y `aliases_en` con interfaz en inglés y `name_es` y `aliases_es` con interfaz en español.

#### Scenario: País en inglés
- **WHEN** devuelve «target Germany»
- **THEN** se selecciona Germany

### Requirement: Narrador con voces del idioma
El modo narrativo SHALL usar solo voces del idioma activo (`es*` o `en*`), ordenadas por calidad y acento (`en`: `en-US`, `en-GB`, `en-AU`, `en-CA`…), con la voz preferida y el silencio guardados por idioma. Si no hay voces del idioma, el modo narrativo SHALL declararse no disponible.

#### Scenario: Voces en inglés
- **WHEN** el idioma es `en` y el navegador tiene voces `en-US` y `es-MX`
- **THEN** la lista solo ofrece la `en-US`

#### Scenario: Cambio de idioma
- **WHEN** el jugador cambia de `es` a `en`
- **THEN** la narración posterior usa una voz inglesa y la voz española guardada no se pierde

#### Scenario: Sin voces
- **WHEN** no hay voces `en*`
- **THEN** el interruptor muestra «no disponible» y no se intenta hablar

### Requirement: Ayuda de órdenes traducida
La ayuda de órdenes (`VoiceHelp`) SHALL mostrar ejemplos válidos del idioma activo, que el analizador de ese idioma interprete.

#### Scenario: Ejemplos válidos
- **WHEN** se recorren los ejemplos de la ayuda en cada idioma
- **THEN** cada ejemplo se interpreta como la orden que describe
