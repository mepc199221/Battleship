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
