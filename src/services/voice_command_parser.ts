import type { coord } from '../engine/types';
import { coord_to_label, label_to_coord } from '../engine/board';
import { find_country_in_text, type country_info } from './countries';
import { normalize_text } from './text_normalizer';

export type voice_command =
  | { type: 'fire'; coord: coord; label: string }
  | { type: 'select_country'; country: country_info }
  | { type: 'deploy' }
  | { type: 'start_battle' }
  | { type: 'unknown' };

/** Nombres hablados de columnas: letras en español, errores típicos del reconocedor y alfabeto fonético. */
const letter_words: Record<string, string> = {
  a: 'A', alfa: 'A', alpha: 'A',
  b: 'B', be: 'B', ve: 'B', bravo: 'B',
  c: 'C', ce: 'C', se: 'C', charlie: 'C', charly: 'C', carlos: 'C',
  d: 'D', de: 'D', delta: 'D',
  e: 'E', eco: 'E', echo: 'E',
  f: 'F', efe: 'F', foxtrot: 'F', fox: 'F',
  g: 'G', ge: 'G', golf: 'G', golfo: 'G',
  h: 'H', hache: 'H', ache: 'H', hotel: 'H',
  i: 'I', india: 'I',
  j: 'J', jota: 'J', juliet: 'J', juliett: 'J', julieta: 'J',
};

const number_words: Record<string, number> = {
  un: 1, uno: 1, una: 1,
  dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
};

const fire_verb_pattern = /\b(fuego|dispar\w*|lanz\w*|lance\w*|atac\w*|misil\w*|bombarde\w*|tira\w*)\b/;
const deploy_pattern = /\b(desplegar|despliega\w*|desplieg\w*)\b.*\bflota\b|\bflota\b.*\bdesplegar\b|\bconfirm(ar|a)\b.*\b(objetivo|despliegue)\b/;
const start_battle_pattern = /\b(iniciar|inicia|comenzar|comienza|empezar|empieza)\b.*\b(batalla|combate|ataque)\b/;

function parse_number_at(tokens: string[], index: number): { value: number; length: number } | null {
  const token = tokens[index];
  if (token === undefined) return null;
  let value: number | undefined;
  if (/^\d+$/.test(token)) value = Number(token);
  else if (token in number_words) value = number_words[token];
  if (value === undefined) return null;

  // "uno cero" / "1 0" -> 10
  if (value === 1 && (tokens[index + 1] === '0' || tokens[index + 1] === 'cero')) return { value: 10, length: 2 };
  if (value < 1 || value > 10) return null;
  return { value, length: 1 };
}

/** Busca la primera pareja letra + número válida. Devuelve la coordenada y cuántos tokens ocupa. */
export function find_coordinate(tokens: string[]): { coord: coord; start: number; length: number } | null {
  for (let i = 0; i < tokens.length - 1; i++) {
    const letter = letter_words[tokens[i]];
    if (!letter) continue;
    const number = parse_number_at(tokens, i + 1);
    if (!number) continue;
    const parsed = label_to_coord(`${letter}${number.value}`);
    if (parsed) return { coord: parsed, start: i, length: 1 + number.length };
  }
  return null;
}

/** Convierte lo dicho por el General en una orden estructurada. */
export function parse_voice_command(transcript: string): voice_command {
  const normalized = normalize_text(transcript);
  if (!normalized) return { type: 'unknown' };
  const tokens = normalized.split(' ');

  const found = find_coordinate(tokens);
  const has_fire_verb = fire_verb_pattern.test(normalized);
  if (found && has_fire_verb) return { type: 'fire', coord: found.coord, label: coord_to_label(found.coord) };

  if (!found && start_battle_pattern.test(normalized)) return { type: 'start_battle' };
  if (!found && deploy_pattern.test(normalized)) return { type: 'deploy' };

  const country = find_country_in_text(normalized);
  if (country && !found) return { type: 'select_country', country };

  // Coordenada "desnuda": "B cuatro" (toda la frase es la coordenada).
  if (found && found.length === tokens.length) return { type: 'fire', coord: found.coord, label: coord_to_label(found.coord) };

  if (country) return { type: 'select_country', country };
  return { type: 'unknown' };
}
