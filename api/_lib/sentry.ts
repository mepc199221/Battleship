import * as Sentry from '@sentry/node';
import { resolver_entorno } from '../../src/services/entorno_app.js';
import { scrub_chat_event } from './chat/privacy.js';
import { limpiar_evento_servidor } from './privacidad_auth.js';

let iniciado = false;

export function sentry_activo(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.SENTRY_DSN) && env.NODE_ENV !== 'test';
}

/** Inicia Sentry una sola vez y solo si hay `SENTRY_DSN`. Sin DSN no hace nada. */
export function iniciar_sentry_servidor(env: Record<string, string | undefined> = process.env): boolean {
  if (!sentry_activo(env)) return false;
  if (iniciado) return true;
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: resolver_entorno({ app_env: env.VITE_APP_ENV, vercel_env: env.VERCEL_ENV, rama: env.VERCEL_GIT_COMMIT_REF }),
    release: env.VERCEL_GIT_COMMIT_SHA,
    tracesSampleRate: 0.2,
    beforeSend: (evento) => scrub_chat_event(limpiar_evento_servidor(evento)),
    beforeSendTransaction: (evento) => scrub_chat_event(limpiar_evento_servidor(evento)),
  });
  iniciado = true;
  return true;
}

/** Registra el error con solo el id interno del usuario como contexto y vacía la cola (serverless). */
export async function reportar_error(error: unknown, user_id?: string): Promise<void> {
  if (!iniciar_sentry_servidor()) return;
  Sentry.withScope((scope) => {
    if (user_id) scope.setUser({ id: user_id });
    Sentry.captureException(error);
  });
  await Sentry.flush(2000);
}

/** Enlaza la traza del cliente (cabeceras sentry-trace y baggage) con la de la función. */
export function con_traza<T>(
  cabeceras: Record<string, string | string[] | undefined>,
  nombre: string,
  trabajo: () => Promise<T>,
): Promise<T> {
  if (!iniciar_sentry_servidor()) return trabajo();
  const una = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  return Sentry.continueTrace(
    { sentryTrace: una(cabeceras['sentry-trace']), baggage: una(cabeceras.baggage) },
    () => Sentry.startSpan({ name: nombre, op: 'http.server' }, trabajo),
  );
}
