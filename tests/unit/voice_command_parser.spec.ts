import { expect, test } from '@playwright/test';
import { parse_voice_command } from '../../src/services/voice_command_parser';

const fire_cases: Array<[string, string]> = [
  ['Fuego en B4', 'B4'],
  ['fuego en b 4', 'B4'],
  ['Fuego en B-4', 'B4'],
  ['Lanzar misil a C diez', 'C10'],
  ['lanzar misil a ce diez', 'C10'],
  ['Atacar Alfa 5', 'A5'],
  ['Atacar alpha cinco', 'A5'],
  ['Disparar en D-7', 'D7'],
  ['dispara en de siete', 'D7'],
  ['fuego en be cuatro', 'B4'],
  ['fuego a efe tres', 'F3'],
  ['atacar hotel 8', 'H8'],
  ['fuego en jota 10', 'J10'],
  ['Fuego en J uno cero', 'J10'],
  ['Lanzar misil a B cinco', 'B5'],
  ['Fuego en A1.', 'A1'],
  ['  FUEGO  EN  e  DOS ', 'E2'],
  ['bravo 4', 'B4'], // coordenada sin verbo
  ['atacar charlie nueve', 'C9'],
  ['Disparen en India 6', 'I6'],
];

test.describe('parse_voice_command', () => {
  for (const [spoken, label] of fire_cases) {
    test(`"${spoken}" → fuego en ${label}`, () => {
      const command = parse_voice_command(spoken);
      expect(command.type).toBe('fire');
      if (command.type === 'fire') expect(command.label).toBe(label);
    });
  }

  const country_cases: Array<[string, string]> = [
    ['Atacar Japón', 'Japón'],
    ['Seleccionar Brasil', 'Brasil'],
    ['atacar estados unidos', 'Estados Unidos'],
    ['atacar EEUU', 'Estados Unidos'],
    ['seleccionar corea del sur', 'Corea del Sur'],
    ['atacar india', 'India'],
    ['elegir Papúa Nueva Guinea', 'Papua Nueva Guinea'],
    ['atacar Rusia', 'Rusia'],
  ];
  for (const [spoken, name] of country_cases) {
    test(`"${spoken}" → país ${name}`, () => {
      const command = parse_voice_command(spoken);
      expect(command.type).toBe('select_country');
      if (command.type === 'select_country') expect(command.country.name_es.toLowerCase()).toContain(name.toLowerCase().split(' ')[0]);
    });
  }

  test('órdenes de flujo', () => {
    expect(parse_voice_command('Desplegar flota').type).toBe('deploy');
    expect(parse_voice_command('iniciar batalla').type).toBe('start_battle');
  });

  test('frases sin orden válida son desconocidas', () => {
    for (const text of ['', 'hola general', 'Impacto confirmado', 'fuego en K4', 'fuego en B11', 'fuego en B0', 'atacar']) {
      expect(parse_voice_command(text).type, text).toBe('unknown');
    }
  });

  test('"Atacar India" es un país, "Atacar India 5" es una coordenada', () => {
    expect(parse_voice_command('atacar india').type).toBe('select_country');
    const command = parse_voice_command('atacar india 5');
    expect(command.type).toBe('fire');
    if (command.type === 'fire') expect(command.label).toBe('I5');
  });
});
