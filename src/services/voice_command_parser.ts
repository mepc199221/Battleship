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
  a: 'A', ah: 'A', alfa: 'A', alpha: 'A',
  b: 'B', be: 'B', ve: 'B', uve: 'B', bee: 'B', bravo: 'B',
  c: 'C', ce: 'C', se: 'C', ze: 'C', charlie: 'C', charly: 'C', carlos: 'C',
  d: 'D', de: 'D', delta: 'D',
  e: 'E', eh: 'E', eco: 'E', echo: 'E',
  f: 'F', efe: 'F', ef: 'F', foxtrot: 'F', fox: 'F',
  g: 'G', ge: 'G', je: 'G', gue: 'G', golf: 'G', golfo: 'G',
  h: 'H', hache: 'H', ache: 'H', atche: 'H', hatche: 'H', hotel: 'H',
  i: 'I', ii: 'I', india: 'I',
  j: 'J', jota: 'J', jot: 'J', yota: 'J', jotta: 'J', juliet: 'J', juliett: 'J', julieta: 'J',
};

const number_words: Record<string, number> = {
  un: 1, uno: 1, una: 1,
  dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  // errores típicos del reconocedor y seseo
  sinco: 5, sies: 6, ciete: 7, nuebe: 9, dies: 10, cuatrp: 4, kuatro: 4,
};

const fire_verb_pattern = /\b(fuego|dispar\w*|lanz\w*|lance\w*|atac\w*|misil\w*|bombarde\w*|tira\w*|mand\w*|peg\w*|golpe\w*|apunt\w*|hund\w*|dale\w*|tirale|cañon\w*|canon\w*)\b/;
const deploy_pattern = /\b(desplegar|despliega\w*|desplieg\w*)\b.*\bflota\b|\bflota\b.*\bdesplegar\b|\bconfirm(ar|a)\b.*\b(objetivo|despliegue)\b/;
const start_battle_pattern = /\b(iniciar|inicia|comenzar|comienza|empezar|empieza)\b.*\b(batalla|combate|ataque)\b/;

const ship_patterns: [ship_id, RegExp][] = [
  ['carrier', /\bporta ?a?vi\w*|\bportaaviones\b/],
  ['battleship', /\bacorazad\w*/],
  ['cruiser', /\bcruc\w*/],
  ['submarine', /\bs?ub ?marin\w*|\bsumarin\w*/],
  ['destroyer', /\bdestructor\w*|\bdestroyer\w*/],
];

const place_verb_pattern = /\b(coloc\w*|pon|pone|poner|ponga\w*|ponlo\w*|ponla\w*|ubic\w*|situ\w*|posicion\w*|mueve|mover|muev\w*|desplieg\w*|acomod\w*|instal\w*|met\w*|dej\w*|emplaz\w*|llev\w*|traslad\w*)\b/;
/** Dirección dicha de muchas maneras: "horizontal", "acostado", "de lado", "parado", "hacia abajo"… */
const horizontal_pattern = /\b(h?orizontal\w*|horisontal\w*|acostad\w*|tumbad\w*|echad\w*|de lado|a lo ancho|de izquierda a derecha|hacia (la )?derecha|a la derecha|de este a oeste)\b/;
const vertical_pattern = /\b(vertical\w*|vertikal\w*|parad\w*|de pie|derecho|erguid\w*|hacia abajo|para abajo|hacia arriba|de arriba (a|hacia) abajo|a lo alto|a lo largo)\b/;

export function detect_direction(normalized: string): orientation | null {
  const h = horizontal_pattern.exec(normalized);
  const v = vertical_pattern.exec(normalized);
  if (h && v) return h.index < v.index ? 'horizontal' : 'vertical';
  return h ? 'horizontal' : v ? 'vertical' : null;
}
const rotate_pattern = /\b(rotar|rota|girar|gira|voltear|voltea)\b|\bcambi\w* (la )?(orientacion|direccion)\b/;
const auto_pattern = /\b(automatic\w*|aleatori\w*|al azar)\b/;
const auto_context_pattern = /\b(desplieg\w*|despliegue|flota|coloc\w*)\b/;
const salvo_pattern = /\b(rafaga\w*|salva|salvas|triple\w*|ametralladora)\b|\btres disparos\b/;
/** Respuestas a una orden pendiente. Cada palabra de la frase debe ser conocida; así «Impacto confirmado» no cuenta como «sí». */
const confirm_words = new Set([
  'si', 'confirmo', 'confirmar', 'confirma', 'confirmado', 'afirmativo', 'positivo', 'correcto', 'exacto', 'perfecto',
  'ejecutar', 'ejecuta', 'ejecutalo', 'ejecuten', 'adelante', 'procede', 'proceda', 'hazlo', 'hagalo', 'apruebo', 'aprobado',
  'dale', 'sale', 'orale', 'vale', 'listo', 'claro', 'ok', 'okay', 'fuego', 'bien', 'asi', 'eso', 'es', 'de', 'acuerdo', 'que', 'va', 'una',
]);
const cancel_words = new Set([
  'no', 'nel', 'nones', 'cancelar', 'cancela', 'cancelado', 'negativo', 'anular', 'anula', 'abortar', 'aborta', 'detener', 'detente',
  'alto', 'espera', 'esperen', 'para', 'pare', 'olvidalo', 'incorrecto', 'equivocado', 'mal', 'nunca', 'ni', 'modo',
]);
const answer_filler = new Set(['general', 'senor', 'senora', 'capitan', 'comandante', 'mi', 'por', 'favor', 'pues', 'bueno', 'ya', 'mejor', 'eso', 'lo', 'hazlo']);

function parse_answer(tokens: string[]): 'confirm' | 'cancel' | null {
  if (tokens.length === 0 || tokens.length > 5) return null;
  let yes = false;
  let no = false;
  for (const t of tokens) {
    if (cancel_words.has(t)) no = true;
    else if (confirm_words.has(t)) yes = yes || !['es', 'de', 'que', 'va', 'una', 'eso', 'asi'].includes(t);
    else if (!answer_filler.has(t)) return null;
  }
  if (no) return 'cancel';
  // "de acuerdo", "eso es", "asi es", "claro que si", "va que va" también son afirmaciones.
  return yes || /^(de acuerdo|eso es|asi es|va que va)( |$)/.test(tokens.join(' ')) ? 'confirm' : null;
}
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
  // "i latina" -> "i"
  const tokens = normalized.replace(/\bi latina\b/g, 'i').split(' ');

  // Respuestas cortas a una orden pendiente ("sí", "confirmo", "dale", "no", "mejor no", "cancelar").
  if (!find_coordinate(tokens)) {
    const answer = parse_answer(tokens);
    if (answer) return { type: answer };
  }

  const found = find_coordinate(tokens);
  const has_fire_verb = fire_verb_pattern.test(normalized);
  if (found && has_fire_verb) return { type: 'fire', coord: found.coord, label: coord_to_label(found.coord) };

  // Despliegue: "coloca el portaaviones en B3 horizontal", "submarino en c 4 vertical".
  const ship = detect_ship(normalized);
  if (found && (ship || place_verb_pattern.test(normalized))) {
    const placed = pick_placement_coordinate(tokens);
    if (placed) {
      return {
        type: 'place_ship',
        ship_id: ship,
        coord: placed.coord,
        label: coord_to_label(placed.coord),
        direction: detect_direction(normalized),
      };
    }
  }

  if (!found && !ship && salvo_pattern.test(normalized)) return { type: 'activate_salvo' };

  if (!found && !ship) {
    if (auto_pattern.test(normalized) && auto_context_pattern.test(normalized)) return { type: 'auto_deploy' };
    if (rotate_pattern.test(normalized)) return { type: 'orientation', direction: 'toggle' };
    const direction = detect_direction(normalized);
    if (direction && tokens.length <= 5) return { type: 'orientation', direction };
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
