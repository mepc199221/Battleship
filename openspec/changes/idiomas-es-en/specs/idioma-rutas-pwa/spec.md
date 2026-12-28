## ADDED Requirements

### Requirement: Rutas con prefijo de idioma
El sistema SHALL servir la aplicación en `/es`, `/en`, `/es/sala/<código>`, `/en/sala/<código>`, `/es/invitar/<código>` y `/en/invitar/<código>` reescribiendo a `index.html` (una sola compilación), y SHALL seguir sirviendo `/`, `/sala/<código>` e `/invitar/<código>` sin prefijo. `/spa` y `/eng` SHALL redirigir a `/es` y `/en`.

#### Scenario: Enlace con prefijo
- **WHEN** se abre `/en/sala/ABC123`
- **THEN** la app entra en la sala ABC123 con interfaz en inglés

#### Scenario: Enlace antiguo sin prefijo
- **WHEN** se abre `/sala/ABC123` con `battleship.idioma = en`
- **THEN** entra en la sala en inglés y la URL no cambia

#### Scenario: Prefijo no válido
- **WHEN** se abre `/fr/`
- **THEN** no se reescribe a `index.html` y se trata como ruta inexistente

### Requirement: Recursos a prueba de prefijo
Todo recurso referenciado desde `index.html` o desde componentes (manifest, iconos, `favicon.svg`, `demo/*`, clips y subtítulos) SHALL resolverse con `BASE_URL`, nunca con rutas relativas al documento, de modo que carguen desde `/`, `/en/`, `/sala/X` y `/en/sala/X`.

#### Scenario: Manifest bajo prefijo
- **WHEN** se abre `/en/`
- **THEN** la petición del manifest va a `/manifest.webmanifest` y devuelve JSON (no HTML)

#### Scenario: Ningún recurso devuelve HTML
- **WHEN** se carga cualquier ruta con prefijo
- **THEN** ninguna petición de imagen, vídeo, script o manifest recibe `text/html`

### Requirement: Metadatos por idioma
El sistema SHALL fijar `<html lang>`, `<title>` y `<meta name="description">` según el idioma activo, y en la fase 4 servir cáscaras estáticas `/es/index.html` y `/en/index.html` con `canonical`, `hreflang` (`es`, `en`, `x-default`) y `og:*` propios, generadas en el build (sin segunda compilación).

#### Scenario: Título en inglés
- **WHEN** se carga `/en/`
- **THEN** `<html lang="en">` y el título está en inglés

#### Scenario: hreflang
- **WHEN** se inspecciona `/es/index.html` tras el build de la fase 4
- **THEN** contiene `hreflang="es"`, `hreflang="en"` y `hreflang="x-default"` apuntando a rutas absolutas

### Requirement: Manifest único
El sistema SHALL mantener un solo `manifest.webmanifest` con `id` y `start_url` sin prefijo, de modo que exista una única identidad instalable.

#### Scenario: Instalación desde /en/
- **WHEN** se instala la PWA desde `/en/`
- **THEN** la instalación usa el mismo `id` que la instalada desde `/es/` y al abrirla resuelve el idioma guardado

### Requirement: Actualización y caché iguales en ambos idiomas
El service worker, `version.json` y el aviso de versión nueva SHALL funcionar igual con cualquier prefijo: una versión nueva publicada se detecta al abrir, al volver a la pestaña y cada 10 minutos; la caché de la versión anterior se descarta; la página no se recarga sola. `sw.js` y `version.json` SHALL permanecer en la raíz con `Cache-Control: no-cache, no-store, must-revalidate`.

#### Scenario: Aviso en inglés
- **WHEN** hay una versión nueva con la página abierta en `/en/`
- **THEN** aparece el aviso en inglés y «Update» carga la versión nueva sin perder el idioma

#### Scenario: Aviso en español
- **WHEN** ocurre lo mismo en `/es/`
- **THEN** aparece el aviso en español con el mismo comportamiento

#### Scenario: Sin conexión
- **WHEN** el jugador abre `/en/` sin conexión tras haber visitado la app
- **THEN** se sirve el shell guardado y la interfaz sale en inglés

#### Scenario: Caché antigua
- **WHEN** el nuevo service worker toma el control
- **THEN** las cachés `batalla-naval-*` de la versión anterior se eliminan

### Requirement: Plataformas sin servidor
En Electron (`file://`), Capacitor y compilaciones con `base: './'` el sistema SHALL NO usar prefijos de ruta y SHALL resolver el idioma solo por estado (`battleship.idioma`, luego `navigator.language`).

#### Scenario: Electron
- **WHEN** la app se abre desde `file://…/dist/index.html` con el sistema en inglés y sin idioma guardado
- **THEN** la interfaz sale en inglés y la URL no cambia al cambiar de idioma

### Requirement: Seguridad de cabeceras
Las rutas con prefijo SHALL recibir las mismas cabeceras que las demás (CSP, COOP, HSTS, `X-Frame-Options`) sin ampliar la CSP.

#### Scenario: CSP en /en/
- **WHEN** se piden las cabeceras de `/en/`
- **THEN** la CSP es idéntica a la de `/`
