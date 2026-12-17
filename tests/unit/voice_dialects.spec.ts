import { expect, test } from '@playwright/test';
import { parse_voice_command, detect_direction } from '../../src/services/voice_command_parser';

const fire = (t: string) => {
  const c = parse_voice_command(t);
  return c.type === 'fire' ? c.label : c.type;
};
const place = (t: string) => {
  const c = parse_voice_command(t);
  return c.type === 'place_ship' ? [c.ship_id, c.label, c.direction].join(' ') : c.type;
};

test.describe('voz · disparos en distintos españoles', () => {
  const cases: Array<[string, string]> = [
    ['Fuego en B4', 'B4'],
    ['dispara a la c 7', 'C7'],
    ['Mándale a D3', 'D3'],
    ['mandale a de tres', 'D3'],
    ['tira a A1', 'A1'],
    ['pégale a la efe cinco', 'F5'],
    ['hunde en hache ocho', 'H8'],
    ['apunta a ge dos', 'G2'],
    ['dale a be nueve', 'B9'],
    ['ataca jota diez', 'J10'],
    ['bombardea ve cuatro', 'B4'],
    ['fuego en uve siete', 'B7'],
    ['dispara en i latina tres', 'I3'],
    ['fuego en yota dies', 'J10'],
    ['fuego en alfa uno', 'A1'],
    ['lanza un misil a charlie sies', 'C6'],
    ['B cuatro', 'B4'],
    ['jota diez', 'J10'],
    ['fuego en b 10', 'B10'],
  ];
  for (const [text, label] of cases) test(`"${text}" → ${label}`, () => expect(fire(text)).toBe(label));
});

test.describe('voz · colocar buques y dirección', () => {
  const cases: Array<[string, string]> = [
    ['Coloca el portaaviones en B3 horizontal', 'carrier B3 horizontal'],
    ['pon el portaviones en be tres acostado', 'carrier B3 horizontal'],
    ['acomoda el crucero en C4 parado', 'cruiser C4 vertical'],
    ['mete el destructor en jota diez de lado', 'destroyer J10 horizontal'],
    ['ubica el sumarino en F7 de pie', 'submarine F7 vertical'],
    ['instala el acorazado en A1 hacia abajo', 'battleship A1 vertical'],
    ['coloca el submarino en d cinco de izquierda a derecha', 'submarine D5 horizontal'],
    ['pon el destroyer en h dos tumbado', 'destroyer H2 horizontal'],
    ['pon el acorazado en G2 orizontal', 'battleship G2 horizontal'],
  ];
  for (const [text, expected] of cases) test(`"${text}"`, () => expect(place(text)).toBe(expected));

  test('detecta la dirección sola', () => {
    expect(detect_direction('ponlo acostado')).toBe('horizontal');
    expect(detect_direction('parado')).toBe('vertical');
    expect(detect_direction('nada')).toBeNull();
    expect(parse_voice_command('ponlo vertical')).toEqual({ type: 'orientation', direction: 'vertical' });
    expect(parse_voice_command('de lado')).toEqual({ type: 'orientation', direction: 'horizontal' });
  });
});

test.describe('voz · sí y no en distintos españoles', () => {
  for (const t of ['sí', 'Sí general', 'confirmo', 'dale', 'órale', 'sale', 'vale', 'listo', 'claro que sí', 'de acuerdo', 'adelante', 'hazlo', 'sí señor', 'afirmativo', 'procede', 'ejecuta', 'por favor sí', 'eso es', 'asi es'])
    test(`confirma: "${t}"`, () => expect(parse_voice_command(t).type).toBe('confirm'));
  for (const t of ['no', 'No general', 'cancelar', 'mejor no', 'negativo', 'nel', 'ni modo', 'no confirmo', 'no es correcto', 'incorrecto', 'espera', 'olvídalo', 'equivocado'])
    test(`cancela: "${t}"`, () => expect(parse_voice_command(t).type).toBe('cancel'));

  test('frases normales no se toman por sí/no', () => {
    expect(parse_voice_command('Impacto confirmado').type).toBe('unknown');
    expect(parse_voice_command('confirmar despliegue').type).toBe('deploy');
    expect(parse_voice_command('sí dispara en B4').type).toBe('fire');
  });

  test('«ráfaga» en sus variantes', () => {
    for (const t of ['ráfaga', 'activa la ráfaga', 'disparo triple', 'tres disparos'])
      expect(parse_voice_command(t).type).toBe('activate_salvo');
  });
});
