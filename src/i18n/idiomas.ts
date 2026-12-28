/** Idiomas de la interfaz y resolución del idioma activo. Funciones puras: sin DOM ni almacenamiento (ver `almacen.ts`). */

/** Lista cerrada. Añadir un idioma = añadirlo aquí, crear su diccionario en `textos/` y registrarlo en `diccionarios.ts`. */
export const idiomas = ['es', 'en'] as const;
export type idioma = (typeof idiomas)[number];

export const idioma_por_defecto: idioma = 'es';
/** Única clave de `localStorage` del sistema de idiomas: independiente de la sesión y de los demás ajustes. */
export const clave_almacen = 'battleship.idioma';

/** Nombre de cada idioma en su propio idioma (no se traduce: quien no lee la interfaz debe reconocer el suyo). */
export const nombre_propio: Record<idioma, string> = { es: 'Español', en: 'English' };

export const es_idioma = (valor: unknown): valor is idioma => typeof valor === 'string' && (idiomas as readonly string[]).includes(valor);

/** `es-MX` → `es`, `en-GB` → `en`; cualquier otro (o vacío) → `null`. */
export function idioma_de_navegador(lang: string | readonly string[] | null | undefined): idioma | null {
  const lista = typeof lang === 'string' ? [lang] : [...(lang ?? [])];
  for (const l of lista) {
    const base = l.trim().toLowerCase().split(/[-_]/)[0];
    if (es_idioma(base)) return base;
  }
  return null;
}

const patron_prefijo = /^\/(es|en)(?=\/|$)/;

/** Prefijo de idioma de una ruta (`/en/sala/ABC` → `en`), o `null` si no tiene o no es válido (`/fr/`). */
export function prefijo_de_ruta(pathname: string): idioma | null {
  const m = patron_prefijo.exec(pathname);
  return m && es_idioma(m[1]) ? m[1] : null;
}

/** La ruta sin su prefijo de idioma (`/en/sala/ABC` → `/sala/ABC`, `/en` → `/`). */
export function quitar_prefijo(pathname: string): string {
  const resto = pathname.replace(patron_prefijo, '');
  return resto === '' ? '/' : resto;
}

/** La ruta con el prefijo del idioma dado, sustituyendo el que tuviera (`/sala/ABC` + `en` → `/en/sala/ABC`). */
export function con_prefijo(pathname: string, lang: idioma): string {
  const sin = quitar_prefijo(pathname);
  return sin === '/' ? `/${lang}/` : `/${lang}${sin}`;
}

/**
 * Orden: prefijo válido de la ruta (solo gobierna esa visita), idioma guardado, idioma del navegador y, si nada
 * coincide, español. Un valor fuera de la lista cerrada se ignora.
 */
export function resolver_idioma(entrada: { prefijo?: unknown; guardado?: unknown; navegador?: string | readonly string[] | null }): idioma {
  if (es_idioma(entrada.prefijo)) return entrada.prefijo;
  if (es_idioma(entrada.guardado)) return entrada.guardado;
  return idioma_de_navegador(entrada.navegador) ?? idioma_por_defecto;
}

/** ¿Se escriben prefijos de idioma en la URL? Solo en la web servida desde la raíz (no en `file://`, Capacitor ni `base './'`). */
export const prefijos_activos = (base: string = import.meta.env?.BASE_URL ?? '/'): boolean => base === '/';
