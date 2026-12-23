## Why

Para jugar online, guardar ranking y agregar amigos cada persona necesita una identidad persistente. Google es la vía más simple para un MVP: no se gestionan contraseñas y el login lo resuelve Supabase Auth.

## What Changes

- Botón «Iniciar sesión con Google» (Supabase Auth) y cierre de sesión.
- Tabla `profiles` con RLS: apodo único de 3 a 14 caracteres, `friend_code` único y semilla del general.
- Creación automática del perfil en el primer login y pantalla para elegir el apodo.
- Edición del apodo y de la semilla del general.
- Borrado de cuenta y de todos sus datos desde el perfil.
- El juego local (computadora y versus local) sigue funcionando sin cuenta.

## Capabilities

### New Capabilities
- `login-google`: iniciar y cerrar sesión con una cuenta de Google y mantener la sesión.
- `perfil-jugador`: perfil público con apodo y código de amigo, edición y borrado de cuenta.

### Modified Capabilities

## Impact

- Migración `0002_profiles.sql`, políticas RLS y trigger de alta de perfil.
- Cliente: `src/services/auth.ts`, hook `use_session`, pantallas `LoginPage`, `ProfilePage` y botón de cuenta en la cabecera.
- Función `api/cuenta/borrar.ts` (borrado con clave de servicio).
- Dependencias de Supabase de `online-fundacion`.
- Requisito externo: ID de cliente OAuth de Google para QA y producción, con orígenes y redirecciones autorizados.

### Seguridad y privacidad

- Se guardan solo id de Google (vía Supabase), correo (en `auth.users`, nunca en `profiles`), nombre público elegido por la persona y avatar generado por semilla.
- El correo no se expone a otros jugadores ni a Sentry; solo el id interno.
- RLS: cualquiera autenticado puede leer `nickname`, `friend_code` y `general_seed` de otros perfiles; solo el propietario puede modificar el suyo; nadie puede insertar perfiles ajenos.
- El borrado elimina `auth.users` y, por cascada, perfil, amistades y mensajes del usuario.

### Fuera de alcance

- Otros proveedores de login (correo/contraseña, Apple, Facebook).
- Fotos de perfil subidas por el usuario.
- Verificación de edad y consentimiento parental.
- Recuperación de cuentas eliminadas.
