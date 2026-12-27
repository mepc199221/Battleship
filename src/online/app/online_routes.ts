/** Enrutado mínimo por `window.location` (sin dependencias): `/sala/<código>` e `/invitar/<código>`. */
import { parse_invite_path } from '../friends/friends_api';

export type online_route = { kind: 'room'; code: string } | { kind: 'invite'; code: string };

export function parse_online_route(pathname: string): online_route | null {
  const room = /^\/sala\/([A-Za-z0-9]{4,10})\/?$/.exec(pathname);
  if (room) return { kind: 'room', code: room[1].toUpperCase() };
  if (/^\/invitar\//.test(pathname)) {
    const code = parse_invite_path(pathname);
    if (code) return { kind: 'invite', code };
  }
  return null;
}

export function route_path(route: online_route | null): string {
  if (!route) return '/';
  return route.kind === 'room' ? `/sala/${route.code}` : `/invitar/${encodeURIComponent(route.code)}`;
}

/** Actualiza la URL sin recargar (no hace nada si ya es la actual). */
export function push_route(route: online_route | null): void {
  if (typeof window === 'undefined') return;
  // Se conserva la query: el modo de prueba (`?test_mode=true&online=on`) se lee de ella en cada render.
  const next = route_path(route) + window.location.search;
  if (window.location.pathname + window.location.search === next) return;
  window.history.pushState(null, '', next);
}
