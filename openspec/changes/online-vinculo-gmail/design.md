## Contexto

Depende de `online-auth-perfil` (cuentas por usuario y clave, alta pública desactivada, `api/auth/*`). Contrato en `docs/online/CONTRATOS.md`.

## Decisiones

- **Vincular:** en el perfil, `supabase.auth.linkIdentity({ provider: 'google', options: { redirectTo } })` con la sesión actual; la vinculación manual se activa en la configuración de Auth. Al volver, el cliente refresca la sesión y muestra el Gmail enmascarado («m***@gmail.com»).
- **Entrar con Google:** `signInWithOAuth({ provider: 'google' })`. Con el alta pública desactivada, un Gmail no vinculado no crea cuenta: el retorno llega con error y el cliente muestra «Ese Gmail no está vinculado. Entra con tu usuario y clave y vincúlalo desde tu perfil». La tarea de prototipo comprueba este comportamiento; si Supabase creara la cuenta, el cliente detecta un usuario sin perfil y se bloquea el acceso y se elimina esa cuenta vacía desde el servidor.
- **Sin fusiones accidentales:** el correo de la cuenta es técnico, así que Supabase no vincula por correo coincidente.
- **Recuperar clave:** la persona entra con Google (misma cuenta) y pulsa «Establecer nueva clave». `POST /api/auth/set-password` exige que el `amr` del JWT indique un acceso con `oauth` en los últimos 10 minutos y aplica las mismas reglas de clave y límites; cierra las demás sesiones.
- **Desvincular:** `unlinkIdentity` solo si la cuenta tiene clave establecida (todas la tienen por el registro) y al menos otra forma de acceso.
- **Aviso:** el banner «Vincula tu Gmail para poder recuperar tu clave» se muestra mientras no haya identidad de Google.
- **Variables:** `GOOGLE_OAUTH_CLIENT_ID` y `GOOGLE_OAUTH_CLIENT_SECRET` se configuran en el panel de Supabase para QA y producción; no pasan por el cliente.

## Riesgos

- Consentimiento de Google en modo «pruebas»: solo entran usuarios de prueba agregados a mano; documentarlo.
- Si Supabase crea cuentas nuevas con OAuth aun con el alta pública cerrada, hace falta la contención del servidor descrita arriba.
- Un Gmail ya vinculado a otra cuenta no se puede vincular a una segunda: se muestra un error claro.

## Plan de migración

Sin migraciones de base de datos. Configuración de Supabase primero en QA.
