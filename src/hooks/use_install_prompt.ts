import { useCallback, useEffect, useState } from 'react';

interface before_install_prompt_event extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type install_outcome = 'accepted' | 'dismissed' | 'unavailable';

export interface install_prompt {
  /** El navegador permite instalar ahora (Chrome/Edge/Android). */
  can_install: boolean;
  install: () => Promise<install_outcome>;
  /** Ya corre como aplicación instalada (PWA, Electron o Capacitor). */
  installed: boolean;
  /** iPhone/iPad en Safari: se instala a mano desde «Compartir». */
  ios: boolean;
}

function is_standalone(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  const capacitor = (window as unknown as { Capacitor?: unknown }).Capacitor !== undefined;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    nav.standalone === true ||
    /Electron\//.test(ua) ||
    capacitor
  );
}

function is_ios(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator;
  return /iphone|ipad|ipod/i.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
}

/** Captura `beforeinstallprompt` para ofrecer «Instalar aplicación» cuando el navegador lo permite. */
export function use_install_prompt(): install_prompt {
  const [deferred, set_deferred] = useState<before_install_prompt_event | null>(null);
  const [installed, set_installed] = useState(is_standalone);
  const [ios] = useState(is_ios);

  useEffect(() => {
    const on_before = (event: Event) => {
      event.preventDefault(); // guardamos el aviso para mostrarlo con nuestro botón
      set_deferred(event as before_install_prompt_event);
    };
    const on_installed = () => {
      set_deferred(null);
      set_installed(true);
    };
    const media = window.matchMedia?.('(display-mode: standalone)');
    const on_media = () => set_installed(is_standalone());
    window.addEventListener('beforeinstallprompt', on_before);
    window.addEventListener('appinstalled', on_installed);
    media?.addEventListener?.('change', on_media);
    return () => {
      window.removeEventListener('beforeinstallprompt', on_before);
      window.removeEventListener('appinstalled', on_installed);
      media?.removeEventListener?.('change', on_media);
    };
  }, []);

  const install = useCallback(async (): Promise<install_outcome> => {
    if (!deferred) return 'unavailable';
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    set_deferred(null); // el aviso solo se puede usar una vez
    if (outcome === 'accepted') set_installed(true);
    return outcome;
  }, [deferred]);

  return { can_install: deferred !== null && !installed, install, installed, ios };
}
