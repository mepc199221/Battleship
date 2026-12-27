import { resolver_entorno } from '../src/services/entorno_app.js';
import { crear_handler } from './_lib/handler.js';

/** Prueba de humo del despliegue: GET autenticado → `{ ok, user_id, entorno }`. */
export default crear_handler({
  metodos: ['GET'],
  async ejecutar(ctx) {
    const entorno = resolver_entorno({
      app_env: process.env.VITE_APP_ENV,
      vercel_env: process.env.VERCEL_ENV,
      rama: process.env.VERCEL_GIT_COMMIT_REF,
    });
    return { ok: true, user_id: ctx.user_id, entorno };
  },
});
