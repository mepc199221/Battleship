import { url_publica } from '../services/url_publica';
/** Clips verticales para compartir el reto (portada). Cada clip lleva su idioma y su texto de reto como DATOS
 *  (`{url}` se sustituye por el enlace del juego), para poder añadir versiones en otros idiomas sin tocar el componente. */
export type clip_idioma = 'es' | 'en';

export interface clip_compartir {
  id: string;
  idioma: clip_idioma;
  titulo: string;
  descripcion: string;
  /** Rutas relativas (mismo origen: respetan `media-src 'self'`). */
  mp4: string;
  webm: string;
  poster: string;
  /** Nombre del archivo al compartirlo o descargarlo. */
  archivo: string;
  duracion_s: number;
  aria: string;
  /** Texto del reto con el marcador `{url}`. */
  reto: string;
}

export const CLIPS_COMPARTIR: clip_compartir[] = [
  {
    id: 'reto',
    idioma: 'es',
    titulo: 'Reta a tus amigos',
    descripcion: 'Dispara, hunde la flota y reta a un amigo a una batalla naval.',
    mp4: url_publica('demo/reto_vertical.mp4'),
    webm: url_publica('demo/reto_vertical.webm'),
    poster: url_publica('demo/reto_vertical.jpg'),
    archivo: 'reto_batalla_naval.mp4',
    duracion_s: 20,
    aria: 'Clip vertical del reto, 20 segundos',
    reto: '⚔️ ¡Te reto a una batalla naval! Veamos quién tiene mejor estrategia.\nEntra aquí: {url}',
  },
  {
    id: 'historia',
    idioma: 'es',
    titulo: 'Reto: Modo historia',
    descripcion: 'Conquista países, derriba rocas, barcos y misiles, y vence al jefe.',
    mp4: url_publica('demo/historia_vertical.mp4'),
    webm: url_publica('demo/historia_vertical.webm'),
    poster: url_publica('demo/historia_vertical.jpg'),
    archivo: 'reto_modo_historia.mp4',
    duracion_s: 27,
    aria: 'Clip vertical del modo historia, 27 segundos',
    reto: '🧭 ¿Te atreves a conquistar los mares? Voy por Afganistán en el modo historia de Batalla Naval. ¿Cuántos puntos haces tú?\nEntra aquí: {url}',
  },
];

export const texto_reto = (clip: clip_compartir, url: string): string => clip.reto.replace('{url}', url);
