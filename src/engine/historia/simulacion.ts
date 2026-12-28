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
  registro_usos: { t: number; item?: 'reparacion' }[] = [];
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
    while (this.siguiente_caja < r.cajas.length && r.cajas[this.siguiente_caja].t_ms <= t) this.crear_caja(r.cajas[this.siguiente_caja++]);
    this.mover_cajas();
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
    };
  }
}
