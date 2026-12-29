/**
 * Memoria de la IA: bitácora de partidas + estadísticas acumuladas ("aprendizaje").
 *
 * IMPORTANTE: este módulo solo usa `import type` para poder ejecutarse tal cual con Node
 * (`scripts/memoria.mjs`), con Vite (plugin de desarrollo) y con el navegador.
 * Las claves del JSON están en español porque el archivo `memoria.json` lo lee una persona.
 */
import type { ai_learning, game_state } from './types';

export const version_memoria = 1;
export const max_partidas_guardadas = 500;
export const partidas_para_confianza_total = 10;

const lado = 10;
const letras = 'ABCDEFGHIJ';

export type resultado_partida = 'victoria' | 'derrota';
export type resultado_disparo = 'agua' | 'impacto' | 'hundido';

export interface barco_registrado {
  id: string;
  nombre: string;
  celdas: string[];
}

export interface disparo_registrado {
  n: number;
  quien: 'jugador' | 'enemigo';
  celda: string;
  resultado: resultado_disparo;
  barco?: string;
}

export interface partida_registrada {
  id: string;
  inicio: string;
  fin: string;
  pais: string;
  nivel: 1 | 2 | 3;
  resultado: resultado_partida;
  /** Disparos que hizo el jugador. */
  turnos: number;
  flota_jugador: barco_registrado[];
  flota_enemiga: barco_registrado[];
  disparos: disparo_registrado[];
  /** Partida de práctica con artículos: la memoria no aprende de ella. */
  practica?: true;
}

export interface estadistica_pais {
  partidas: number;
  victorias_jugador: number;
}

export interface aprendizaje {
  partidas_totales: number;
  victorias_jugador: number;
  derrotas_jugador: number;
  disparos_jugador: number;
  aciertos_jugador: number;
  disparos_enemigo: number;
  aciertos_enemigo: number;
  /** Filas 1-10 × columnas A-J: cuántas veces el jugador colocó un barco en cada celda. */
  mapa_barcos_jugador: number[][];
  /** Filas 1-10 × columnas A-J: cuántas veces el jugador disparó a cada celda. */
  mapa_disparos_jugador: number[][];
  por_pais: Record<string, estadistica_pais>;
}

export interface memoria {
  version: number;
  descripcion: string;
  actualizada: string | null;
  aprendizaje: aprendizaje;
  partidas: partida_registrada[];
}

/* ───────────────────────── Construcción ───────────────────────── */

function matriz_vacia(): number[][] {
  return Array.from({ length: lado }, () => Array<number>(lado).fill(0));
}

export function crear_aprendizaje_vacio(): aprendizaje {
  return {
    partidas_totales: 0,
    victorias_jugador: 0,
    derrotas_jugador: 0,
    disparos_jugador: 0,
    aciertos_jugador: 0,
    disparos_enemigo: 0,
    aciertos_enemigo: 0,
    mapa_barcos_jugador: matriz_vacia(),
    mapa_disparos_jugador: matriz_vacia(),
    por_pais: {},
  };
}

export function crear_memoria_vacia(): memoria {
  return {
    version: version_memoria,
    descripcion:
      'Bitácora de partidas y aprendizaje de la IA enemiga de Batalla Naval. La escribe el juego; no la edites a mano (usa npm run memoria:consolidar).',
    actualizada: null,
    aprendizaje: crear_aprendizaje_vacio(),
    partidas: [],
  };
}

export function indices_de_celda(celda: string): { fila: number; col: number } | null {
  const match = /^([A-J])(10|[1-9])$/.exec(celda);
  if (!match) return null;
  return { fila: Number(match[2]) - 1, col: letras.indexOf(match[1]) };
}

export function celda_de_indices(fila: number, col: number): string {
  return `${letras[col]}${fila + 1}`;
}

const nombre_resultado = { water: 'agua', hit: 'impacto', sunk: 'hundido' } as const;

/** Convierte una partida terminada del motor en un registro de la bitácora. */
export function construir_partida(state: game_state, fin_ms: number): partida_registrada {
  const barcos = (board: game_state['player_board']): barco_registrado[] =>
    board.ships.map((s) => ({ id: s.id, nombre: s.name_es, celdas: s.cells.map((c) => celda_de_indices(c.row, c.col)) }));

  const disparos = state.shots_history.map((entry): disparo_registrado => {
    const registro: disparo_registrado = {
      n: entry.n,
      quien: entry.by === 'player' ? 'jugador' : 'enemigo',
      celda: entry.label,
      resultado: nombre_resultado[entry.outcome],
    };
    if (entry.ship_name) registro.barco = entry.ship_name;
    return registro;
  });

  return {
    id: `p-${state.started_at}`,
    inicio: new Date(state.started_at).toISOString(),
    fin: new Date(fin_ms).toISOString(),
    pais: state.country_name,
    nivel: state.difficulty,
    resultado: state.phase === 'victory' ? 'victoria' : 'derrota',
    turnos: disparos.filter((d) => d.quien === 'jugador').length,
    flota_jugador: barcos(state.player_board),
    flota_enemiga: barcos(state.enemy_board),
    disparos,
    ...(state.practice ? { practica: true as const } : {}),
  };
}

/* ───────────────────────── Aprendizaje ───────────────────────── */

function agregar_partida(a: aprendizaje, p: partida_registrada): void {
  a.partidas_totales += 1;
  if (p.resultado === 'victoria') a.victorias_jugador += 1;
  else a.derrotas_jugador += 1;

  for (const barco of p.flota_jugador) {
    for (const celda of barco.celdas) {
      const i = indices_de_celda(celda);
      if (i) a.mapa_barcos_jugador[i.fila][i.col] += 1;
    }
  }
  for (const disparo of p.disparos) {
    const acierto = disparo.resultado !== 'agua';
    if (disparo.quien === 'jugador') {
      a.disparos_jugador += 1;
      if (acierto) a.aciertos_jugador += 1;
      const i = indices_de_celda(disparo.celda);
      if (i) a.mapa_disparos_jugador[i.fila][i.col] += 1;
    } else {
      a.disparos_enemigo += 1;
      if (acierto) a.aciertos_enemigo += 1;
    }
  }

  const pais = (a.por_pais[p.pais] ??= { partidas: 0, victorias_jugador: 0 });
  pais.partidas += 1;
  if (p.resultado === 'victoria') pais.victorias_jugador += 1;
}

/** Devuelve una memoria nueva con la partida añadida. Es idempotente: un `id` repetido se ignora. */
export function registrar_partida(m: memoria, partida: partida_registrada): memoria {
  if (partida.practica) return m; // práctica con artículos: ni se guarda ni se aprende
  if (m.partidas.some((p) => p.id === partida.id)) return m;
  const aprendizaje_nuevo = structuredClone(m.aprendizaje);
  agregar_partida(aprendizaje_nuevo, partida);
  return {
    ...m,
    actualizada: partida.fin,
    aprendizaje: aprendizaje_nuevo,
    partidas: [...m.partidas, partida].slice(-max_partidas_guardadas),
  };
}

/** Reconstruye el aprendizaje desde cero a partir de las partidas guardadas. */
export function recalcular_aprendizaje(partidas: partida_registrada[]): aprendizaje {
  const a = crear_aprendizaje_vacio();
  for (const p of partidas) agregar_partida(a, p);
  return a;
}

export function confianza_ia(m: memoria): number {
  return Math.min(1, m.aprendizaje.partidas_totales / partidas_para_confianza_total);
}

function normalizar(matriz: number[][]): number[] | null {
  const plano = matriz.flat();
  const maximo = Math.max(...plano);
  return maximo > 0 ? plano.map((v) => v / maximo) : null;
}

/** Dónde suele esconder sus barcos el jugador (0-1 por celda, índice fila*10+col). */
export function prior_ataque(m: memoria): number[] | null {
  return normalizar(m.aprendizaje.mapa_barcos_jugador);
}

/** Dónde suele disparar el jugador (0-1 por celda): la IA evita esconder ahí sus barcos. */
export function prior_defensa(m: memoria): number[] | null {
  return normalizar(m.aprendizaje.mapa_disparos_jugador);
}

/** Conocimiento que se entrega a la IA enemiga al empezar una partida. */
export function crear_aprendizaje_ia(m: memoria | null): ai_learning | null {
  if (!m) return null;
  const confidence = confianza_ia(m);
  const attack_prior = prior_ataque(m);
  if (confidence <= 0 || !attack_prior) return null;
  return { attack_prior, confidence };
}

/* ───────────────────────── Resumen ───────────────────────── */

export interface celda_frecuente {
  celda: string;
  veces: number;
}

export function celdas_mas_frecuentes(matriz: number[][], cantidad: number): celda_frecuente[] {
  const todas: celda_frecuente[] = [];
  matriz.forEach((fila, f) => fila.forEach((veces, c) => veces > 0 && todas.push({ celda: celda_de_indices(f, c), veces })));
  return todas.sort((a, b) => b.veces - a.veces || a.celda.localeCompare(b.celda)).slice(0, cantidad);
}

export interface resumen_memoria {
  partidas_totales: number;
  victorias_jugador: number;
  derrotas_jugador: number;
  tasa_victoria_jugador: number;
  precision_jugador: number;
  precision_enemigo: number;
  confianza: number;
  celdas_favoritas_barcos: celda_frecuente[];
  celdas_favoritas_disparos: celda_frecuente[];
  por_pais: Array<{ pais: string; partidas: number; victorias_jugador: number }>;
}

const razon = (a: number, b: number): number => (b > 0 ? a / b : 0);

export function resumir_memoria(m: memoria): resumen_memoria {
  const a = m.aprendizaje;
  return {
    partidas_totales: a.partidas_totales,
    victorias_jugador: a.victorias_jugador,
    derrotas_jugador: a.derrotas_jugador,
    tasa_victoria_jugador: razon(a.victorias_jugador, a.partidas_totales),
    precision_jugador: razon(a.aciertos_jugador, a.disparos_jugador),
    precision_enemigo: razon(a.aciertos_enemigo, a.disparos_enemigo),
    confianza: confianza_ia(m),
    celdas_favoritas_barcos: celdas_mas_frecuentes(a.mapa_barcos_jugador, 5),
    celdas_favoritas_disparos: celdas_mas_frecuentes(a.mapa_disparos_jugador, 5),
    por_pais: Object.entries(a.por_pais)
      .map(([pais, e]) => ({ pais, ...e }))
      .sort((x, y) => y.partidas - x.partidas || x.pais.localeCompare(y.pais)),
  };
}

/* ───────────────────────── Validación ───────────────────────── */

const es_objeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const es_numero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const es_celda = (v: unknown): v is string => typeof v === 'string' && indices_de_celda(v) !== null;
const nombre_seguro = /^[\p{L}\p{N} .,'()-]{1,60}$/u;

function es_matriz_valida(v: unknown): v is number[][] {
  return Array.isArray(v) && v.length === lado && v.every((fila) => Array.isArray(fila) && fila.length === lado && fila.every(es_numero));
}

function es_flota_valida(v: unknown): boolean {
  return (
    Array.isArray(v) &&
    v.length <= 5 &&
    v.every(
      (b) =>
        es_objeto(b) &&
        typeof b.id === 'string' &&
        b.id.length <= 20 &&
        typeof b.nombre === 'string' &&
        b.nombre.length <= 30 &&
        Array.isArray(b.celdas) &&
        b.celdas.length <= 5 &&
        b.celdas.every(es_celda),
    )
  );
}

export function es_partida_valida(v: unknown): v is partida_registrada {
  if (!es_objeto(v)) return false;
  return (
    typeof v.id === 'string' &&
    /^p-\d{1,16}$/.test(v.id) &&
    typeof v.inicio === 'string' &&
    v.inicio.length <= 40 &&
    typeof v.fin === 'string' &&
    v.fin.length <= 40 &&
    typeof v.pais === 'string' &&
    nombre_seguro.test(v.pais) &&
    (v.nivel === 1 || v.nivel === 2 || v.nivel === 3) &&
    (v.resultado === 'victoria' || v.resultado === 'derrota') &&
    es_numero(v.turnos) &&
    es_flota_valida(v.flota_jugador) &&
    es_flota_valida(v.flota_enemiga) &&
    Array.isArray(v.disparos) &&
    v.disparos.length <= 200 &&
    v.disparos.every(
      (d) =>
        es_objeto(d) &&
        es_numero(d.n) &&
        (d.quien === 'jugador' || d.quien === 'enemigo') &&
        es_celda(d.celda) &&
        (d.resultado === 'agua' || d.resultado === 'impacto' || d.resultado === 'hundido') &&
        (d.barco === undefined || (typeof d.barco === 'string' && d.barco.length <= 30)),
    )
  );
}

export function es_memoria_valida(v: unknown): v is memoria {
  if (!es_objeto(v) || v.version !== version_memoria || !Array.isArray(v.partidas) || !es_objeto(v.aprendizaje)) return false;
  const a = v.aprendizaje;
  const contadores = ['partidas_totales', 'victorias_jugador', 'derrotas_jugador', 'disparos_jugador', 'aciertos_jugador', 'disparos_enemigo', 'aciertos_enemigo'];
  return (
    contadores.every((k) => es_numero(a[k])) &&
    es_matriz_valida(a.mapa_barcos_jugador) &&
    es_matriz_valida(a.mapa_disparos_jugador) &&
    es_objeto(a.por_pais) &&
    Object.entries(a.por_pais).every(([pais, e]) => nombre_seguro.test(pais) && es_objeto(e) && es_numero(e.partidas) && es_numero(e.victorias_jugador)) &&
    v.partidas.every(es_partida_valida)
  );
}

/* ───────────────────────── Serialización ───────────────────────── */

/** JSON legible: matrices en una línea por fila y cada disparo/barco en una sola línea. */
export function serializar_memoria(m: memoria): string {
  return (
    JSON.stringify(m, null, 2)
      .replace(/\[\n([^[\]{}]*?)\n\s*\]/g, (_todo, interior: string) => `[${interior.split('\n').map((l) => l.trim()).join(' ')}]`)
      .replace(/\{\n([^{}]*?)\n\s*\}/g, (_todo, interior: string) => `{ ${interior.split('\n').map((l) => l.trim()).join(' ')} }`) + '\n'
  );
}
