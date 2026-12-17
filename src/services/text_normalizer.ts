/** Minúsculas, sin acentos ni puntuación, con letras y dígitos separados ("b4" -> "b 4"). */
export function normalize_text(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/([a-z])(\d)/g, '$1 $2')
    .replace(/(\d)([a-z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

export function slugify(text: string): string {
  return normalize_text(text).replace(/ /g, '-');
}
