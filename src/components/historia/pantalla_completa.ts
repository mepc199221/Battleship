import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

/**
 * Pantalla completa del modo historia.
 * - `real`: Fullscreen API (con prefijo `webkit` en Safari antiguo) sobre el contenedor del modo, que no se vuelve a montar:
 *   la partida en curso no se pierde al alternar.
 * - `pseudo`: respaldo CSS (el contenedor se fija a toda la ventana) cuando la API no existe (iPhone) o el navegador la rechaza.
 * - `normal`: sin pantalla completa.
 */
export type modo_pantalla = 'normal' | 'real' | 'pseudo';

export interface pantalla_completa {
  modo: modo_pantalla;
  completa: boolean;
  /** Teléfono (puntero táctil y pantalla pequeña): al entrar se intenta bloquear la orientación horizontal. */
  telefono: boolean;
  /** Pantalla en vertical (para el aviso «Gira el teléfono»). */
  vertical: boolean;
  entrar: () => void;
  salir: () => void;
  alternar: () => void;
}

type DocumentoFS = Document & {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
};
type ElementoFS = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
type OrientacionBloqueable = ScreenOrientation & { lock?: (o: string) => Promise<void>; unlock?: () => void };

const doc = (): DocumentoFS => document as DocumentoFS;
const elemento_fs = (): Element | null => doc().fullscreenElement ?? doc().webkitFullscreenElement ?? null;

/** Teléfono: puntero táctil y el lado corto de la pantalla de 600 px o menos (no depende de la orientación actual). */
export function es_telefono(): boolean {
  if (typeof window === 'undefined') return false;
  const tactil = window.matchMedia?.('(pointer: coarse)').matches === true;
  const lado_corto = Math.min(window.screen?.width || window.innerWidth, window.screen?.height || window.innerHeight, window.innerWidth, window.innerHeight);
  return tactil && lado_corto <= 600;
}

const en_vertical = (): boolean => (window.matchMedia ? window.matchMedia('(orientation: portrait)').matches : window.innerHeight > window.innerWidth);

/** Ignora cualquier error: el bloqueo de orientación solo funciona en Android con pantalla completa real. */
function bloquear_horizontal(): void {
  try {
    const o = (window.screen?.orientation ?? null) as OrientacionBloqueable | null;
    const r = o?.lock?.('landscape');
    if (r && typeof r.catch === 'function') r.catch(() => undefined);
  } catch {
    /* sin soporte o sin permiso */
  }
}
function desbloquear(): void {
  try {
    (window.screen?.orientation as OrientacionBloqueable | undefined)?.unlock?.();
  } catch {
    /* sin soporte */
  }
}

export function use_pantalla_completa(raiz: RefObject<HTMLElement | null>): pantalla_completa {
  const [modo, set_modo] = useState<modo_pantalla>('normal');
  const [vertical, set_vertical] = useState(() => (typeof window === 'undefined' ? false : en_vertical()));
  const [telefono, set_telefono] = useState(() => es_telefono());
  const modo_ref = useRef<modo_pantalla>('normal');
  modo_ref.current = modo;

  // Sincroniza con el navegador: el usuario sale con Esc (o el gesto del sistema) y la interfaz debe enterarse.
  useEffect(() => {
    const cambio = () => {
      const activo = elemento_fs() !== null && elemento_fs() === raiz.current;
      if (activo) set_modo('real');
      else if (modo_ref.current === 'real') {
        set_modo('normal');
        desbloquear();
      }
    };
    document.addEventListener('fullscreenchange', cambio);
    document.addEventListener('webkitfullscreenchange', cambio);
    return () => {
      document.removeEventListener('fullscreenchange', cambio);
      document.removeEventListener('webkitfullscreenchange', cambio);
    };
  }, [raiz]);

  useEffect(() => {
    const medir = () => {
      set_vertical(en_vertical());
      set_telefono(es_telefono());
    };
    window.addEventListener('resize', medir);
    window.addEventListener('orientationchange', medir);
    return () => {
      window.removeEventListener('resize', medir);
      window.removeEventListener('orientationchange', medir);
    };
  }, []);

  // Pseudo pantalla completa: Esc la cierra (en la real lo hace el navegador) y la página de debajo no se desplaza.
  useEffect(() => {
    if (modo === 'normal') return;
    document.documentElement.classList.add('historia-completa-activa');
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || modo_ref.current !== 'pseudo') return;
      e.stopImmediatePropagation(); // solo sale de la pantalla completa: no pausa ni cierra diálogos
      set_modo('normal');
    };
    window.addEventListener('keydown', tecla, true);
    return () => {
      window.removeEventListener('keydown', tecla, true);
      document.documentElement.classList.remove('historia-completa-activa');
    };
  }, [modo]);

  // Al salir del modo historia no queda el navegador en pantalla completa ni la orientación bloqueada.
  useEffect(
    () => () => {
      if (elemento_fs() !== null) {
        try {
          void (doc().exitFullscreen?.() ?? doc().webkitExitFullscreen?.());
        } catch {
          /* ya salió */
        }
      }
      desbloquear();
    },
    [],
  );

  const entrar = useCallback(() => {
    const el = raiz.current as ElementoFS | null;
    if (!el || modo_ref.current !== 'normal') return;
    const habilitada = doc().fullscreenEnabled ?? doc().webkitFullscreenEnabled ?? true;
    const pedir = el.requestFullscreen ?? el.webkitRequestFullscreen;
    const respaldo = () => {
      set_modo('pseudo');
      if (es_telefono()) bloquear_horizontal();
    };
    if (!pedir || !habilitada) {
      respaldo();
      return;
    }
    try {
      const r = pedir.call(el);
      Promise.resolve(r).then(
        () => {
          set_modo('real');
          if (es_telefono()) bloquear_horizontal();
        },
        respaldo, // el navegador la rechazó (marco incrustado, política de permisos): respaldo CSS
      );
    } catch {
      respaldo();
    }
  }, [raiz]);

  const salir = useCallback(() => {
    const era = modo_ref.current;
    if (era === 'normal') return;
    set_modo('normal');
    desbloquear();
    if (era === 'real' && elemento_fs() !== null) {
      try {
        void Promise.resolve(doc().exitFullscreen?.() ?? doc().webkitExitFullscreen?.()).catch(() => undefined);
      } catch {
        /* ya salió */
      }
    }
  }, []);

  const alternar = useCallback(() => (modo_ref.current === 'normal' ? entrar() : salir()), [entrar, salir]);

  return { modo, completa: modo !== 'normal', telefono, vertical, entrar, salir, alternar };
}
