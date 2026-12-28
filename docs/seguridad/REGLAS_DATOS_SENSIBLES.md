# Regla: datos sensibles y transacciones

Regla del dueño del proyecto (2026-12-27), de cumplimiento obligatorio para todo código nuevo, humano o de agentes:

1. **El código no lleva identificadores ni datos sensibles de usuarios.** Ni en `src/`, `api/`, scripts, pruebas ni documentación: nada de ids de usuario, correos, saldos, números de transacción o de recarga escritos a mano. Las pruebas generan sus datos en cada ejecución y los borran. Las claves y los secretos viven solo en `.env` (ignorado por git) y en las variables de entorno del servidor.
2. **Las transacciones (saldo de Anclas, compras, recargas, pedidos) se guardan cifradas a nivel de campo** y solo el servidor puede abrirlas. El tráfico ya va por TLS y la base cifra el disco, pero eso no basta si alguien lee la tabla: el campo sensible va cifrado.
3. **Ni los registros de actividad ni los mensajes de error ni la telemetría** incluyen ids de usuario, correos, saldos ni datos de transacciones. Para correlacionar se usa un **seudónimo**, nunca el id real.
4. **Todo cambio es aditivo y no daña lo que ya existe:** salas, chat, ranking, historia y sesiones **no se cifran de nuevo ni se migran**. El cifrado se aplica solo a lo nuevo (artefactos, saldo, recargas).

## Cómo se cifra (módulo `api/_lib/cifrado/usuario.ts`)

| Pieza | Decisión | Por qué |
|---|---|---|
| Clave maestra | Variable de entorno `CIFRADO_MAESTRA` (base64, ≥ 32 bytes); rotación con `CIFRADO_MAESTRA_<n>` | El secreto real; si no está, no se cifra ni descifra. |
| Clave por usuario | HKDF-SHA-256(maestra, `versión|propósito|id del usuario`) | El id y los datos del usuario son **contexto**, no secreto: sin la maestra no se deriva la clave. |
| Cifrado | AES-256-GCM, nonce **aleatorio de 96 bits y único** en cada cifrado | Reutilizar un nonce rompe GCM: por eso el «vector» nunca se calcula con datos del usuario. |
| Vector de trazabilidad | `AAD = id|propósito|versión`: el registro queda atado a su usuario | Un registro copiado a otro usuario o a otro propósito no descifra. |
| Seudónimo | HMAC-SHA-256 con otra clave derivada (22 caracteres) | Correlaciona movimientos y registros sin exponer el id real. |
| Versionado | Campo `kv` en el paquete | Rotar la clave sin romper lo antiguo. |

API: `cifrar_para_usuario(user_id, proposito, datos)`, `descifrar_para_usuario(user_id, proposito, paquete)` y `seudonimo_usuario(user_id, proposito)`. Los errores son genéricos (`cifrado_invalido`, `cifrado_no_configurado`) y no incluyen datos.

## Qué NO cubre
- Quien controle **a la vez** la clave maestra y la base de datos puede descifrar todo. Por eso la maestra solo está en las variables de entorno del servidor y nunca en el repositorio ni en el cliente.
- No sustituye la autorización (RLS, validación en el servidor): cifrar no es controlar el acceso.
- Los datos del juego (disparos, salas, chat) no son transacciones y se tratan como hasta ahora.

## Gestión de la clave maestra
- **Generar:** 32 bytes aleatorios en base64 (`node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`), directamente en `.env` y en las variables de entorno de Vercel. Nunca pegarla en chats, tickets ni commits.
- **Rotar:** añadir `CIFRADO_MAESTRA_2` y desplegar; lo nuevo se cifra con la versión 2 y lo antiguo sigue abriéndose con la 1. Re-cifrar en segundo plano si se quiere retirar la 1.
- **Copia de seguridad:** guardarla en un gestor de secretos. Si se pierde, lo cifrado no se puede recuperar.
- **Hoy no se usa en producción:** el módulo y la clave se activan con los artefactos y las recargas.

## Cómo se comprueba
- `tests/unit/sin_datos_sensibles_en_codigo.spec.ts`: `src/` y `api/` sin UUID, correos ni registros con datos de usuario.
- `tests/unit/sin_secretos.spec.ts`: sin claves ni tokens en el repositorio.
- `tests/unit/cifrado_usuario.spec.ts`: ida y vuelta, nonce único, otro usuario/propósito/alteración no descifran, rotación, seudónimo.
