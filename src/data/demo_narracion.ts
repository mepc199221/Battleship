/** Guion narrado del video de demostración. Los tiempos (s) coinciden con los subtítulos `public/demo/partida.es.vtt`. */
export interface narration_cue {
  start: number;
  text: string;
}

export const demo_narration: readonly narration_cue[] = [
  { start: 2.5, text: 'Bienvenido, General. Esta es una partida completa de Batalla Naval.' },
  { start: 6.0, text: 'Elija un país enemigo en el mapa. Cada país tiene su general.' },
  { start: 11.3, text: 'Despliegue la flota con un clic: elija la casilla de proa de cada buque.' },
  { start: 15.7, text: 'También puede desplegar por voz: «Coloca el crucero en B6 horizontal».' },
  { start: 23.1, text: 'El último buque, otra vez con un clic. La flota está completa.' },
  { start: 29.2, text: 'Toque una casilla del radar enemigo. El punto es agua.' },
  { start: 32.7, text: 'Dos impactos seguidos hunden el destructor.' },
  { start: 35.5, text: 'O dispare por voz: «Fuego en A7» y confirme con «sí».' },
  { start: 40.1, text: 'Siga atacando hasta hundir los cinco buques enemigos.' },
  { start: 54.9, text: '¡Victoria, General! La flota enemiga ha sido destruida.' },
];

/** Frase de cierre: se muestra y se dice al terminar el video. */
export const demo_closing_title = 'Ven y prueba';
export const demo_closing_text = 'Te reto a una batalla naval';
