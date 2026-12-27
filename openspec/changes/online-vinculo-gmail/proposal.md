## Why

Con acceso solo por usuario y clave, una clave olvidada no se puede recuperar porque la cuenta tiene un correo técnico sin buzón. Vincular el Gmail de la persona a su misma cuenta da recuperación y una segunda forma de entrar, sin perder amigos, ranking ni partidas. Es la segunda etapa: no bloquea el MVP.

## What Changes

- «Vincular Gmail» en el perfil: asocia una identidad de Google a la cuenta existente con `linkIdentity` (vinculación manual activada en Supabase).
- Entrar con usuario y clave o con Google llega siempre a la misma cuenta.
- Recuperación de clave: entrando con Google y fijando una clave nueva con reautenticación reciente.
- Si alguien entra con un Gmail no vinculado, se le explica y se le ofrece vincularlo desde su sesión; nunca se crea una cuenta duplicada.
- Aviso permanente mientras no haya Gmail vinculado.
- Desvincular Gmail, solo si la cuenta conserva una clave.

## Capabilities

### New Capabilities
- `vinculo-gmail`: vincular, usar y desvincular la identidad de Google de una cuenta.
- `recuperacion-clave`: restablecer la clave entrando con el Gmail vinculado.

### Modified Capabilities

## Impact

- Configuración de Supabase: proveedor Google activado y vinculación manual de identidades.
- Cliente: botón y estados en `ProfilePage`, botón «Entrar con Google» en `LoginPage`, pantalla de error «Gmail no vinculado».
- Función `api/auth/set-password.ts` (nueva clave sin la actual, solo tras entrada reciente con Google).
- Variables: ID y secreto de cliente OAuth de Google para QA y producción.
- **Requisito externo (solo esta etapa):** ID de cliente OAuth de Google, orígenes y redirecciones autorizados, y pantalla de consentimiento.
- Depende de `online-auth-perfil`.

### Seguridad y privacidad

- El correo de Google se guarda solo en `auth.identities`, nunca en `profiles` ni visible para otros; no llega a Sentry.
- Como el correo de la cuenta es técnico, Supabase no fusiona cuentas por correo coincidente, y con el alta pública desactivada un inicio con Google no vinculado no crea cuenta.
- El restablecimiento de clave exige haber entrado con Google en los últimos 10 minutos.

### Fuera de alcance

- Recuperación por correo con enlace y verificación de correos arbitrarios.
- Otros proveedores (Apple, Facebook, Microsoft).
- Cambiar el usuario o fusionar dos cuentas existentes.
