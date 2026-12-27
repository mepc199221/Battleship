/**
 * Privacidad del chat en Sentry: el cuerpo de las peticiones a `/api/rooms/chat` y el texto de los
 * mensajes nunca salen del servidor. Pensado para usarse dentro de `beforeSend`.
 */
const chat_path = /\/api\/rooms\/chat(?:\/|\?|$)/;
const redacted = '[mensaje redactado]';

type loose = Record<string, unknown>;

function scrub_deep(value: unknown, texts: readonly string[]): unknown {
  if (typeof value === 'string') return texts.reduce((acc, t) => (t ? acc.split(t).join(redacted) : acc), value);
  if (Array.isArray(value)) return value.map((v) => scrub_deep(v, texts));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scrub_deep(v, texts)]));
  return value;
}

/**
 * Devuelve una copia del evento sin el cuerpo de `/api/rooms/chat` (datos, cookies y cabeceras de la
 * petición, y datos de breadcrumbs HTTP a esa ruta) y con cualquier aparición de `known_texts` redactada.
 */
export function scrub_chat_event<T extends object>(event: T, known_texts: readonly string[] = []): T {
  const copy = scrub_deep(event, known_texts) as loose;
  const request = copy.request as loose | undefined;
  if (request && typeof request.url === 'string' && chat_path.test(request.url)) {
    delete request.data;
    delete request.body;
    delete request.query_string;
    delete request.cookies;
  }
  const breadcrumbs = copy.breadcrumbs;
  const list = Array.isArray(breadcrumbs) ? breadcrumbs : ((breadcrumbs as loose | undefined)?.values as unknown[] | undefined);
  if (Array.isArray(list)) {
    for (const b of list as loose[]) {
      const data = b.data as loose | undefined;
      if (data && typeof data.url === 'string' && chat_path.test(data.url)) {
        delete data.body;
        delete data.request_body;
        delete data.response_body;
      }
    }
  }
  return copy as T;
}
