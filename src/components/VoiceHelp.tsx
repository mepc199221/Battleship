interface voice_help_props {
  /** Qué órdenes mostrar: al desplegar la flota o durante el combate. */
  context: 'placement' | 'battle' | 'map';
}

const sections = {
  placement: {
    title: 'Cómo colocar un buque por voz',
    lines: [
      ['Diga el buque, la casilla y la dirección', '«Coloca el portaaviones en B3 horizontal»'],
      ['Sin dirección usa la actual', '«Pon el submarino en F7»'],
      ['Solo cambiar la dirección', '«Vertical», «Horizontal», «Gira el buque»'],
      ['Otras formas de decirlo', '«Acomoda el crucero en C4 parado», «Mete el destructor en J10 acostado»'],
      ['Despliegue automático', '«Despliegue automático» o «Colócalos al azar»'],
      ['El cuartel repite lo entendido', 'Responda «sí», «confirmo» o «dale» / «no», «cancelar» o «mejor no»'],
    ],
  },
  battle: {
    title: 'Cómo disparar por voz',
    lines: [
      ['Verbo + letra + número', '«Fuego en B4», «Dispara a C 7», «Ataca J10»'],
      ['También sirve', '«Mándale a D3», «Tira a A1», «Bombardea F5», «Hunde en H8»'],
      ['Solo la casilla', '«B cuatro», «jota diez»'],
      ['Ráfaga de 3 disparos', '«Ráfaga» o «Activa la ráfaga»'],
      ['El cuartel muestra la casilla y pide confirmar', '«Sí», «confirmo», «dale», «ejecuta» / «no» o «cancelar»'],
    ],
  },
  map: {
    title: 'Cómo elegir el objetivo por voz',
    lines: [
      ['Elegir país', '«Atacar Japón», «Seleccionar Brasil»'],
      ['Desplegar la flota', '«Desplegar flota»'],
      ['Empezar la batalla', '«Iniciar batalla»'],
    ],
  },
} as const;

const letters_help = 'Letras: «a, be (ve, uve), ce, de, e, efe, ge, hache, i, jota» o alfabeto militar «alfa, bravo, charlie…». Números: del uno al diez («uno cero» = 10).';

/** Ayuda plegable con ejemplos de lo que debe decir la persona. */
export default function VoiceHelp({ context }: voice_help_props) {
  const section = sections[context];
  return (
    <details data-testid={`voice-help-${context}`} className="rounded border border-radar-600/60 bg-radar-950/50 p-2 text-xs text-radar-300" open={context === 'placement'}>
      <summary className="cursor-pointer select-none uppercase tracking-wider text-radar-400">🎙 {section.title}</summary>
      <ul className="mt-2 space-y-1.5">
        {section.lines.map(([label, example]) => (
          <li key={label}>
            <span className="text-radar-400">{label}: </span>
            <span className="text-amber-400">{example}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-radar-400">{letters_help}</p>
      <p className="mt-1 text-radar-400">Entiende español de España, México, Argentina, Colombia, Chile y el resto de Latinoamérica: elija su variante en el selector de idioma.</p>
    </details>
  );
}
