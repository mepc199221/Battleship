import { expect, test } from '@playwright/test';
import { parse_voice_command } from '../../src/services/voice_command_parser';

type place = { ship: string | null; label: string; direction: string | null };

function place_of(text: string): place | null {
  const c = parse_voice_command(text);
  return c.type === 'place_ship' ? { ship: c.ship_id, label: c.label, direction: c.direction } : null;
}

test.describe('parser · colocación de buques por voz', () => {
  const cases: Array<[string, place]> = [
    ['Coloca el portaaviones en B3 horizontal', { ship: 'carrier', label: 'B3', direction: 'horizontal' }],
    ['coloca el porta aviones en be tres vertical', { ship: 'carrier', label: 'B3', direction: 'vertical' }],
    ['Pon el acorazado en C4 vertical', { ship: 'battleship', label: 'C4', direction: 'vertical' }],
    ['ubica el crucero en de cinco horizontal', { ship: 'cruiser', label: 'D5', direction: 'horizontal' }],
    ['submarino en F 7 vertical', { ship: 'submarine', label: 'F7', direction: 'vertical' }],
    ['Coloca el destructor en jota diez', { ship: 'destroyer', label: 'J10', direction: null }],
    ['situa el portaaviones en A uno cero horizontalmente', { ship: 'carrier', label: 'A10', direction: 'horizontal' }],
    ['coloca el crucero de tres casillas en B4 vertical', { ship: 'cruiser', label: 'B4', direction: 'vertical' }],
    ['coloca en G2', { ship: null, label: 'G2', direction: null }],
    ['posiciona el submarino a la casilla H6', { ship: 'submarine', label: 'H6', direction: null }],
  ];
  for (const [text, expected] of cases) {
    test(`"${text}" → ${expected.ship ?? 'buque actual'} en ${expected.label}`, () => {
      expect(place_of(text)).toEqual(expected);
    });
  }

  test('con verbo de disparo sigue siendo un disparo, aunque nombre un buque', () => {
    expect(parse_voice_command('fuego en B4').type).toBe('fire');
    expect(parse_voice_command('lanza un misil al submarino en C3').type).toBe('fire');
  });
});

test.describe('parser · orientación, despliegue automático, confirmar y cancelar', () => {
  test('orientación', () => {
    expect(parse_voice_command('vertical')).toEqual({ type: 'orientation', direction: 'vertical' });
    expect(parse_voice_command('orientación horizontal')).toEqual({ type: 'orientation', direction: 'horizontal' });
    expect(parse_voice_command('rotar')).toEqual({ type: 'orientation', direction: 'toggle' });
    expect(parse_voice_command('gira el buque')).toEqual({ type: 'orientation', direction: 'toggle' });
    expect(parse_voice_command('cambiar la orientación')).toEqual({ type: 'orientation', direction: 'toggle' });
  });

  test('despliegue automático', () => {
    expect(parse_voice_command('despliegue automático').type).toBe('auto_deploy');
    expect(parse_voice_command('desplegar la flota de forma aleatoria').type).toBe('auto_deploy');
    expect(parse_voice_command('desplegar flota').type).toBe('deploy'); // sin "automático" sigue siendo desplegar
  });

  for (const text of ['sí', 'Si', 'confirmo', 'Confirmar', 'afirmativo', 'ejecutar', 'adelante', 'fuego', 'sí, General', 'De acuerdo']) {
    test(`"${text}" confirma`, () => expect(parse_voice_command(text).type).toBe('confirm'));
  }
  for (const text of ['no', 'No.', 'cancelar', 'negativo', 'abortar', 'espera', 'no, General']) {
    test(`"${text}" cancela`, () => expect(parse_voice_command(text).type).toBe('cancel'));
  }

  test('frases largas que contienen "sí", "no" o "confirmado" no cuentan como respuesta', () => {
    expect(parse_voice_command('impacto confirmado').type).toBe('unknown');
    expect(parse_voice_command('no entiendo nada').type).toBe('unknown');
    expect(parse_voice_command('sí pero primero dime algo más').type).toBe('unknown');
  });
});
