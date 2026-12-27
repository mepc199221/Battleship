# Análisis de seguridad del modo online (datos de los usuarios)

Fecha: 2026-12-27. Entorno probado: URL pública de producción (sin cabecera de acceso) y el proyecto de Supabase `battleship`.
Las pruebas están en `scripts/qa_real/` (`fase_seguridad.mjs`, `fase_clave.mjs`, `fase_registro.mjs`, `analisis_db.mjs`).

## Qué datos se guardan
| Dato | Dónde | Protección |
|---|---|---|
| Clave | `auth.users.encrypted_password` | Hash bcrypt con sal propia por cuenta. Nunca se guarda ni se registra en claro; ninguna tabla pública tiene columnas de clave. |
| Identidad | uuid de `auth.users` (generado al registrarse) | El perfil público (`profiles`) se enlaza por ese uuid. No hay correo real: se usa un correo técnico interno. |
| IP | Contadores de intentos | Solo el hash con sal (`AUTH_IP_SALT`), nunca la IP en claro. |
| Partidas, chat, amigos | Tablas con RLS | Cada persona solo lee lo suyo; el tablero rival no sale del servidor. |
| Modo historia (`story_runs`, `story_progress`; migración 0010, pendiente de aplicar) | Tablas con RLS de solo lectura propia | Escribe solo el servidor (service_role) tras reejecutar la simulación; `anon` sin acceso; borrado en cascada con la cuenta. La semilla solo se entrega en `inicio`. Riesgo residual: un bot puede disparar con precisión (no afecta a otros jugadores). |

La clave no se «cifra con el uuid»: se **hashea** (una vía) y el backend compara el hash con lo que llega. El uuid no es secreto, así que no sirve como llave; la sal aleatoria de bcrypt sí protege.

## Verificado y correcto
- Tránsito: http→https, HSTS con `includeSubDomains`, TLS 1.2/1.3 (1.0 y 1.1 rechazados), `no-store` en la API, la clave solo viaja por POST al propio dominio.
- Almacenamiento: hash bcrypt, hashes distintos para claves iguales, la clave no aparece en ninguna tabla, metadato ni respuesta.
- Backend: la validación de la clave se repite siempre en el servidor (corta, común, igual al usuario, tipos inválidos, más de 72 bytes). Mismo mensaje para «usuario inexistente» y «clave incorrecta».
- Sesión: tokens falsificados (alg none, HS256, firma cambiada), suplantación por cuerpo o cabecera, acceso a datos o canales de otros usuarios: todo rechazado.
- Exposición: sin `.env`, `.git`, código fuente ni mapas de código en el sitio; ningún secreto en el código del navegador (la clave `anon` es pública por diseño).
- CORS: la API no admite orígenes ajenos.
- Supabase: registro público cerrado, sin usuarios anónimos, rotación de refresh tokens activa, Realtime solo con canales privados.

## Hallazgos y estado
| # | Hallazgo | Riesgo | Estado |
|---|---|---|---|
| 1 | La validación de la clave contaba caracteres, no bytes; bcrypt solo usa 72 bytes (con emojis una clave larga se truncaba) | Medio | Corregido (servidor y navegador) |
| 2 | Sin Content-Security-Policy: un XSS podría leer los tokens del `localStorage` | Medio | Corregido (`vercel.json`) |
| 3 | `rls_auto_enable()` ejecutable por `anon` y `authenticated` | Bajo | Corregido (migración 0009) |
| 4 | `site_url` de Supabase apuntaba a `localhost` | Bajo | Corregido |
| 5 | `ANTIBOT_REGISTRO=off` en producción: el registro solo está protegido por el tope de 5 cuentas por IP y hora | **Medio** | **Abierto**: configurar Cloudflare Turnstile y retirar la variable |
| 6 | Un atacante puede bloquear unos minutos a una víctima fallando su clave a propósito (límite por usuario) | Medio | Abierto (aceptado: limitar por IP y usuario por separado o añadir CAPTCHA) |
| 7 | El access token de una sesión revocada vale hasta 1 h (JWT sin estado) | Bajo | Abierto (acortar `jwt_exp` o lista de revocación en acciones sensibles) |
| 8 | Los tokens se guardan en `localStorage` | Bajo con CSP | Aceptado; cookies `HttpOnly` requeriría rediseñar la sesión |
| 9 | `d3-color` (ReDoS, dependencia indirecta de `react-simple-maps`) | Bajo: el mapa solo usa colores fijos | Aceptado; la corrección exige un cambio incompatible |
| 10 | Alertas del asesor: `friends_ranking` es `SECURITY DEFINER`; funciones de usuario ejecutables por `authenticated` | Informativo | Aceptado: la vista solo se concede a `authenticated` y filtra por `auth.uid()` (tú y tus amigos); cada función usa `auth.uid()` para identificar a quien llama |
| 11 | No hay protección contra contraseñas filtradas (requiere plan Pro de Supabase) | Bajo | Abierto |
| 12 | Las sesiones no caducan por inactividad (`sessions_inactivity_timeout = 0`) | Bajo | Abierto (opcional, plan Pro) |

## Antes de abrirlo a más gente
1. Cuenta de Cloudflare Turnstile → `TURNSTILE_SECRET_KEY` y clave del sitio; retirar `ANTIBOT_REGISTRO`.
2. Rotar la contraseña de la base de datos y los tokens de Supabase y Vercel que se compartieron en el chat; eliminar el secreto de bypass de Vercel.
3. Proyecto de Supabase de producción separado del de pruebas.
