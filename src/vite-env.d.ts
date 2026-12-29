/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Identificador del build (lo inyecta vite.config.ts); coincide con `version.json` del servidor. */
  readonly VITE_BUILD_ID?: string;
  /** `on` activa el modo online (sin él la aplicación es el juego local). */
  readonly VITE_ONLINE?: string;
  readonly VITE_API_BASE_URL?: string;
  /** Origen https donde está publicada la web; la app nativa (APK) lo usa para detectar y abrir versiones nuevas. */
  readonly VITE_UPDATE_URL?: string;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_SENTRY_DSN?: string;
  readonly VITE_APP_ENV?: string;
  readonly VITE_COMMIT_SHA?: string;
  readonly VITE_TURNSTILE_SITE_KEY?: string;
}
