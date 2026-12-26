import { is_test_mode } from './test_mode';
import { limpiar_evento } from './sentry_privacidad';
import { resolver_entorno } from './entorno_app';

export interface condiciones_sentry {
  dsn?: string;
  /** `import.meta.env.DEV`. */
  desarrollo: boolean;
  test_mode: boolean;
  /** `navigator.webdriver`: true bajo Playwright/Selenium. */
  automatizado: boolean;
}

/** Sentry solo arranca con DSN, fuera de desarrollo, fuera de test mode y sin navegador automatizado. */
export function debe_iniciar_sentry(c: condiciones_sentry): boolean {
  return Boolean(c.dsn) && !c.desarrollo && !c.test_mode && !c.automatizado;
}

type modulo_sentry = typeof import('@sentry/react');
let modulo: modulo_sentry | null = null;
let id_pendiente: string | null = null;

/** Inicia Sentry si corresponde. Carga el SDK bajo demanda: sin DSN no entra en el camino del juego local. */
export async function iniciar_sentry(): Promise<boolean> {
  const env = import.meta.env ?? {};
  const condiciones: condiciones_sentry = {
    dsn: env.VITE_SENTRY_DSN,
    desarrollo: Boolean(env.DEV),
    test_mode: is_test_mode(),
    automatizado: typeof navigator !== 'undefined' && navigator.webdriver === true,
  };
  if (!debe_iniciar_sentry(condiciones)) return false;
  try {
    const Sentry = await import('@sentry/react');
    Sentry.init({
      dsn: condiciones.dsn,
      environment: resolver_entorno({ app_env: env.VITE_APP_ENV }) === 'local' ? 'qa' : resolver_entorno({ app_env: env.VITE_APP_ENV }),
      release: env.VITE_COMMIT_SHA || undefined,
      integrations: [Sentry.browserTracingIntegration()],
      tracesSampleRate: 0.2,
      tracePropagationTargets: [/^\/api\//, window.location.origin + '/api/'],
      beforeSend: (evento) => limpiar_evento(evento),
      beforeSendTransaction: (evento) => limpiar_evento(evento),
    });
    modulo = Sentry;
    if (id_pendiente) Sentry.setUser({ id: id_pendiente });
    return true;
  } catch {
    return false; // Sentry nunca debe romper el juego
  }
}

/** Identifica la sesión solo por el id interno; `null` al cerrar sesión. */
export function identificar_usuario(id: string | null): void {
  id_pendiente = id;
  modulo?.setUser(id ? { id } : null);
}
