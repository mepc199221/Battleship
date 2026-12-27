/**
 * Filtro básico de insultos: enmascara con asteriscos, sin acentos ni mayúsculas, por palabra
 * completa (así «computadora» o «disputa» no se tocan). Lista corta del MVP; se amplía en la segunda etapa.
 */
export const insult_words: readonly string[] = [
  'idiota', 'idiotas', 'imbecil', 'imbeciles', 'estupido', 'estupida', 'estupidos', 'estupidas',
  'tonto', 'tonta', 'tarado', 'tarada', 'gilipollas', 'pendejo', 'pendeja', 'pendejos', 'pendejas',
  'cabron', 'cabrona', 'cabrones', 'puta', 'puto', 'putos', 'putas', 'mierda', 'maricon', 'zorra',
  'hijueputa', 'malparido', 'malparida', 'basura', 'subnormal', 'retrasado', 'retrasada',
];

const insults = new Set(insult_words);

/** Minúsculas y sin marcas diacríticas, carácter a carácter (conserva la longitud de texto NFC). */
export function fold_text(text: string): string {
  return [...text.normalize('NFC')].map((ch) => ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()).join('');
}

export function contains_insult(text: string): boolean {
  return (fold_text(text).match(/[\p{L}\p{N}]+/gu) ?? []).some((w) => insults.has(w));
}

export function mask_insults(text: string): string {
  const nfc = text.normalize('NFC');
  return nfc.replace(/[\p{L}\p{N}]+/gu, (word) => (insults.has(fold_text(word)) ? '*'.repeat([...word].length) : word));
}
