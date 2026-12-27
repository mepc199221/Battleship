/**
 * Lógica pura de selección de voces del modo narrativo (sin acceso a `window`, fácil de probar).
 * Solo cuentan las voces en español; la automática prioriza Latinoamérica y las voces neurales/naturales.
 */

export interface voz_info {
  name: string;
  lang: string;
  voiceURI: string;
  localService?: boolean;
}

/** Variantes de español, de más a menos preferida: Latinoamérica primero, España al final. */
const ORDEN_ACENTO = ['es-mx', 'es-419', 'es-us', 'es-co', 'es-ar', 'es-cl', 'es-pe', 'es-ve', 'es-uy', 'es-ec', 'es-bo', 'es-py', 'es-cr', 'es-gt', 'es-pa', 'es-do', 'es-hn', 'es-ni', 'es-sv', 'es-pr', 'es-cu'];

export function normalizar_lang(lang: string): string {
  return lang.toLowerCase().replace('_', '-');
}

export function es_espanol(lang: string): boolean {
  return normalizar_lang(lang).startsWith('es');
}

/** 0 = mejor. Latinoamérica antes que es-ES y que «es» a secas. */
export function rango_acento(lang: string): number {
  const l = normalizar_lang(lang);
  const i = ORDEN_ACENTO.findIndex((p) => l === p || l.startsWith(`${p}-`));
  if (i !== -1) return i;
  if (l === 'es-es' || l.startsWith('es-es-')) return ORDEN_ACENTO.length + 2;
  if (l === 'es') return ORDEN_ACENTO.length + 1;
  return ORDEN_ACENTO.length; // otra variante latinoamericana no listada
}

/** 0 = voz neural/natural (Microsoft «Online (Natural)», Google); 1 = voz local básica. */
export function rango_calidad(v: Pick<voz_info, 'name' | 'localService'>): number {
  const nombre = v.name.toLowerCase();
  if (/natural|online|neural/.test(nombre)) return 0;
  if (nombre.startsWith('google')) return 0;
  return 1;
}

/** Voces en español no descartadas, ordenadas de la mejor a la peor. */
export function filtrar_voces<T extends voz_info>(voces: readonly T[], descartadas: ReadonlySet<string> = new Set()): T[] {
  const vistas = new Set<string>();
  return voces
    .filter((v) => es_espanol(v.lang) && !descartadas.has(v.voiceURI))
    .filter((v) => (vistas.has(v.voiceURI) ? false : (vistas.add(v.voiceURI), true)))
    .sort((a, b) => rango_calidad(a) - rango_calidad(b) || rango_acento(a.lang) - rango_acento(b.lang) || a.name.localeCompare(b.name));
}

/** La voz elegida si sigue disponible; si no, la mejor automática. */
export function elegir_voz<T extends voz_info>(voces: readonly T[], preferida: string | null, descartadas: ReadonlySet<string> = new Set()): T | undefined {
  const lista = filtrar_voces(voces, descartadas);
  return lista.find((v) => v.voiceURI === preferida) ?? lista[0];
}
