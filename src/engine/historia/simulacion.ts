import {
  corrosion_tick_ms, corrosion_dano_tick, escudo_impactos, fuego_activo_ms, fuego_dano_tick, fuego_quema_ms, fuego_tick_ms, golpes_rayo,
  hielo_duracion_ms, hielo_factor, poder_enfriamiento_ms, ticks_corrosion, tipos_poder, type tipo_poder,
} from '../artefactos/elementos.js';
import { generar_ruta } from './rutas.js';
import { calcular_estrellas, calcular_puntos } from './puntuacion.js';
import {
  bodega_max,
  caja_velocidad,
  casco_inicial,
  casco_max,
  radio_dano,
  radio_enfriamiento_ms,
  radio_misiles,
  reparacion_casco,
  reparacion_enfriamiento_ms,
  type caja_ruta,
  type tipo_caja,
  dt_s,
  fichas,
  prorroga_jefe_s,
  recarga_ms,
  tiempo_paso_ms,
  vida_para,
  type aparicion,
  type carril,
  type equipo_ruta,
  type nivel_ruta,
  type ResultadoRuta,
  type ruta,
  type tipo_equipo,
  type tipo_objeto,
} from './tipos.js';

export interface objeto_sim {
  id: number;
  tipo: tipo_objeto;
  vida: number;
  vida_max: number;
  /** Profundidad: 1 = horizonte, 0 = el barco. */
  z: number;
  /** Posición lateral en unidades de carril. */
  x: number;
  /** Carril de origen / fase (barcos) / posición lateral de salida y destino (misiles). */
  x0: number;
  x1: number;
  fase: number;
  edad_s: number;
  z0: number;
  proximo_misil_s: number;
  /** Misil del jefe que ya volaba cuando se usó el Hielo: no se frena. */
  inmune_hielo?: boolean;
  /** Fuego: instante (ms) del próximo daño y del fin de la quemadura. */
  quema_prox_ms?: number;
  quema_fin_ms?: number;
  /** Corrosión: instante del próximo daño y golpes que le quedan. */
  corr_prox_ms?: number;
  corr_restantes?: number;
}

/** Caja de recompensa en vuelo (visible mientras viaja; se recoge o se pierde al llegar a la línea del barco). */
export interface caja_sim {
  id: number;
  tipo: tipo_caja;
  carril: carril;
  /** Profundidad: 1 = horizonte, 0 = el barco. */
  z: number;
  /** Posición lateral (= carril). */
  x: number;
}

export type evento_sim =
  | { tipo: 'recogida'; id: number; caja: tipo_caja; x: number; y: number }
  | { tipo: 'caja_perdida'; id: number; caja: tipo_caja }
  | { tipo: 'radio'; impactos: { id: number; x: number; y: number }[] }
  | { tipo: 'escudo_activado'; impactos: number }
  | { tipo: 'escudo_absorbe'; id: number; objeto: tipo_objeto; x: number; y: number; restantes: number }
  | { tipo: 'fuego_activado'; hasta_ms: number }
  | { tipo: 'hielo_activado'; hasta_ms: number }
  | { tipo: 'rayo'; impactos: { id: number; x: number; y: number; dano: number }[] }
  | { tipo: 'corrosion_activada'; id: number; x: number; y: number }
  | { tipo: 'quemadura'; id: number; x: number; y: number }
  | { tipo: 'corrosion_dano'; id: number; x: number; y: number }
  | { tipo: 'disparo'; x: number; y: number; acierto: boolean; id?: number }
  | { tipo: 'derribo'; id: number; objeto: tipo_objeto; x: number; y: number }
  | { tipo: 'choque'; id: number; objeto: tipo_objeto; x: number; y: number }
  | { tipo: 'esquive'; id: number };

export interface pantalla_objeto {
  x: number;
  y: number;
  rx: number;
  ry: number;
}

/** Tope de cambios de carril que se registran (el servidor rechaza listas largas). */
export const max_cambios_carril = 300;
const horizonte = 0.4;
const alto_mar = 0.46;
const colision = 0.75;
const velocidad_carril = 4;
const z_espera_jefe = 0.3;
const z_misil_jefe = 0.4;
const velocidad_misil_jefe = 0.22;
const amplitud_barco = 0.6;
const frecuencia_barco = 0.8;

/** Posición del barco propio en pantalla (normalizada) para una posición lateral dada. */
export function pantalla_barco(x_lateral: number): { x: number; y: number } {
  return { x: 0.5 + x_lateral * 0.3, y: horizonte + alto_mar };
}

/** Proyección fija (común al cliente y al servidor) de un objeto a coordenadas normalizadas de pantalla. */
export function proyectar(o: Pick<objeto_sim, 'x' | 'z' | 'tipo'>): pantalla_objeto {
  const cerca = 1 - o.z;
  const rx = fichas[o.tipo].radio * (0.04 + 0.07 * cerca);
  return { x: 0.5 + o.x * (0.1 + 0.2 * cerca), y: horizonte + alto_mar * cerca, rx, ry: rx * 1.45 };
}

/** Proyección de una caja (misma que la de los obstáculos; radio visual fijo de 1). */
export function proyectar_caja(c: Pick<caja_sim, 'x' | 'z'>): pantalla_objeto {
  const cerca = 1 - c.z;
  const rx = 0.04 + 0.07 * cerca;
  return { x: 0.5 + c.x * (0.1 + 0.2 * cerca), y: horizonte + alto_mar * cerca, rx, ry: rx * 1.45 };
}

/**
 * Simulación de una ruta con paso fijo de 1/60 s. Es la misma que reejecuta el servidor:
 * el cliente la avanza en vivo y registra los eventos exactos que luego se envían.
 */
export class Simulacion {
  readonly ruta: ruta;
  readonly nivel: nivel_ruta;
  objetos: objeto_sim[] = [];
  eventos: evento_sim[] = [];
  paso_n = 0;
  casco = casco_inicial;
  puntos_objetos = 0;
  disparos = 0;
  aciertos = 0;
  /** Cajas visibles (el cliente las dibuja como los obstáculos). */
  cajas: caja_sim[] = [];
  /** Radios guardados (máximo 2). */
  bodega = 0;
  recogidos = { reparacion: 0, radio: 0 };
  radios_usados = 0;
  /** Reparaciones equipadas aún sin usar y usadas. */
  reparaciones = 0;
  reparaciones_usadas = 0;
  completada = false;
  derrota = false;
  duracion_ms = 0;
  x_barco = 0;
  carril_actual: carril = 0;
  /** Eventos aceptados (lo que se envía al servidor). */
  registro_disparos: { t: number; x: number; y: number }[] = [];
  registro_carriles: { t: number; c: carril }[] = [];
  /** Usos aceptados (lo que se envía): Radio sin `item`; el resto con `item`; Rayo y Corrosión con `x`,`y`. */
  registro_usos: { t: number; item?: Exclude<tipo_equipo, 'radio'>; x?: number; y?: number }[] = [];
  /** Escudo y poderes elementales equipados aún sin usar (1 unidad por ruta como máximo). */
  reservas: Record<'escudo' | tipo_poder, number> = { escudo: 0, fuego: 0, hielo: 0, rayo: 0, corrosion: 0 };
  escudos_usados = 0;
  poderes_usados: Record<tipo_poder, number> = { fuego: 0, hielo: 0, rayo: 0, corrosion: 0 };
  /** Impactos que el Escudo activo aún absorberá. */
  escudo_restante = 0;
  impactos_absorbidos = 0;
  /** Fin (ms) del Fuego activo y del Hielo activo (0 = inactivos). */
  fuego_hasta_ms = 0;
  hielo_hasta_ms = 0;
  private ultimo_poder_ms = -Infinity;
  private ultimo_rep_ms = -Infinity;
  private ultimo_uso_ms = -Infinity;
  private siguiente_caja = 0;
  private ultimo_disparo_ms = -Infinity;
  private siguiente = 0;
  private jefe_creado = false;
  private id_extra: number;

  constructor(semilla: number, nivel: nivel_ruta, equipo?: equipo_ruta) {
    this.nivel = nivel;
    // Equipo comprado: el Radio entra en la bodega al inicio (tope 2 junto a los recogibles); la Reparación queda en reserva.
    if (equipo) {
      this.bodega = Math.min(bodega_max, Math.max(0, Math.floor(equipo.radio ?? 0)));
      this.reparaciones = Math.max(0, Math.floor(equipo.reparacion ?? 0));
      for (const k of ['escudo', ...tipos_poder] as const) this.reservas[k] = Math.min(1, Math.max(0, Math.floor(equipo[k] ?? 0)));
    }
    this.ruta = generar_ruta(semilla, nivel);
    this.id_extra = this.ruta.apariciones.length + 2;
  }

  get t_ms(): number {
    return tiempo_paso_ms(this.paso_n);
  }
  get terminada(): boolean {
    return this.completada || this.derrota;
  }
  get jefe(): objeto_sim | undefined {
    return this.objetos.find((o) => o.tipo === 'jefe');
  }

  cambiar_carril(c: number): boolean {
    if (this.terminada || (c !== -1 && c !== 0 && c !== 1) || c === this.carril_actual || this.registro_carriles.length >= max_cambios_carril) return false;
    this.carril_actual = c;
    this.registro_carriles.push({ t: this.t_ms, c });
    return true;
  }

  /** ¿Se puede usar el Radio ahora? (hay uno en la bodega, enfriamiento cumplido y la ruta sigue). */
  get puede_radio(): boolean {
    return !this.terminada && this.bodega > 0 && this.t_ms - this.ultimo_uso_ms >= radio_enfriamiento_ms;
  }

  get puede_reparar(): boolean {
    return !this.terminada && this.reparaciones > 0 && this.t_ms - this.ultimo_rep_ms >= reparacion_enfriamiento_ms;
  }

  /** Usa una Reparación equipada: +2 de casco con tope 5. Sin existencias o en enfriamiento no hace nada (devuelve false). */
  usar_reparacion(): boolean {
    if (!this.puede_reparar) return false;
    this.reparaciones--;
    this.reparaciones_usadas++;
    this.ultimo_rep_ms = this.t_ms;
    this.registro_usos.push({ t: this.t_ms, item: 'reparacion' });
    this.casco = Math.min(casco_max, this.casco + reparacion_casco);
    return true;
  }

  /**
   * Usa un Radio: ráfaga de `radio_misiles` (4) misiles de `radio_dano` (2) de daño. Objetivos = obstáculos en pantalla
   * salvo el jefe, ordenados del más próximo al barco (menor z, luego menor id). Con m = min(4, n) objetivos, el misil i
   * va al objetivo i mod m (si hay menos de 4, se concentran en los más próximos). Los derribos dan los puntos del
   * obstáculo pero no cuentan como disparos ni aciertos. Sin Radio o en enfriamiento no hace nada (devuelve false).
   */
  usar_radio(): boolean {
    if (!this.puede_radio) return false;
    this.bodega--;
    this.radios_usados++;
    this.ultimo_uso_ms = this.t_ms;
    this.registro_usos.push({ t: this.t_ms });
    const objetivos = this.objetos.filter((o) => o.tipo !== 'jefe').sort((a, b) => a.z - b.z || a.id - b.id).slice(0, radio_misiles);
    const impactos: { id: number; x: number; y: number }[] = [];
    const dano = new Map<number, number>();
    for (let i = 0; i < radio_misiles && objetivos.length > 0; i++) {
      const o = objetivos[i % objetivos.length];
      dano.set(o.id, (dano.get(o.id) ?? 0) + radio_dano);
      const p = proyectar(o);
      impactos.push({ id: o.id, x: p.x, y: p.y });
    }
    this.eventos.push({ tipo: 'radio', impactos });
    for (const o of objetivos) {
      const d = dano.get(o.id);
      if (!d) continue;
      o.vida -= d;
      if (o.vida > 0) continue;
      this.puntos_objetos += fichas[o.tipo].puntos;
      const p = proyectar(o);
      this.eventos.push({ tipo: 'derribo', id: o.id, objeto: o.tipo, x: p.x, y: p.y });
      this.objetos = this.objetos.filter((q) => q !== o);
    }
    return true;
  }

  // ── Escudo y poderes elementales (Fase 2) ─────────────────────────────────────────────────────────────────────────────

  /** Enfriamiento restante (ms) hasta poder usar otro poder elemental. */
  get enfria_poder_ms(): number {
    return Math.max(0, poder_enfriamiento_ms - (this.t_ms - this.ultimo_poder_ms));
  }
  get fuego_activo(): boolean {
    return this.t_ms < this.fuego_hasta_ms;
  }
  get hielo_activo(): boolean {
    return this.t_ms < this.hielo_hasta_ms;
  }

  /** ¿Se puede usar ese equipo ahora? (existencias, enfriamiento, ruta en curso y, en Rayo y Corrosión, un objetivo). */
  puede_usar(item: tipo_equipo): boolean {
    if (this.terminada) return false;
    if (item === 'radio') return this.puede_radio;
    if (item === 'reparacion') return this.puede_reparar;
    if (item === 'escudo') return this.reservas.escudo > 0 && this.escudo_restante === 0;
    if (this.reservas[item] <= 0 || this.enfria_poder_ms > 0) return false;
    if (item === 'fuego') return !this.fuego_activo;
    if (item === 'hielo') return !this.hielo_activo;
    return this.objetos.length > 0;
  }

  /** Punto de pantalla donde cae un efecto sobre un objeto. */
  private centro(o: objeto_sim): { x: number; y: number } {
    const p = proyectar(o);
    return { x: p.x, y: p.y };
  }

  /**
   * Uso genérico (lo que reejecuta el servidor). Devuelve false, sin efecto alguno, si no se puede (sin existencias, en
   * enfriamiento, sin objetivo, coordenadas no finitas...). `x`,`y` solo se usan en Rayo y Corrosión.
   */
  usar(item: tipo_equipo, x?: number, y?: number): boolean {
    switch (item) {
      case 'radio': return this.usar_radio();
      case 'reparacion': return this.usar_reparacion();
      case 'escudo': return this.usar_escudo();
      case 'fuego': return this.usar_fuego();
      case 'hielo': return this.usar_hielo();
      case 'rayo': return this.usar_rayo(x, y);
      case 'corrosion': return this.usar_corrosion(x, y);
      default: return false;
    }
  }

  /** Escudo: absorbe los próximos 2 impactos al casco (un choque absorbido no quita casco ni cuenta como `choque`). */
  usar_escudo(): boolean {
    if (!this.puede_usar('escudo')) return false;
    this.reservas.escudo--;
    this.escudos_usados++;
    this.escudo_restante = escudo_impactos;
    this.registro_usos.push({ t: this.t_ms, item: 'escudo' });
    this.eventos.push({ tipo: 'escudo_activado', impactos: escudo_impactos });
    return true;
  }

  private gastar_poder(item: tipo_poder, extra?: { x: number; y: number }): void {
    this.reservas[item]--;
    this.poderes_usados[item]++;
    this.ultimo_poder_ms = this.t_ms;
    this.registro_usos.push({ t: this.t_ms, item, ...(extra ?? {}) });
  }

  /** Fuego: 12 s con los disparos que aciertan quemando al objetivo (1 de daño por segundo durante 3 s; no se acumula). */
  usar_fuego(): boolean {
    if (!this.puede_usar('fuego')) return false;
    this.gastar_poder('fuego');
    this.fuego_hasta_ms = this.t_ms + fuego_activo_ms;
    this.eventos.push({ tipo: 'fuego_activado', hasta_ms: this.fuego_hasta_ms });
    return true;
  }

  /** Hielo: 6 s con todo lo visible al 50 % de velocidad (los misiles del jefe que ya volaban no se frenan). */
  usar_hielo(): boolean {
    if (!this.puede_usar('hielo')) return false;
    this.gastar_poder('hielo');
    this.hielo_hasta_ms = this.t_ms + hielo_duracion_ms;
    for (const o of this.objetos) if (o.tipo === 'misil' && o.z0 < 1) o.inmune_hielo = true;
    this.eventos.push({ tipo: 'hielo_activado', hasta_ms: this.hielo_hasta_ms });
    return true;
  }

  /** Rayo: 5 de daño al objetivo más cercano al cursor y cadena a los 2 siguientes (2 de daño). Sin objetivos o sin cursor válido: no se usa. */
  usar_rayo(x?: number, y?: number): boolean {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !this.puede_usar('rayo')) return false;
    const cursor = { x: x as number, y: y as number };
    const candidatos = this.objetos.map((o) => ({ id: o.id, z: o.z, ...this.centro(o) }));
    const jefe = this.jefe;
    const golpes = golpes_rayo(candidatos, cursor, jefe?.id);
    if (golpes.length === 0) return false;
    this.gastar_poder('rayo', cursor);
    const impactos: { id: number; x: number; y: number; dano: number }[] = [];
    const objetivos = golpes.map((g) => ({ g, o: this.objetos.find((q) => q.id === g.id) as objeto_sim }));
    for (const { g, o } of objetivos) impactos.push({ id: g.id, dano: g.dano, ...this.centro(o) });
    this.eventos.push({ tipo: 'rayo', impactos });
    for (const { g, o } of objetivos) {
      if (this.terminada) break;
      this.danar(o, g.dano);
    }
    return true;
  }

  /** Corrosión: el objetivo más cercano al cursor pierde 1 de vida cada 2 s hasta 4 (jefe: 2); no se acumula. */
  usar_corrosion(x?: number, y?: number): boolean {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !this.puede_usar('corrosion')) return false;
    const cursor = { x: x as number, y: y as number };
    const mejor = golpes_rayo(this.objetos.map((o) => ({ id: o.id, z: o.z, ...this.centro(o) })), cursor)[0];
    const o = mejor && this.objetos.find((q) => q.id === mejor.id);
    if (!o) return false;
    this.gastar_poder('corrosion', cursor);
    o.corr_prox_ms = this.t_ms + corrosion_tick_ms;
    o.corr_restantes = ticks_corrosion(o.tipo === 'jefe');
    this.eventos.push({ tipo: 'corrosion_activada', id: o.id, ...this.centro(o) });
    return true;
  }

  /** Daño de un efecto (rayo, quemadura, corrosión): puntos del obstáculo si cae; el jefe al caer cierra la ruta con victoria. No cuenta como disparo ni acierto. */
  private danar(o: objeto_sim, d: number): boolean {
    o.vida -= d;
    if (o.vida > 0) return false;
    this.puntos_objetos += fichas[o.tipo].puntos;
    const p = proyectar(o);
    this.eventos.push({ tipo: 'derribo', id: o.id, objeto: o.tipo, x: p.x, y: p.y });
    this.objetos = this.objetos.filter((q) => q !== o);
    if (o.tipo === 'jefe') this.finalizar(true);
    return true;
  }

  /** Quemaduras y corrosión pendientes (orden estable por id; cada objeto como mucho un daño de cada tipo por paso). */
  private efectos_periodicos(t: number): void {
    if (!this.objetos.some((o) => o.quema_prox_ms !== undefined || o.corr_restantes)) return;
    for (const o of [...this.objetos].sort((a, b) => a.id - b.id)) {
      if (this.terminada) return;
      if (o.quema_prox_ms !== undefined && t >= o.quema_prox_ms) {
        const fin = o.quema_fin_ms ?? 0;
        o.quema_prox_ms += fuego_tick_ms;
        if (o.quema_prox_ms > fin) {
          o.quema_prox_ms = undefined;
          o.quema_fin_ms = undefined;
        }
        this.eventos.push({ tipo: 'quemadura', id: o.id, ...this.centro(o) });
        if (this.danar(o, fuego_dano_tick)) continue;
      }
      if (o.corr_restantes && o.corr_prox_ms !== undefined && t >= o.corr_prox_ms) {
        o.corr_restantes--;
        o.corr_prox_ms = o.corr_restantes > 0 ? o.corr_prox_ms + corrosion_tick_ms : undefined;
        this.eventos.push({ tipo: 'corrosion_dano', id: o.id, ...this.centro(o) });
        this.danar(o, corrosion_dano_tick);
      }
    }
  }

  /** Dispara en coordenadas normalizadas. Devuelve `null` si no se acepta (recarga o coordenadas inválidas). */
  disparar(x: number, y: number): { acierto: boolean; objeto?: objeto_sim } | null {
    const t = this.t_ms;
    if (this.terminada || !Number.isFinite(x) || !Number.isFinite(y) || t - this.ultimo_disparo_ms < recarga_ms) return null;
    this.ultimo_disparo_ms = t;
    this.disparos++;
    this.registro_disparos.push({ t, x, y });
    let mejor: objeto_sim | undefined;
    for (const o of this.objetos) {
      const p = proyectar(o);
      const dx = (x - p.x) / p.rx;
      const dy = (y - p.y) / p.ry;
      if (dx * dx + dy * dy <= 1 && (!mejor || o.z < mejor.z || (o.z === mejor.z && o.id < mejor.id))) mejor = o;
    }
    if (!mejor) {
      this.eventos.push({ tipo: 'disparo', x, y, acierto: false });
      return { acierto: false };
    }
    this.aciertos++;
    mejor.vida -= 1;
    this.eventos.push({ tipo: 'disparo', x, y, acierto: true, id: mejor.id });
    if (mejor.vida > 0 && t < this.fuego_hasta_ms) {
      // Munición incendiaria: un impacto enciende (o refresca, sin acumular) la quemadura del objetivo.
      if (mejor.quema_prox_ms === undefined) mejor.quema_prox_ms = t + fuego_tick_ms;
      mejor.quema_fin_ms = t + fuego_quema_ms;
    }
    if (mejor.vida <= 0) {
      this.puntos_objetos += fichas[mejor.tipo].puntos;
      const p = proyectar(mejor);
      this.eventos.push({ tipo: 'derribo', id: mejor.id, objeto: mejor.tipo, x: p.x, y: p.y });
      this.objetos = this.objetos.filter((o) => o !== mejor);
      if (mejor.tipo === 'jefe') this.finalizar(true);
    }
    return { acierto: true, objeto: mejor };
  }

  /** Avanza un paso de 1/60 s. */
  paso(): void {
    if (this.terminada) return;
    this.eventos = [];
    const t = this.t_ms;
    const r = this.ruta;
    // Apariciones programadas.
    while (this.siguiente < r.apariciones.length && r.apariciones[this.siguiente].t_ms <= t) this.crear(r.apariciones[this.siguiente++]);
    if (!this.jefe_creado && t >= r.jefe_ms) this.crear_jefe();
    while (this.siguiente_caja < r.cajas.length && r.cajas[this.siguiente_caja].t_ms <= t) this.crear_caja(r.cajas[this.siguiente_caja++]);
    this.mover_cajas();
    this.efectos_periodicos(t);
    if (this.terminada) return; // el jefe cayó por una quemadura o por la corrosión: victoria en este instante
    const frio = t < this.hielo_hasta_ms;
    // Barco propio hacia su carril.
    const delta = this.carril_actual - this.x_barco;
    const max = velocidad_carril * dt_s;
    this.x_barco += Math.abs(delta) <= max ? delta : Math.sign(delta) * max;

    const restantes: objeto_sim[] = [];
    for (const o of this.objetos) {
      // Hielo: tiempo propio al 50 % (movimiento, vaivén y cadencia de misiles del jefe); factor 1 = exactamente como antes.
      const k = frio && !o.inmune_hielo ? hielo_factor : 1;
      const dt_o = k === 1 ? dt_s : dt_s * k;
      o.edad_s += dt_o;
      if (o.tipo === 'jefe') {
        o.z = Math.max(z_espera_jefe, o.z - fichas.jefe.velocidad * dt_o);
        o.x = 0.5 * Math.sin(o.edad_s * 0.6);
        if (o.z <= z_espera_jefe) {
          o.proximo_misil_s -= dt_o;
          if (o.proximo_misil_s <= 0) {
            o.proximo_misil_s = 3.4 - 0.5 * this.nivel;
            this.crear_misil_jefe(o);
          }
        }
        restantes.push(o);
        continue;
      }
      const velocidad = (o.tipo === 'misil' && o.z0 < 1 ? velocidad_misil_jefe : fichas[o.tipo].velocidad) * (1 + 0.15 * (this.nivel - 1));
      o.z -= velocidad * dt_o;
      if (o.tipo === 'barco') o.x = o.x0 + amplitud_barco * Math.sin(o.fase + frecuencia_barco * o.edad_s);
      else if (o.tipo === 'misil') o.x = o.x0 + (o.x1 - o.x0) * Math.min(1, (o.z0 - o.z) / o.z0);
      if (o.z > 0) {
        restantes.push(o);
        continue;
      }
      if (Math.abs(o.x - this.x_barco) < colision) {
        const p = proyectar({ ...o, z: 0 });
        if (this.escudo_restante > 0) {
          this.escudo_restante--;
          this.impactos_absorbidos++;
          this.eventos.push({ tipo: 'escudo_absorbe', id: o.id, objeto: o.tipo, x: p.x, y: p.y, restantes: this.escudo_restante });
        } else {
          this.casco -= 1;
          this.eventos.push({ tipo: 'choque', id: o.id, objeto: o.tipo, x: p.x, y: p.y });
        }
      } else this.eventos.push({ tipo: 'esquive', id: o.id });
    }
    this.objetos = restantes;
    this.paso_n++;
    if (this.casco <= 0) {
      this.casco = 0;
      this.finalizar(false);
    } else if (this.t_ms >= r.duracion_ms + prorroga_jefe_s * 1000) this.finalizar(false);
  }

  private finalizar(victoria: boolean): void {
    this.completada = victoria;
    this.derrota = !victoria;
    this.duracion_ms = this.t_ms;
  }

  private crear(a: aparicion): void {
    const vida = vida_para(a.tipo, this.nivel);
    const base: objeto_sim = { id: a.id, tipo: a.tipo, vida, vida_max: vida, z: 1, x: a.carril, x0: a.carril, x1: a.carril, fase: a.fase, edad_s: 0, z0: 1, proximo_misil_s: 0 };
    if (a.tipo === 'misil') base.x1 = this.x_barco; // apunta a donde está el barco al lanzarse
    this.objetos.push(base);
  }

  private crear_caja(a: caja_ruta): void {
    this.cajas.push({ id: a.id, tipo: a.tipo, carril: a.carril, z: 1, x: a.carril });
  }

  /** Avanza las cajas; al llegar a la línea del barco se recogen si el carril del barco coincide (si no, se pierden). */
  private mover_cajas(): void {
    if (this.cajas.length === 0) return;
    const vivas: caja_sim[] = [];
    for (const c of this.cajas) {
      c.z -= caja_velocidad * dt_s;
      if (c.z > 1e-9) {
        vivas.push(c);
        continue;
      }
      if (c.carril !== this.carril_actual) {
        this.eventos.push({ tipo: 'caja_perdida', id: c.id, caja: c.tipo });
        continue;
      }
      this.recogidos[c.tipo]++;
      if (c.tipo === 'reparacion') this.casco = Math.min(casco_max, this.casco + 1);
      else this.bodega = Math.min(bodega_max, this.bodega + 1);
      const p = proyectar_caja({ x: c.x, z: 0 });
      this.eventos.push({ tipo: 'recogida', id: c.id, caja: c.tipo, x: p.x, y: p.y });
    }
    this.cajas = vivas;
  }

  private crear_jefe(): void {
    this.jefe_creado = true;
    const vida = vida_para('jefe', this.nivel);
    this.objetos.push({ id: this.ruta.apariciones.length + 1, tipo: 'jefe', vida, vida_max: vida, z: 1, x: 0, x0: 0, x1: 0, fase: 0, edad_s: 0, z0: 1, proximo_misil_s: 2 });
  }

  private crear_misil_jefe(j: objeto_sim): void {
    const vida = vida_para('misil', this.nivel);
    this.objetos.push({ id: this.id_extra++, tipo: 'misil', vida, vida_max: vida, z: z_misil_jefe, x: j.x, x0: j.x, x1: this.x_barco, fase: 0, edad_s: 0, z0: z_misil_jefe, proximo_misil_s: 0 });
  }

  resultado(): ResultadoRuta {
    const completada = this.completada;
    return {
      completada,
      derrota: this.derrota,
      puntos: calcular_puntos({ puntos_objetos: this.puntos_objetos, completada, casco: this.casco, disparos: this.disparos, aciertos: this.aciertos }),
      casco: this.casco,
      disparos: this.disparos,
      aciertos: this.aciertos,
      duracion_ms: this.duracion_ms,
      estrellas: calcular_estrellas(completada, this.casco, this.disparos, this.aciertos),
      recogidos: { ...this.recogidos },
      radios_usados: this.radios_usados,
      reparaciones_usadas: this.reparaciones_usadas,
      escudos_usados: this.escudos_usados,
      poderes_usados: { ...this.poderes_usados },
      impactos_absorbidos: this.impactos_absorbidos,
    };
  }
}
