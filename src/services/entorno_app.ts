/** Entorno de despliegue del modo online. `local` = sin Vercel (desarrollo, pruebas, escritorio). */
export type entorno_app = 'qa' | 'production' | 'local';

export interface origen_entorno {
  /** Valor explícito (`VITE_APP_ENV`): gana si es válido. */
  app_env?: string;
  /** `VERCEL_ENV`: `production`, `preview` o `development`. */
  vercel_env?: string;
  /** Rama del commit (`VERCEL_GIT_COMMIT_REF`). */
  rama?: string;
}

/** main = producción; main-online y previews de online/<tema> = qa; sin Vercel = local. */
export function resolver_entorno(origen: origen_entorno): entorno_app {
  const { app_env, vercel_env, rama } = origen;
  if (app_env === 'qa' || app_env === 'production') return app_env;
  if (vercel_env === 'production') return 'production';
  if (vercel_env === 'preview') return rama === 'main' ? 'production' : 'qa';
  return 'local';
}
