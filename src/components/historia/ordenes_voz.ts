import { proyectar, type carril, type objeto_sim, type tipo_objeto } from '../../engine/historia';

/** Qué se quiere derribar: el objeto más próximo al barco o el más próximo de un tipo concreto. */
export type objetivo_voz = 'cercano' | tipo_objeto;

/** Nombres cortos del motor del Escudo y de los poderes elementales. */
export type poder_voz = 'escudo' | 'fuego' | 'hielo' | 'rayo' | 'corrosion';

export type orden_voz =
  | { tipo: 'carril'; carril: carril }
  | { tipo: 'disparar'; objetivo: objetivo_voz }
  | { tipo: 'radio' }
  /** Escudo o poder elemental. En Rayo y Corrosión, `objetivo` dice a qué apuntar (por defecto el más cercano). */
  | { tipo: 'poder'; poder: poder_voz; objetivo: objetivo_voz }
  | { tipo: 'pausa' }
  | { tipo: 'continuar' }
  | { tipo: 'desconocida'; texto: string };

/** Minúsculas, sin tildes ni signos y con espacios simples (el reconocedor devuelve «Dispará al misil.», «¡Fuego!»…). */
export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const verbos_fuego = new Set([
  'dispara', 'disparar', 'dispare', 'disparen', 'disparo', 'fuego', 'ataca', 'atacar', 'ataque', 'derriba', 'derribar', 'derribe',
  'destruye', 'destruir', 'destruya', 'elimina', 'eliminar', 'hunde', 'hundir', 'tira', 'tirar', 'lanza', 'lanzar', 'cañonazo', 'canonazo',
]);
const palabras_misil = new Set(['misil', 'misiles', 'cohete', 'cohetes', 'proyectil', 'proyectiles', 'torpedo']);
const palabras_barco = new Set(['barco', 'barcos', 'buque', 'buques', 'nave', 'naves', 'embarcacion', 'embarcaciones', 'lancha', 'lanchas', 'navio']);
const palabras_roca = new Set(['roca', 'rocas', 'piedra', 'piedras', 'penasco', 'penascos', 'escollo', 'escollos', 'arrecife']);
const palabras_jefe = new Set(['jefe', 'portaaviones', 'acorazado']);
const palabras_cercano = new Set(['cercano', 'cercana', 'proximo', 'proxima', 'cerca', 'inmediato']);
/** «Radio», «usa el radio», «ráfaga»: lanza la ráfaga de 4 misiles de la bodega. */
const palabras_radio = new Set(['radio', 'radios', 'rafaga', 'rafagas']);
const palabras_escudo = new Set(['escudo', 'escudos', 'blindaje', 'proteccion', 'proteger', 'protege']);
const palabras_hielo = new Set(['hielo', 'hielos', 'congela', 'congelar', 'congele', 'helar', 'hiela']);
const palabras_rayo = new Set(['rayo', 'rayos', 'relampago', 'trueno']);
const palabras_corrosion = new Set(['corrosion', 'corroe', 'corroer', 'corroa', 'acido', 'oxida', 'oxidar']);
/** «Fuego» a secas es disparar (¡Fuego!); el poder pide una palabra propia o un acompañante: «poder de fuego», «usa fuego»... */
const palabras_fuego_poder = new Set(['incendiaria', 'incendiarias', 'incendiario', 'incendia', 'incendiar', 'incendie', 'municion', 'quema', 'quemar', 'queme', 'llamas']);
const acompanantes_fuego = new Set(['poder', 'usa', 'usar', 'use', 'activa', 'activar', 'active', 'elemental']);
const izquierda = new Set(['izquierda', 'izquierdo', 'izq', 'babor']);
const derecha = new Set(['derecha', 'derecho', 'der', 'estribor']);
const centro = new Set(['centro', 'medio', 'central', 'centrar', 'centra', 'centrate', 'centre']);
const palabras_pausa = new Set(['pausa', 'pausar', 'pause', 'pausen', 'detente', 'detener', 'deten', 'espera', 'espere']);
const palabras_continuar = new Set(['continuar', 'continua', 'continue', 'continuemos', 'reanuda', 'reanudar', 'reanude', 'reanudemos', 'sigue', 'seguir', 'sigamos', 'reanudacion']);

const tiene = (tokens: string[], conjunto: Set<string>) => tokens.some((t) => conjunto.has(t));

/** Qué poder se pide (o `null`). Si se piden dos, no se adivina. */
function poder_de(tokens: string[]): poder_voz | null {
  const pedidos: poder_voz[] = [];
  if (tiene(tokens, palabras_escudo)) pedidos.push('escudo');
  if (tiene(tokens, palabras_hielo)) pedidos.push('hielo');
  if (tiene(tokens, palabras_rayo)) pedidos.push('rayo');
  if (tiene(tokens, palabras_corrosion)) pedidos.push('corrosion');
  if (tiene(tokens, palabras_fuego_poder) || (tokens.includes('fuego') && tiene(tokens, acompanantes_fuego))) pedidos.push('fuego');
  return pedidos.length === 1 ? pedidos[0] : null;
}

/** Tipo de objetivo nombrado en la frase: ninguno = el más cercano; varios = ambiguo. */
function tipo_pedido(tokens: string[]): objetivo_voz | 'varios' {
  const tipos: objetivo_voz[] = [];
  if (tiene(tokens, palabras_misil)) tipos.push('misil');
  if (tiene(tokens, palabras_barco)) tipos.push('barco');
  if (tiene(tokens, palabras_roca)) tipos.push('roca');
  if (tiene(tokens, palabras_jefe)) tipos.push('jefe');
  return tipos.length > 1 ? 'varios' : (tipos[0] ?? 'cercano');
}

/** Interpreta una frase dicha en español. Pura: no toca la partida. */
export function analizar_orden(texto: string): orden_voz {
  const limpio = normalizar(texto);
  const tokens = limpio.split(' ').filter(Boolean);
  if (!tokens.length) return { tipo: 'desconocida', texto: texto.trim() };

  // «Alto el fuego» es parar, no disparar.
  if (tokens.includes('alto') && tokens.includes('fuego')) return { tipo: 'pausa' };
  if (tiene(tokens, palabras_pausa)) return { tipo: 'pausa' };
  if (tiene(tokens, palabras_continuar)) return { tipo: 'continuar' };

  if (tiene(tokens, palabras_radio)) return { tipo: 'radio' };

  const poder = poder_de(tokens);
  if (poder) {
    const objetivo = tipo_pedido(tokens);
    if (objetivo === 'varios') return { tipo: 'desconocida', texto: texto.trim() };
    return { tipo: 'poder', poder, objetivo };
  }

  if (tiene(tokens, verbos_fuego)) {
    // «Dispara al barco / a la roca / al misil»: el tipo manda; si se piden varios, no se adivina.
    const tipos: objetivo_voz[] = [];
    if (tiene(tokens, palabras_misil)) tipos.push('misil');
    if (tiene(tokens, palabras_barco)) tipos.push('barco');
    if (tiene(tokens, palabras_roca)) tipos.push('roca');
    if (tiene(tokens, palabras_jefe)) tipos.push('jefe');
    if (tipos.length > 1) return { tipo: 'desconocida', texto: texto.trim() };
    return { tipo: 'disparar', objetivo: tipos[0] ?? 'cercano' };
  }

  const lados: carril[] = [];
  if (tiene(tokens, izquierda)) lados.push(-1);
  if (tiene(tokens, derecha)) lados.push(1);
  if (tiene(tokens, centro)) lados.push(0);
  if (lados.length === 1) return { tipo: 'carril', carril: lados[0] };

  // «El más cercano» a secas equivale a disparar al más cercano.
  if (lados.length === 0 && tiene(tokens, palabras_cercano)) return { tipo: 'disparar', objetivo: 'cercano' };
  return { tipo: 'desconocida', texto: texto.trim() };
}

/** Amenaza al desempatar objetos casi a la misma distancia: misil antes que barco, barco antes que roca (el jefe entre ambos). */
const amenaza: Record<tipo_objeto, number> = { misil: 3, barco: 2, jefe: 1.5, roca: 1 };
/** Dos objetos con `y` más cerca que esto se consideran igual de próximos. */
const empate_y = 0.015;

/**
 * Elige el objetivo: el de mayor `y` en pantalla (el más próximo al barco); si hay varios casi a la misma
 * distancia, el más amenazante. Con un tipo, el más próximo de ese tipo. `null` si no hay ninguno.
 */
export function elegir_objetivo<T extends Pick<objeto_sim, 'x' | 'z' | 'tipo' | 'id'>>(objetos: readonly T[], objetivo: objetivo_voz): T | null {
  let mejor: T | null = null;
  let mejor_y = -Infinity;
  for (const o of objetos) {
    if (objetivo !== 'cercano' && o.tipo !== objetivo) continue;
    const y = proyectar(o).y;
    if (!mejor) {
      mejor = o;
      mejor_y = y;
      continue;
    }
    const mas_cerca = y > mejor_y + empate_y;
    const empate = Math.abs(y - mejor_y) <= empate_y;
    if (mas_cerca || (empate && (amenaza[o.tipo] > amenaza[mejor.tipo] || (amenaza[o.tipo] === amenaza[mejor.tipo] && y > mejor_y)))) {
      mejor = o;
      mejor_y = y;
    }
  }
  return mejor;
}

export const nombre_objetivo: Record<objetivo_voz, string> = { cercano: 'al más cercano', misil: 'al misil', barco: 'al barco', roca: 'a la roca', jefe: 'al jefe' };

/** Órdenes disponibles (ayuda plegable en pantalla). */
export const ayuda_ordenes: { frase: string; efecto: string }[] = [
  { frase: '«izquierda», «a la izquierda»', efecto: 'Carril izquierdo' },
  { frase: '«derecha», «mueve a la derecha»', efecto: 'Carril derecho' },
  { frase: '«centro», «al medio»', efecto: 'Carril central' },
  { frase: '«dispara», «fuego», «ataca»', efecto: 'Dispara al objeto más cercano' },
  { frase: '«dispara al misil / al barco / a la roca»', efecto: 'Dispara al más cercano de ese tipo' },
  { frase: '«radio», «usa el radio», «ráfaga»', efecto: 'Lanza la ráfaga de 4 misiles (si hay Radio en la bodega)' },
  { frase: '«escudo», «activa el escudo»', efecto: 'Activa el Escudo (absorbe 2 impactos)' },
  { frase: '«hielo», «ola de hielo»', efecto: 'Ralentiza todo a la mitad durante 6 s' },
  { frase: '«poder de fuego», «munición incendiaria»', efecto: 'Tus disparos queman durante 12 s («fuego» solo dispara)' },
  { frase: '«rayo», «rayo al jefe»', efecto: 'Rayo sobre el objetivo más cercano (o del tipo pedido)' },
  { frase: '«corrosión», «corrosión al barco»', efecto: 'Corrosión sobre el objetivo más cercano (o del tipo pedido)' },
  { frase: '«pausa» · «continuar»', efecto: 'Pausa o reanuda la ruta' },
];
