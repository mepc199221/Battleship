/**
 * Partida en curso (anti-recarga): guarda en `localStorage` SOLO estado de juego (tableros, disparos, turno, semilla del
 * enemigo, registro de batalla, país elegido). Nunca ids, correos, tokens ni datos de cuenta.
 *
 * Reglas:
 *  - Una sola clave y una sola partida: guardar otra sustituye a la anterior.
 *  - Versión y caducidad (12 h): lo de otra versión, caducado o corrupto se ignora y se borra sin romper nada.
 *  - La validación al leer es estricta: un JSON con la forma equivocada nunca llega al motor.
 *  - Todo el acceso a `localStorage` va protegido (modo privado, cuota llena, almacenamiento bloqueado).
 */
import type { board, coord, game_state, log_entry, orientation, ship_id, shot_entry } from '../engine/types';
import type { versus_state } from '../engine/versus';
import { board_size } from '../engine/types';

export const clave_partida_en_curso = 'battleship.partida_en_curso';
export const version_partida_en_curso = 1;
export const caducidad_partida_ms = 12 * 60 * 60 * 1000;

export type pantalla_cpu = 'map' | 'placement' | 'battle';

export interface partida_cpu {
  modo: 'cpu';
  /** `name_en` del país elegido (clave del catálogo; no datos personales). */
  pais: string;
  pantalla: pantalla_cpu;
  /** Flota que se está desplegando o ya desplegada. */
  flota?: board;
  direccion?: orientation;
  /** Solo en batalla. */
  juego?: game_state;
  ultimos?: { player: coord | null; enemy: coord | null };
}

export interface partida_versus {
  modo: 'versus';
  juego: versus_state;
}

export interface partida_historia {
  modo: 'historia';
  /** País elegido en el selector (o el de la ruta que corría). */
  pais: string | null;
  /** Había una ruta corriendo: al recargar se reinicia y se avisa. */
  ruta_en_curso: boolean;
}

export type partida_guardada = partida_cpu | partida_versus | partida_historia;

interface sobre {
  version: number;
  guardada_en: number;
  partida: partida_guardada;
}

/* ───────── Validación estricta ───────── */

type obj = Record<string, unknown>;
const es_obj = (x: unknown): x is obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const es_entero = (x: unknown, min: number, max: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max;
const es_num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const es_texto = (x: unknown, max = 400): x is string => typeof x === 'string' && x.length <= max;

const ids_buque: readonly string[] = ['carrier', 'battleship', 'cruiser', 'submarine', 'destroyer'] satisfies ship_id[];

function es_coord(x: unknown): x is coord {
  return es_obj(x) && es_entero(x.row, 0, board_size - 1) && es_entero(x.col, 0, board_size - 1);
}

export function es_tablero_valido(x: unknown): x is board {
  if (!es_obj(x) || !Array.isArray(x.ships) || !es_obj(x.shots)) return false;
  if (x.ships.length > ids_buque.length) return false;
  const usadas = new Set<string>();
  const ids = new Set<string>();
  for (const s of x.ships) {
    if (!es_obj(s) || typeof s.id !== 'string' || !ids_buque.includes(s.id) || ids.has(s.id)) return false;
    ids.add(s.id);
    if (!es_texto(s.name_es, 40) || !es_entero(s.length, 1, 5) || !Array.isArray(s.cells) || s.cells.length !== s.length) return false;
    for (const c of s.cells) {
      if (!es_coord(c)) return false;
      const k = `${c.row},${c.col}`;
      if (usadas.has(k)) return false; // buques solapados: estado imposible
      usadas.add(k);
    }
  }
  for (const [k, v] of Object.entries(x.shots)) {
    if (!/^\d,\d$/.test(k) || (v !== 'water' && v !== 'hit')) return false;
  }
  return true;
}

function es_registro_valido(x: unknown): x is log_entry[] {
  return (
    Array.isArray(x) &&
    x.length <= 2000 &&
    x.every((e) => es_obj(e) && es_entero(e.id, 0, 1e9) && es_num(e.at) && ['system', 'voice', 'player', 'enemy'].includes(e.kind as string) && es_texto(e.text))
  );
}

function es_historial_valido(x: unknown): x is shot_entry[] {
  return (
    Array.isArray(x) &&
    x.length <= 400 &&
    x.every(
      (e) =>
        es_obj(e) &&
        es_entero(e.n, 0, 1e6) &&
        (e.by === 'player' || e.by === 'enemy') &&
        es_texto(e.label, 8) &&
        ['water', 'hit', 'sunk'].includes(e.outcome as string) &&
        (e.ship_name === undefined || es_texto(e.ship_name, 40)),
    )
  );
}

export function es_juego_valido(x: unknown): x is game_state {
  if (!es_obj(x)) return false;
  if (x.phase !== 'battle' || (x.turn !== 'player' && x.turn !== 'enemy')) return false; // solo se guarda la batalla en curso
  if (!es_texto(x.country_name, 80) || !es_entero(x.difficulty, 1, 3)) return false;
  if (!es_tablero_valido(x.player_board) || !es_tablero_valido(x.enemy_board)) return false;
  if (x.player_board.ships.length !== 5 || x.enemy_board.ships.length !== 5) return false; // en batalla las flotas están completas
  if (!es_entero(x.rng_seed, 0, 0xffffffff) || !es_num(x.started_at)) return false;
  if (!es_registro_valido(x.log) || !es_historial_valido(x.shots_history)) return false;
  if (x.learning !== null) {
    if (!es_obj(x.learning) || !Array.isArray(x.learning.attack_prior) || x.learning.attack_prior.length !== board_size * board_size) return false;
    if (!x.learning.attack_prior.every(es_num) || !es_num(x.learning.confidence)) return false;
  }
  const p = x.power_ups;
  return (
    es_obj(p) &&
    es_entero(p.salvo, 0, 99) &&
    es_entero(p.shots_left, 0, 9) &&
    typeof p.salvo_active === 'boolean' &&
    es_entero(p.streak, 0, 999) &&
    es_entero(p.earned, 0, 999)
  );
}

export function es_versus_valido(x: unknown): x is versus_state {
  if (!es_obj(x) || x.phase !== 'battle' || !Array.isArray(x.players)) return false;
  const n = x.players.length;
  if (n < 2 || n > 4) return false;
  const ids = new Set<number>();
  for (const p of x.players) {
    if (!es_obj(p) || !es_entero(p.id, 1, 4) || ids.has(p.id)) return false;
    ids.add(p.id);
    if (!es_texto(p.name, 14) || typeof p.eliminated !== 'boolean' || !es_tablero_valido(p.board) || p.board.ships.length !== 5) return false;
  }
  if (!es_entero(x.current, 0, n - 1) || (x.players[x.current] as obj).eliminated === true) return false;
  if (x.winner_id !== null || !es_entero(x.shots, 0, 1e6) || !es_registro_valido(x.log)) return false;
  const l = x.last_shot;
  if (l !== null) {
    if (!es_obj(l) || !ids.has(l.attacker_id as number) || !ids.has(l.target_id as number) || !es_coord(l.coord)) return false;
    if (!['water', 'hit', 'sunk'].includes(l.outcome as string) || (l.ship_name !== undefined && !es_texto(l.ship_name, 40))) return false;
  }
  return true;
}

/** Valida una partida ya deserializada. Devuelve `null` si algo no cuadra. */
export function validar_partida(x: unknown): partida_guardada | null {
  if (!es_obj(x)) return null;
  if (x.modo === 'cpu') {
    if (!es_texto(x.pais, 60) || !x.pais) return null;
    if (x.pantalla !== 'map' && x.pantalla !== 'placement' && x.pantalla !== 'battle') return null;
    if (x.pantalla === 'map') return { modo: 'cpu', pais: x.pais, pantalla: 'map' };
    if (!es_tablero_valido(x.flota)) return null;
    const direccion: orientation = x.direccion === 'vertical' ? 'vertical' : 'horizontal';
    if (x.pantalla === 'placement') return { modo: 'cpu', pais: x.pais, pantalla: 'placement', flota: x.flota, direccion };
    if (!es_juego_valido(x.juego) || x.flota.ships.length !== 5) return null;
    const u = x.ultimos;
    const ultimos = es_obj(u) && (u.player === null || es_coord(u.player)) && (u.enemy === null || es_coord(u.enemy)) ? { player: u.player as coord | null, enemy: u.enemy as coord | null } : { player: null, enemy: null };
    return { modo: 'cpu', pais: x.pais, pantalla: 'battle', flota: x.flota, direccion, juego: x.juego, ultimos };
  }
  if (x.modo === 'versus') return es_versus_valido(x.juego) ? { modo: 'versus', juego: x.juego } : null;
  if (x.modo === 'historia') {
    if (x.pais !== null && !es_texto(x.pais, 60)) return null;
    return { modo: 'historia', pais: x.pais as string | null, ruta_en_curso: x.ruta_en_curso === true };
  }
  return null;
}

/* ───────── Serialización ───────── */

export function serializar_partida(partida: partida_guardada, ahora: number): string {
  const s: sobre = { version: version_partida_en_curso, guardada_en: ahora, partida };
  return JSON.stringify(s);
}

/** Interpreta un texto guardado. `null` = nada vigente (vacío, corrupto, otra versión, caducado o inválido). */
export function interpretar_partida(texto: string | null, ahora: number): partida_guardada | null {
  if (!texto) return null;
  let crudo: unknown;
  try {
    crudo = JSON.parse(texto);
  } catch {
    return null;
  }
  if (!es_obj(crudo) || crudo.version !== version_partida_en_curso || !es_num(crudo.guardada_en)) return null;
  if (ahora - crudo.guardada_en > caducidad_partida_ms || crudo.guardada_en > ahora + 60_000) return null; // caducada (o con reloj en el futuro)
  return validar_partida(crudo.partida);
}

/* ───────── Almacenamiento ───────── */

function almacen(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Interruptor para pruebas: `?sin_persistencia=1` desactiva guardar y restaurar. */
export function persistencia_activa(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('sin_persistencia') !== '1';
  } catch {
    return true;
  }
}

export function borrar_partida_en_curso(): void {
  try {
    almacen()?.removeItem(clave_partida_en_curso);
  } catch {
    // almacenamiento no disponible: nada que borrar
  }
}

export function guardar_partida_en_curso(partida: partida_guardada, ahora = Date.now()): void {
  try {
    almacen()?.setItem(clave_partida_en_curso, serializar_partida(partida, ahora));
  } catch {
    // cuota llena o bloqueado: se sigue jugando sin persistencia
  }
}

/** Lee la partida vigente; si lo guardado no sirve lo borra para no volver a intentarlo. */
export function leer_partida_en_curso(ahora = Date.now()): partida_guardada | null {
  if (!persistencia_activa()) return null;
  let texto: string | null = null;
  try {
    texto = almacen()?.getItem(clave_partida_en_curso) ?? null;
  } catch {
    return null;
  }
  const partida = interpretar_partida(texto, ahora);
  if (!partida && texto !== null) borrar_partida_en_curso();
  return partida;
}
