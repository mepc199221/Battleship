import type { coord, orientation, ship_id } from '../engine/types';
import { coord_to_label, label_to_coord } from '../engine/board';
import { find_country_in_text, type country_info } from './countries';
import { normalize_text } from './text_normalizer';

export type voice_command =
  | { type: 'fire'; coord: coord; label: string }
  | { type: 'select_country'; country: country_info }
  | { type: 'deploy' }
  | { type: 'start_battle' }
  /** Colocar (o mover) un buque. `ship_id` / `direction` null = el que se está colocando / la orientación actual. */
  | { type: 'place_ship'; ship_id: ship_id | null; coord: coord; label: string; direction: orientation | null }
  | { type: 'orientation'; direction: orientation | 'toggle' }
  | { type: 'auto_deploy' }
  | { type: 'activate_salvo' }
  | { type: 'confirm' }
  | { type: 'cancel' }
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

const ship_patterns: [ship_id, RegExp][] = [
  ['carrier', /\bporta ?avi\w*/],
  ['battleship', /\bacorazad\w*/],
  ['cruiser', /\bcruc\w*/],
  ['submarine', /\bsubmarin\w*/],
  ['destroyer', /\bdestructor\w*/],
];

const place_verb_pattern = /\b(coloc\w*|pon|pone|poner|ubic\w*|situ\w*|posicion\w*|mueve|mover|desplieg\w*)\b/;
const direction_pattern = /\b(horizontal|vertical)\w*/;
const rotate_pattern = /\b(rotar|rota|girar|gira|voltear|voltea)\b|\bcambi\w* (la )?(orientacion|direccion)\b/;
const auto_pattern = /\b(automatic\w*|aleatori\w*|al azar)\b/;
const auto_context_pattern = /\b(desplieg\w*|despliegue|flota|coloc\w*)\b/;
const salvo_pattern = /\b(rafaga\w*|salva|salvas|triple|ametralladora)\b|\btres disparos\b/;
const confirm_pattern = /^(si|confirmo|confirmar|confirma|confirmado|afirmativo|correcto|ejecutar|ejecuta|ejecutalo|adelante|dale|fuego|ok|okay|de acuerdo|exacto|eso es|asi es)( (general|senor))?$/;
const cancel_pattern = /^(no|cancelar|cancela|cancelado|negativo|anular|anula|abortar|aborta|detener|alto|espera|esperen|olvidalo)( (general|senor))?$/;
/** Palabras que suelen preceder a la coordenada: "en B3", "a la casilla B3". */
const coordinate_lead_words = new Set(['en', 'a', 'casilla', 'posicion', 'sobre', 'hacia']);

function detect_ship(normalized: string): ship_id | null {
  return ship_patterns.find(([, pattern]) => pattern.test(normalized))?.[0] ?? null;
}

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

/** Todas las parejas letra + número válidas, en orden. */
export function find_all_coordinates(tokens: string[]): { coord: coord; start: number; length: number }[] {
  const found: { coord: coord; start: number; length: number }[] = [];
  for (let i = 0; i < tokens.length - 1; i++) {
    const letter = letter_words[tokens[i]];
    const number = letter ? parse_number_at(tokens, i + 1) : null;
    const parsed = letter && number ? label_to_coord(`${letter}${number.value}`) : null;
    if (parsed && number) {
      found.push({ coord: parsed, start: i, length: 1 + number.length });
      i += number.length; // salta los tokens ya usados
    }
  }
  return found;
}

/** Elige la coordenada de una orden de colocación: la que sigue a "en…", o si no la última ("crucero de tres en B4"). */
function pick_placement_coordinate(tokens: string[]): { coord: coord } | null {
  const all = find_all_coordinates(tokens);
  if (all.length === 0) return null;
  return all.find((c) => coordinate_lead_words.has(tokens[c.start - 1] ?? '')) ?? all[all.length - 1];
}

/** Convierte lo dicho por el General en una orden estructurada. */
export function parse_voice_command(transcript: string): voice_command {
  const normalized = normalize_text(transcript);
  if (!normalized) return { type: 'unknown' };
  const tokens = normalized.split(' ');

  // Respuestas cortas a una orden pendiente ("sí", "confirmo", "no", "cancelar").
  if (confirm_pattern.test(normalized)) return { type: 'confirm' };
  if (cancel_pattern.test(normalized)) return { type: 'cancel' };

  const found = find_coordinate(tokens);
  const has_fire_verb = fire_verb_pattern.test(normalized);
  if (found && has_fire_verb) return { type: 'fire', coord: found.coord, label: coord_to_label(found.coord) };

  // Despliegue: "coloca el portaaviones en B3 horizontal", "submarino en c 4 vertical".
  const ship = detect_ship(normalized);
  if (found && (ship || place_verb_pattern.test(normalized))) {
    const placed = pick_placement_coordinate(tokens);
    if (placed) {
      const direction = direction_pattern.exec(normalized)?.[1];
      return {
        type: 'place_ship',
        ship_id: ship,
        coord: placed.coord,
        label: coord_to_label(placed.coord),
        direction: direction === 'horizontal' || direction === 'vertical' ? direction : null,
      };
    }
  }

  if (!found && !ship && salvo_pattern.test(normalized)) return { type: 'activate_salvo' };

  if (!found && !ship) {
    if (auto_pattern.test(normalized) && auto_context_pattern.test(normalized)) return { type: 'auto_deploy' };
    if (rotate_pattern.test(normalized)) return { type: 'orientation', direction: 'toggle' };
    const direction = direction_pattern.exec(normalized)?.[1];
    if ((direction === 'horizontal' || direction === 'vertical') && tokens.length <= 4) return { type: 'orientation', direction };
  }

  if (!found && start_battle_pattern.test(normalized)) return { type: 'start_battle' };
  if (!found && deploy_pattern.test(normalized)) return { type: 'deploy' };

  const country = find_country_in_text(normalized);
  if (country && !found) return { type: 'select_country', country };

  // Coordenada "desnuda": "B cuatro" (toda la frase es la coordenada).
  if (found && found.length === tokens.length) return { type: 'fire', coord: found.coord, label: coord_to_label(found.coord) };

  if (country) return { type: 'select_country', country };
  return { type: 'unknown' };
}
