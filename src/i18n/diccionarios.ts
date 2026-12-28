import type { idioma } from './idiomas';
import type { diccionario } from './traducir';

const cache = new Map<idioma, diccionario>();

/** Carga perezosa: cada idioma es su propio fragmento del build y solo se descarga el que se usa (más el español de respaldo). */
export async function cargar_diccionario(lang: idioma): Promise<diccionario> {
  const previo = cache.get(lang);
  if (previo) return previo;
  const dic: diccionario = lang === 'en' ? (await import('./textos/en')).en : (await import('./textos/es')).es;
  cache.set(lang, dic);
  return dic;
}
