## ADDED Requirements

### Requirement: Resolución del idioma
El sistema SHALL resolver el idioma activo (`es` o `en`) en este orden: prefijo de ruta válido (`/es`, `/en`), `battleship.idioma` guardado, `navigator.language` (`es*` → `es`, `en*` → `en`) y, si nada coincide, `es`. Un valor guardado o un prefijo fuera de la lista cerrada SHALL ignorarse.

#### Scenario: Primera visita con navegador en inglés
- **WHEN** alguien abre `/` sin `battleship.idioma` y su navegador es `en-GB`
- **THEN** la interfaz sale en inglés y no se escribe nada en `localStorage`

#### Scenario: Navegador en otro idioma
- **WHEN** el navegador es `fr-FR` y no hay idioma guardado
- **THEN** la interfaz sale en español

#### Scenario: Idioma guardado gana al navegador
- **WHEN** `battleship.idioma` es `es` y el navegador es `en-US`, en una ruta sin prefijo
- **THEN** la interfaz sale en español

#### Scenario: Prefijo explícito gana al guardado
- **WHEN** `battleship.idioma` es `es` y se abre `/en/`
- **THEN** la interfaz sale en inglés en esa visita y `battleship.idioma` sigue siendo `es`

#### Scenario: Valor inválido
- **WHEN** `battleship.idioma` vale `fr` o JSON roto
- **THEN** se ignora y se resuelve por navegador

### Requirement: Selector de idioma sin sesión
El sistema SHALL mostrar un selector `ES | EN` en la portada y una copia en ajustes y perfil, accesible sin iniciar sesión, con `aria-pressed` y la etiqueta de cada opción en su propio idioma. Elegir un idioma SHALL guardarlo en `battleship.idioma` y actualizar `<html lang>` y `<title>` sin recargar.

#### Scenario: Cambiar desde la portada
- **WHEN** el jugador sin sesión pulsa «EN»
- **THEN** la portada se muestra en inglés, `battleship.idioma` vale `en` y `<html lang>` vale `en`

#### Scenario: Persistencia
- **WHEN** el jugador recarga la página tras elegir inglés
- **THEN** sigue en inglés

### Requirement: Independencia de la sesión y de los ajustes
El idioma SHALL ser independiente de `ba_online_session` y de los demás ajustes (música, narración, voz, arsenal, tutorial). Iniciar o cerrar sesión, borrar la cuenta o cambiar un ajuste NO SHALL modificar `battleship.idioma`, y cambiar el idioma NO SHALL modificar la sesión ni los demás ajustes.

#### Scenario: Cerrar sesión
- **WHEN** el jugador con idioma `en` cierra sesión
- **THEN** `battleship.idioma` sigue siendo `en` y la interfaz no cambia de idioma

#### Scenario: Cambiar idioma con sesión
- **WHEN** el jugador con sesión cambia de `es` a `en`
- **THEN** la sesión sigue activa, no hay peticiones al servidor y los demás ajustes no cambian

### Requirement: Cambio de idioma sin perder estado
El sistema SHALL permitir cambiar de idioma durante una partida contra la computadora, una sala online o una ruta de historia sin reiniciar el estado de juego, sin recargar la página y sin salir de la sala.

#### Scenario: A mitad de batalla
- **WHEN** hay una partida en curso con 3 disparos hechos y el jugador cambia a inglés
- **THEN** el tablero y los disparos se conservan y el registro de batalla se muestra en inglés

#### Scenario: Sala online
- **WHEN** un jugador cambia de idioma en una sala con rival
- **THEN** la sala, el turno y el temporizador siguen igual y el rival no recibe ningún evento de idioma

### Requirement: Privacidad del idioma
El idioma elegido SHALL guardarse solo en el navegador. El cliente NO SHALL enviarlo en peticiones a la API, en cabeceras personalizadas ni a Sentry, salvo la preferencia de cuenta opcional (fase 5).

#### Scenario: Peticiones tras cambiar de idioma
- **WHEN** el jugador cambia de idioma y juega una partida online
- **THEN** ninguna petición a `/api/*` incluye el idioma

### Requirement: Preferencia opcional en la cuenta (fase 5)
Cuando exista, la preferencia de cuenta SHALL aplicarse solo si no hay elección local y NUNCA sobrescribir `battleship.idioma`.

#### Scenario: Dispositivo nuevo
- **WHEN** el usuario con preferencia `en` inicia sesión en un dispositivo sin `battleship.idioma`
- **THEN** se ofrece inglés sin escribir la clave local hasta que elija

#### Scenario: Conflicto
- **WHEN** el usuario tiene `battleship.idioma = es` y preferencia de cuenta `en`
- **THEN** la interfaz sigue en español
