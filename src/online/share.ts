import { url_publica } from '../services/url_publica';

/** Mensajes y enlaces para compartir una sala o una invitación de amistad (WhatsApp, portapapeles, compartir del móvil). */

export const mensaje_reto = (link: string): string => `⚔️ ¡Te reto a una batalla naval! Veamos quién tiene mejor estrategia.\nEntra aquí: ${link}`;

export const mensaje_amistad = (link: string): string => `⚓ Te invito a jugar Batalla Naval y a ser mi amigo. Acepta aquí: ${link}`;

/** Enlace de WhatsApp (app o web) con el texto ya escrito. `wa.me` funciona en móvil y en escritorio. */
export const whatsapp_url = (texto: string): string => `https://wa.me/?text=${encodeURIComponent(texto)}`;

/** Compartir del sistema (hoja nativa del móvil) si el navegador lo ofrece. */
export const can_native_share = (): boolean => typeof navigator !== 'undefined' && typeof navigator.share === 'function';

export async function native_share(texto: string, link: string): Promise<'shared' | 'cancelled' | 'failed'> {
  try {
    await navigator.share({ title: 'Batalla Naval', text: texto, url: link });
    return 'shared';
  } catch (e) {
    return e instanceof DOMException && e.name === 'AbortError' ? 'cancelled' : 'failed';
  }
}

/** Clip vertical del reto (mismo origen, ruta relativa: respeta el CSP). */
export const CLIP_URL = url_publica('demo/reto_vertical.mp4');
export const CLIP_NAME = 'reto_batalla_naval.mp4';

/** Verdadero si el navegador puede compartir archivos con Web Share (se prueba con un archivo vacío del mismo tipo). */
export function can_share_files(): boolean {
  try {
    return typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([], CLIP_NAME, { type: 'video/mp4' })] });
  } catch {
    return false;
  }
}

/** Descarga el clip con un <a download>. */
export function download_clip(): void {
  const a = document.createElement('a');
  a.href = CLIP_URL;
  a.download = CLIP_NAME;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Comparte el MP4 como archivo junto con el mensaje del reto (Web Share) o, si no se puede, lo descarga. */
export async function share_clip(texto: string): Promise<'shared' | 'downloaded' | 'cancelled' | 'failed'> {
  if (!can_share_files()) {
    download_clip();
    return 'downloaded';
  }
  try {
    const blob = await (await fetch(CLIP_URL)).blob();
    const file = new File([blob], CLIP_NAME, { type: 'video/mp4' });
    if (!navigator.canShare({ files: [file] })) {
      download_clip();
      return 'downloaded';
    }
    await navigator.share({ files: [file], title: 'Batalla Naval', text: texto });
    return 'shared';
  } catch (e) {
    return e instanceof DOMException && e.name === 'AbortError' ? 'cancelled' : 'failed';
  }
}
