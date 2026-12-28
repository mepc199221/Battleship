import type { es } from './textos/es';
import type { idioma } from './idiomas';

/** Diccionario de un idioma: clave `<area>.<pantalla>.<elemento>` → plantilla con marcadores `{param}`. */
export type diccionario = Readonly<Record<string, string>>;

export type clave_texto = keyof typeof es;

type marcadores<S extends string> = S extends `${string}{${infer P}}${infer R}` ? P | marcadores<R> : never;
type params_de<K extends clave_texto> = marcadores<(typeof es)[K]>;
/** Si la plantilla tiene marcadores, `params` es obligatorio y exacto; si no tiene, no se admite. */
export type argumentos<K extends clave_texto> = [params_de<K>] extends [never] ? [] : [params: Record<params_de<K>, string | number>];

/** Claves cuya plantilla no tiene marcadores: las únicas que admiten una variable de tipo `clave_sin_params` en `t(clave)`. */
export type clave_sin_params = { [K in clave_texto]: [params_de<K>] extends [never] ? K : never }[clave_texto];

/** Claves con plural: `moneda.nombre_one` + `moneda.nombre_other` → base `moneda.nombre`. */
export type base_plural = { [K in clave_texto]: K extends `${infer B}_other` ? B : never }[clave_texto];

export function interpolar(plantilla: string, params?: Readonly<Record<string, string | number>>): string {
  if (!params) return plantilla;
  return plantilla.replace(/\{(\w+)\}/g, (marcador, nombre: string) => (nombre in params ? String(params[nombre]) : marcador));
}

/** Busca la clave en el idioma activo, luego en español y, si no existe en ninguno, devuelve la propia clave (visible en pruebas). */
export function traducir(dic: diccionario, base: diccionario, clave: string, params?: Readonly<Record<string, string | number>>): string {
  return interpolar(dic[clave] ?? base[clave] ?? clave, params);
}

/** Plural con `Intl.PluralRules`: elige `<base>_<categoría>` y cae a `_other`. `{count}` siempre disponible. */
export function traducir_plural(
  dic: diccionario, base: diccionario, lang: idioma, clave: string, n: number, params?: Readonly<Record<string, string | number>>,
): string {
  const categoria = new Intl.PluralRules(lang).select(n);
  const k = `${clave}_${categoria}` in dic || `${clave}_${categoria}` in base ? `${clave}_${categoria}` : `${clave}_other`;
  return traducir(dic, base, k, { ...params, count: n });
}

/** Pseudo-localización (solo dev/pruebas, `?idioma=pseudo`): acentúa y alarga el texto (~40 %, duplicando vocales) conservando los `{marcadores}` y los saltos de palabra. */
export function pseudo_localizar(texto: string): string {
  const mapa: Record<string, string> = { a: 'à', e: 'é', i: 'î', o: 'õ', u: 'ü', A: 'Å', E: 'È', I: 'Ï', O: 'Ö', U: 'Û' };
  const partes = texto.split(/(\{\w+\})/);
  const cuerpo = partes.map((p) => (p.startsWith('{') ? p : p.replace(/[aeiouAEIOU]/g, (c) => mapa[c] + mapa[c].toLowerCase()))).join('');
  return `[${cuerpo}]`;
}
