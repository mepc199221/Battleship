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

/** ¿Corre dentro del APK/IPA de Capacitor? Ahí los archivos web van EMPAQUETADOS: `version.json` local siempre es el mismo build. */
export const es_nativa = (): boolean => {
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
};

/** Origen publicado de la web (`VITE_UPDATE_URL`, o el de la API si es absoluto). Sin él, la app nativa no puede saber si hay versión nueva. */
export function origen_publicado(env: { VITE_UPDATE_URL?: string; VITE_API_BASE_URL?: string } = import.meta.env): string {
  for (const c of [env.VITE_UPDATE_URL, env.VITE_API_BASE_URL]) {
    try {
      if (c && /^https:\/\//.test(c)) return new URL(c).origin + '/';
    } catch {
      /* valor no válido: se ignora */
    }
  }
  return '';
}

/**
 * Aplica la versión nueva: pide al worker que busque el nuevo (él descarta las cachés viejas al activarse) y recarga. En la app nativa abre la versión publicada (los archivos empaquetados no cambian sin una APK nueva).
 */
export async function aplicar_actualizacion(): Promise<void> {
  try {
    if (es_nativa()) {
      const destino = origen_publicado();
      if (destino) {
        window.location.href = destino;
        return;
      }
    }
    const registro = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    await registro?.update().catch(() => undefined);
  } catch {
    /* si algo falla igualmente se recarga */
  }
  window.location.reload();
}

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
  // Un fragmento de código que ya no existe en el servidor (se publicó otra versión mientras esta página seguía abierta): hay versión nueva.
  window.addEventListener('vite:preloadError', (e) => {
    e.preventDefault();
    marcar_nueva_version();
  });
  if (es_nativa()) {
    // APK/IPA: se compara el build empaquetado con el PUBLICADO (otro origen); sin worker (los archivos ya están en el dispositivo).
    const publicado = origen_publicado();
    if (!publicado) return;
    const comprobar_nativa = async () => {
      if (document.visibilityState === 'hidden' || navigator.onLine === false) return;
      if (hay_version_nueva(build_actual(), await leer_build_publicado(publicado))) marcar_nueva_version();
    };
    void comprobar_nativa();
    document.addEventListener('visibilitychange', () => void comprobar_nativa());
    window.setInterval(() => void comprobar_nativa(), intervalo_comprobacion_ms);
    return;
  }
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
