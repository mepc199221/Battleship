import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { guardar_idioma, leer_idioma_guardado } from './almacen';
import { cargar_diccionario } from './diccionarios';
import { con_prefijo, idioma_por_defecto, prefijo_de_ruta, prefijos_activos, resolver_idioma, type idioma } from './idiomas';
import { pseudo_localizar, traducir, traducir_plural, type argumentos, type base_plural, type clave_texto, type diccionario } from './traducir';

/** Todo lo necesario para pintar en un idioma. Se prepara ANTES de montar React (no hay parpadeo de idioma). */
export interface estado_idioma {
  idioma: idioma;
  dic: diccionario;
  /** Español: respaldo de cualquier clave que falte en el idioma activo. */
  base: diccionario;
  /** Pseudo-localización: solo en desarrollo y pruebas (`?idioma=pseudo`). */
  pseudo: boolean;
}

async function cargar_estado(lang: idioma, pseudo = false): Promise<estado_idioma> {
  const [dic, base] = await Promise.all([cargar_diccionario(lang), cargar_diccionario(idioma_por_defecto)]);
  return { idioma: lang, dic, base, pseudo };
}

/** Resuelve el idioma de esta visita (prefijo > guardado > navegador > español) y descarga su diccionario. No escribe nada. */
export async function preparar_idioma(): Promise<estado_idioma> {
  const pseudo = !import.meta.env.PROD && new URLSearchParams(window.location.search).get('idioma') === 'pseudo';
  const lang = resolver_idioma({ prefijo: prefijo_de_ruta(window.location.pathname), guardado: leer_idioma_guardado(), navegador: navigator.languages?.length ? navigator.languages : navigator.language });
  return cargar_estado(pseudo ? 'es' : lang, pseudo);
}

interface valor_contexto {
  idioma: idioma;
  pseudo: boolean;
  t: <K extends clave_texto>(clave: K, ...args: argumentos<K>) => string;
  /** Plural por `Intl.PluralRules`: `tp('moneda.nombre', 3)` elige `moneda.nombre_one|_other`. */
  tp: (clave: base_plural, n: number, params?: Record<string, string | number>) => string;
  /** Cambia el idioma: lo guarda (elección explícita), recarga el diccionario y, en la web, escribe el prefijo en la URL. Sin recargar la página. */
  cambiar_idioma: (nuevo: idioma) => Promise<void>;
}

const Contexto = createContext<valor_contexto | null>(null);

export function IdiomaProvider({ inicial, children }: { inicial: estado_idioma; children: ReactNode }) {
  const [estado, set_estado] = useState(inicial);
  const { idioma: lang, dic, base, pseudo } = estado;

  const t = useCallback(
    (clave: string, params?: Record<string, string | number>) => {
      const texto = traducir(dic, base, clave, params);
      return pseudo ? pseudo_localizar(texto) : texto;
    },
    [dic, base, pseudo],
  );
  const tp = useCallback(
    (clave: string, n: number, params?: Record<string, string | number>) => {
      const texto = traducir_plural(dic, base, lang, clave, n, params);
      return pseudo ? pseudo_localizar(texto) : texto;
    },
    [dic, base, lang, pseudo],
  );

  const cambiar_idioma = useCallback(async (nuevo: idioma) => {
    guardar_idioma(nuevo);
    set_estado(await cargar_estado(nuevo));
    if (prefijos_activos()) {
      const { pathname, search, hash } = window.location;
      const destino = con_prefijo(pathname, nuevo) + search + hash;
      if (pathname !== con_prefijo(pathname, nuevo)) window.history.replaceState(window.history.state, '', destino);
    }
  }, []);

  // <html lang>, <title> y descripción siguen al idioma activo.
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t('meta.titulo');
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('meta.descripcion'));
  }, [lang, t]);

  const valor = useMemo(() => ({ idioma: lang, pseudo, t, tp, cambiar_idioma }) as valor_contexto, [lang, pseudo, t, tp, cambiar_idioma]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

function usar(): valor_contexto {
  const v = useContext(Contexto);
  if (!v) throw new Error('useT/useIdioma se usan dentro de <IdiomaProvider>');
  return v;
}

/** `t('clave', { param })` y `tp('clave', n)`. */
export function useT(): Pick<valor_contexto, 't' | 'tp'> {
  const { t, tp } = usar();
  return { t, tp };
}

export function useIdioma(): Pick<valor_contexto, 'idioma' | 'cambiar_idioma' | 'pseudo'> {
  const { idioma, cambiar_idioma, pseudo } = usar();
  return { idioma, cambiar_idioma, pseudo };
}

/** `t` si hay `<IdiomaProvider>`; `null` en bancos de prueba o antes de montar el idioma (el llamador usa su texto por defecto). */
export function useTOpcional(): valor_contexto['t'] | null {
  return useContext(Contexto)?.t ?? null;
}

/** Idioma activo, o español si no hay `<IdiomaProvider>` (bancos de prueba, componentes que también corren aislados). */
export function useIdiomaOpcional(): idioma {
  return useContext(Contexto)?.idioma ?? 'es';
}
