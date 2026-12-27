import { generar_ruta } from './rutas.js';
import { calcular_estrellas, calcular_puntos } from './puntuacion.js';
import {
  casco_inicial,
  dt_s,
  fichas,
  prorroga_jefe_s,
  recarga_ms,
  tiempo_paso_ms,
  vida_para,
  type aparicion,
  type carril,
  type nivel_ruta,
  type ResultadoRuta,
  type ruta,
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
}

export type evento_sim =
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
  completada = false;
  derrota = false;
  duracion_ms = 0;
  x_barco = 0;
  carril_actual: carril = 0;
  /** Eventos aceptados (lo que se envía al servidor). */
  registro_disparos: { t: number; x: number; y: number }[] = [];
  registro_carriles: { t: number; c: carril }[] = [];
  private ultimo_disparo_ms = -Infinity;
  private siguiente = 0;
  private jefe_creado = false;
  private id_extra: number;

  constructor(semilla: number, nivel: nivel_ruta) {
    this.nivel = nivel;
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
    // Barco propio hacia su carril.
    const delta = this.carril_actual - this.x_barco;
    const max = velocidad_carril * dt_s;
    this.x_barco += Math.abs(delta) <= max ? delta : Math.sign(delta) * max;

    const restantes: objeto_sim[] = [];
    for (const o of this.objetos) {
      o.edad_s += dt_s;
      if (o.tipo === 'jefe') {
        o.z = Math.max(z_espera_jefe, o.z - fichas.jefe.velocidad * dt_s);
        o.x = 0.5 * Math.sin(o.edad_s * 0.6);
        if (o.z <= z_espera_jefe) {
          o.proximo_misil_s -= dt_s;
          if (o.proximo_misil_s <= 0) {
            o.proximo_misil_s = 3.4 - 0.5 * this.nivel;
            this.crear_misil_jefe(o);
          }
        }
        restantes.push(o);
        continue;
      }
      const velocidad = (o.tipo === 'misil' && o.z0 < 1 ? velocidad_misil_jefe : fichas[o.tipo].velocidad) * (1 + 0.15 * (this.nivel - 1));
      o.z -= velocidad * dt_s;
      if (o.tipo === 'barco') o.x = o.x0 + amplitud_barco * Math.sin(o.fase + frecuencia_barco * o.edad_s);
      else if (o.tipo === 'misil') o.x = o.x0 + (o.x1 - o.x0) * Math.min(1, (o.z0 - o.z) / o.z0);
      if (o.z > 0) {
        restantes.push(o);
        continue;
      }
      if (Math.abs(o.x - this.x_barco) < colision) {
        this.casco -= 1;
        const p = proyectar({ ...o, z: 0 });
        this.eventos.push({ tipo: 'choque', id: o.id, objeto: o.tipo, x: p.x, y: p.y });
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
    };
  }
}
