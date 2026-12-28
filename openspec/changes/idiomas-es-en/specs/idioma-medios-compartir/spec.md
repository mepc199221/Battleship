## ADDED Requirements

### Requirement: Clip y subtítulos por idioma
La portada SHALL reproducir `partida` y `reto_vertical` con narración, rótulos, subtítulos y póster en el idioma activo (`*.en.*` y `partida.en.vtt` para inglés) y SHALL usar el clip español, con aviso, si el archivo del idioma no existe. El vídeo no SHALL reproducirse solo.

#### Scenario: Portada en inglés
- **WHEN** el idioma es `en`
- **THEN** el vídeo usa `partida.en.mp4`/`.webm`, el póster EN y la pista `srcLang="en"`

#### Scenario: Cambio de idioma con el vídeo parado
- **WHEN** el jugador cambia de idioma
- **THEN** el vídeo carga la fuente del nuevo idioma sin reproducirse solo

#### Scenario: Archivo ausente
- **WHEN** no existe el clip del idioma
- **THEN** se usa el español y se muestra un aviso accesible

### Requirement: Texto de compartir por idioma
`mensaje_reto`, `mensaje_amistad` y el título de compartir SHALL salir en el idioma del remitente. Los enlaces de sala e invitación SHALL ir sin prefijo; el enlace de reto a la portada SHALL llevar el prefijo del idioma del remitente.

#### Scenario: Reto por WhatsApp en inglés
- **WHEN** el jugador en inglés pulsa «Challenge on WhatsApp»
- **THEN** el enlace `wa.me` lleva el mensaje inglés y la URL `…/en/`

#### Scenario: Invitación
- **WHEN** se copia el enlace de invitación
- **THEN** es `…/invitar/<código>` sin prefijo

### Requirement: Clips accesibles y verificables
Cada clip EN SHALL tener subtítulos (`.vtt`) y descripción textual en inglés, mantener la duración y estructura del original (±1 s) y pasar `scripts/qc_videos.mjs`.

#### Scenario: QC
- **WHEN** se ejecuta el control de calidad de vídeos sobre los clips EN
- **THEN** duración, audio y contenedores cumplen los mismos umbrales que los ES
