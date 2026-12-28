## ADDED Requirements

### Requirement: Pestaña Artefactos tras iniciar sesión
El cliente SHALL mostrar el acceso «Artefactos» (`online-menu-artifacts`) en el menú online y en la portada con sesión, con el saldo visible, y SHALL ocultarlo sin sesión.

#### Scenario: Con sesión
- **WHEN** inicia sesión
- **THEN** ve «Artefactos» y su saldo de Anclas

#### Scenario: Sin sesión
- **WHEN** juega sin cuenta
- **THEN** no hay tienda y el modo local funciona igual

### Requirement: Tienda, vista previa e inventario
La tienda SHALL ofrecer filtros por categoría, modo, rareza y «los que puedo pagar», tarjetas con nombre, rareza (texto e icono), precio y estado, vista previa 3D con la flota (con respaldo 2D sin WebGL), compra con confirmación del saldo resultante, inventario y equipar/desequipar.

#### Scenario: Comprar
- **WHEN** confirma una compra
- **THEN** el botón se deshabilita durante la petición, se anuncia el resultado en una región `aria-live` y el saldo se actualiza

#### Scenario: Respuesta perdida
- **WHEN** la red falla tras enviar la compra
- **THEN** el reintento reutiliza la `idem_key` y no cobra dos veces

#### Scenario: Estado vacío y error
- **WHEN** no tiene artículos o falla la carga
- **THEN** ve un mensaje claro con «Reintentar» cuando aplica

#### Scenario: Sesión caducada
- **WHEN** el servidor responde 401
- **THEN** ve «Inicia sesión de nuevo» sin pérdida de datos

### Requirement: «Mi equipo»
El cliente SHALL mostrar «Mi equipo» antes de zarpar en historia y antes de `ready` en salas `artefactos`, siempre con la opción «Sin artículos», respetando los límites del motor.

#### Scenario: Límite
- **WHEN** intenta equipar más de lo permitido
- **THEN** los controles se deshabilitan con la explicación

#### Scenario: Sala clásica
- **WHEN** la sala es `clasica`
- **THEN** no se muestra «Mi equipo»

### Requirement: Accesibilidad y móvil
La pestaña SHALL ser operable con teclado, tener foco visible, nombres accesibles con precio y rareza, contraste AA, objetivos ≥ 44 px, respetar `prefers-reduced-motion` y no desbordar a 390 px.

#### Scenario: Teclado y móvil
- **WHEN** se usa solo teclado o una pantalla de 390 px
- **THEN** se compra, equipa y cierra sin ratón ni desborde horizontal

#### Scenario: Sin errores
- **WHEN** se recorre la pestaña
- **THEN** no hay errores de consola ni violaciones de CSP
