/**
 * Detección de versiones nuevas de la aplicación instalada (PWA).
 * - Pide `version.json` al servidor (sin caché) y lo compara con el build que está corriendo.
 * - Pide al navegador que busque un service worker nuevo (`registration.update()`).
 * Se comprueba al abrir, al volver a la pestaña y cada 10 minutos. Nunca recarga sola: avisa y el jugador decide
 * (así no se pierde una partida en curso).
 */
import { useSyncExternalStore } from 'react';

export const evento_nueva_version = 'ba:nueva-version';
export const intervalo_comprobacion_ms = 10 * 60 * 1000;

/** Build que está corriendo ahora (lo inyecta vite.config.ts). Vacío en desarrollo. */
export const build_actual = (): string => import.meta.env.VITE_BUILD_ID ?? '';

/** ¿La versión publicada es distinta de la que corre? Sin dato de alguno de los dos lados no se avisa. */
export function hay_version_nueva(actual: string | undefined, publicada: unknown): boolean {
  if (!actual || typeof publicada !== 'string' || publicada === '') return false;
  return publicada !== actual;
}

let hay_nueva = false;
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());
export function marcar_nueva_version(): void {
  if (hay_nueva) return;
  hay_nueva = true;
  avisar();
}
const suscribir = (f: () => void) => {
  oyentes.add(f);
  return () => oyentes.delete(f);
};
/** `true` cuando hay una versión nueva esperando a que el jugador actualice. */
export const useHayVersionNueva = (): boolean => useSyncExternalStore(suscribir, () => hay_nueva, () => false);

/** Consulta `version.json` del servidor. Devuelve el build publicado, o `null` si no se pudo leer. */
export async function leer_build_publicado(base = import.meta.env.BASE_URL, fetcher: typeof fetch = fetch): Promise<string | null> {
  try {
    const r = await fetcher(`${base}version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return null;
    const datos: unknown = await r.json();
    const build = (datos as { build?: unknown } | null)?.build;
    return typeof build === 'string' ? build : null;
  } catch {
    return null;
  }
}

/** Registra el service worker y vigila las actualizaciones. Solo en producción y por http(s). */
export function iniciar_actualizaciones(): void {
  window.addEventListener(evento_nueva_version, marcar_nueva_version); // también lo usan las pruebas
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !/^https?:$/.test(window.location.protocol)) return;

  const comprobar = async (registro?: ServiceWorkerRegistration) => {
    if (document.visibilityState === 'hidden' || navigator.onLine === false) return;
    void registro?.update().catch(() => undefined);
    if (hay_version_nueva(build_actual(), await leer_build_publicado())) marcar_nueva_version();
  };

  const tenia_control = Boolean(navigator.serviceWorker.controller);
  // Un worker nuevo que toma el control mientras esta página sigue con el código viejo = versión nueva.
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (tenia_control) marcar_nueva_version(); });

  const arrancar = () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .then((registro) => {
        void comprobar(registro);
        document.addEventListener('visibilitychange', () => void comprobar(registro));
        window.addEventListener('online', () => void comprobar(registro));
        window.setInterval(() => void comprobar(registro), intervalo_comprobacion_ms);
      })
      .catch(() => undefined);
  };
  if (document.readyState === 'complete') arrancar();
  else window.addEventListener('load', arrancar);
}
