import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import {
  Simulacion, generar_cajas, generar_ruta, simular_ruta, tiempo_paso_ms, vida_para,
  bodega_max, caja_separacion_ms, caja_viaje_ms, cajas_por_nivel, casco_max, radio_enfriamiento_ms,
  type EntradaRuta, type objeto_sim,
} from '../../src/engine/historia';
import { bot_jugar } from '../../src/engine/historia/bot';

const semillas = Array.from({ length: 300 }, (_, i) => 1 + i * 7919);

function obj(id: number, tipo: objeto_sim['tipo'], z: number, x = 0): objeto_sim {
  const vida = vida_para(tipo, 1);
  return { id, tipo, vida, vida_max: vida, z, x, x0: x, x1: x, fase: 0, edad_s: 0, z0: 1, proximo_misil_s: 0 };
}

function jugar_bot(semilla: number, nivel: 1 | 2 | 3) {
  const sim = new Simulacion(semilla, nivel);
  let n = 0;
  while (!sim.terminada && n++ < 60 * 200) {
    bot_jugar(sim);
    sim.paso();
  }
  const entrada: EntradaRuta = { semilla, nivel, disparos: sim.registro_disparos, carriles: sim.registro_carriles, usos: sim.registro_usos };
  return { sim, entrada };
}

test.describe('historia · recompensas (motor)', () => {
  test('generación determinista y distinta por semilla; sin cajas en el nivel 1', () => {
    for (const n of [1, 2, 3] as const) expect(generar_cajas(99, n)).toEqual(generar_cajas(99, n));
    expect(generar_cajas(99, 3)).not.toEqual(generar_cajas(100, 3));
    expect(generar_ruta(99, 3).cajas).toEqual(generar_cajas(99, 3));
    for (const s of semillas) expect(generar_ruta(s, 1).cajas).toEqual([]);
  });

  test('reglas de aparición en 300 semillas: cantidad por nivel, separación, inicio, cierre y carril válido', () => {
    for (const nivel of [2, 3] as const) {
      for (const s of semillas) {
        const r = generar_ruta(s, nivel);
        const cajas = r.cajas;
        const esperado = cajas_por_nivel[nivel];
        expect(cajas.filter((c) => c.tipo === 'reparacion')).toHaveLength(esperado.reparacion);
        expect(cajas.filter((c) => c.tipo === 'radio')).toHaveLength(esperado.radio);
        expect(new Set(cajas.map((c) => c.id)).size).toBe(cajas.length);
        for (let i = 0; i < cajas.length; i++) {
          const c = cajas[i];
          expect(c.t_ms).toBeGreaterThanOrEqual(6000); // ni en los 6 primeros s
          expect(c.t_ms + caja_viaje_ms).toBeLessThanOrEqual(r.duracion_ms - 25000); // ni llegan en los últimos 25 s
          expect([-1, 0, 1]).toContain(c.carril);
          if (i > 0) expect(c.t_ms - cajas[i - 1].t_ms).toBeGreaterThanOrEqual(caja_separacion_ms);
        }
      }
    }
  });

  test('los carriles y los tipos varían con la semilla (no están fijos)', () => {
    const carriles = new Set(semillas.map((s) => generar_cajas(s, 3).map((c) => c.carril).join()));
    const ordenes = new Set(semillas.map((s) => generar_cajas(s, 3).map((c) => c.tipo === 'radio' ? 'R' : 'r').join('')));
    expect(carriles.size).toBeGreaterThan(20);
    expect(ordenes.size).toBeGreaterThan(3);
  });

  test('el calendario de obstáculos no cambió respecto a la versión sin recompensas (huella de la ruta antigua)', () => {
    const h = createHash('sha1');
    for (const n of [1, 2, 3] as const) {
      for (const s of [1, 7, 42, 4242, 123456]) {
        const { cajas: _cajas, ...antigua } = generar_ruta(s, n);
        h.update(JSON.stringify(antigua));
      }
    }
    // Huella calculada con generar_ruta de origin/main-online (antes de este cambio).
    expect(h.digest('hex')).toBe('eeb6a5d3447f995513c66cb7b7093e33c418896d');
  });

  test('recogida: el carril del barco coincide al llegar; si no, la caja se pierde', () => {
    for (const [carril_barco, recoge] of [[0, true], [1, false]] as const) {
      const sim = new Simulacion(5, 2);
      sim.cambiar_carril(carril_barco);
      sim.cajas.push({ id: 90, tipo: 'radio', carril: 0, z: 0.003, x: 0 });
      for (let i = 0; i < 3; i++) sim.paso();
      expect(sim.cajas).toHaveLength(0);
      expect(sim.recogidos.radio).toBe(recoge ? 1 : 0);
      expect(sim.bodega).toBe(recoge ? 1 : 0);
    }
  });

  test('una caja viaja 10 s y se recoge justo al llegar al barco (ruta real, bot pasivo en el carril 0)', () => {
    const r = generar_ruta(3, 2);
    const caja = r.cajas.find((c) => c.carril === 0) ?? r.cajas[0];
    const sim = new Simulacion(3, 2);
    sim.casco = 99;
    sim.cambiar_carril(caja.carril);
    while (sim.t_ms < caja.t_ms + 500) sim.paso();
    expect(sim.cajas.some((c) => c.id === caja.id && c.z < 1)).toBe(true); // visible y en camino
    while (sim.t_ms < caja.t_ms + caja_viaje_ms - 300) sim.paso();
    expect(sim.cajas.some((c) => c.id === caja.id)).toBe(true);
    while (sim.t_ms < caja.t_ms + caja_viaje_ms + 300) sim.paso();
    expect(sim.cajas.some((c) => c.id === caja.id)).toBe(false);
    expect(sim.recogidos[caja.tipo]).toBeGreaterThanOrEqual(1);
  });

  test('Reparación: +1 de casco con tope en 5', () => {
    const sim = new Simulacion(5, 2);
    sim.casco = 3;
    sim.cajas.push({ id: 90, tipo: 'reparacion', carril: 0, z: 0.001, x: 0 });
    sim.paso();
    expect(sim.casco).toBe(4);
    sim.casco = casco_max;
    sim.cajas.push({ id: 91, tipo: 'reparacion', carril: 0, z: 0.001, x: 0 });
    sim.paso();
    expect(sim.casco).toBe(5);
    expect(sim.recogidos.reparacion).toBe(2); // recogida aunque no aproveche
  });

  test('Radio: se guarda en la bodega con tope de 2', () => {
    const sim = new Simulacion(5, 3);
    for (let i = 0; i < 3; i++) {
      sim.cajas.push({ id: 90 + i, tipo: 'radio', carril: 0, z: 0.001, x: 0 });
      sim.paso();
    }
    expect(sim.bodega).toBe(bodega_max);
    expect(sim.recogidos.radio).toBe(3);
  });

  test('usar el Radio sin tenerlo no hace nada y no se registra', () => {
    const sim = new Simulacion(5, 3);
    sim.objetos.push(obj(900, 'roca', 0.5));
    expect(sim.usar_radio()).toBe(false);
    expect(sim.registro_usos).toEqual([]);
    expect(sim.radios_usados).toBe(0);
    expect(sim.objetos[0].vida).toBe(4);
  });

  test('enfriamiento de 1,5 s entre usos', () => {
    const sim = new Simulacion(5, 3);
    sim.bodega = 2;
    sim.objetos.push(obj(900, 'roca', 0.9), obj(901, 'roca', 0.8), obj(902, 'roca', 0.7));
    expect(sim.usar_radio()).toBe(true);
    expect(sim.usar_radio()).toBe(false);
    sim.paso();
    for (let i = 0; i < 88; i++) sim.paso();
    expect(tiempo_paso_ms(89) - tiempo_paso_ms(0)).toBeLessThan(radio_enfriamiento_ms);
    expect(sim.usar_radio()).toBe(false);
    sim.paso();
    expect(sim.t_ms).toBe(radio_enfriamiento_ms);
    expect(sim.usar_radio()).toBe(true);
    expect(sim.bodega).toBe(0);
    expect(sim.registro_usos).toEqual([{ t: 0 }, { t: 1500 }]);
  });

  test('reparto del daño: 4 misiles de 2, a los más próximos primero y concentrados si hay pocos', () => {
    const casos: { objetos: [number, number][]; danos: number[] }[] = [
      { objetos: [[1, 0.5]], danos: [8] },
      { objetos: [[1, 0.5], [2, 0.6]], danos: [4, 4] },
      { objetos: [[1, 0.5], [2, 0.6], [3, 0.7]], danos: [4, 2, 2] },
      { objetos: [[1, 0.5], [2, 0.6], [3, 0.7], [4, 0.8]], danos: [2, 2, 2, 2] },
      { objetos: [[1, 0.9], [2, 0.8], [3, 0.7], [4, 0.6], [5, 0.5]], danos: [0, 2, 2, 2, 2] }, // el más lejano no recibe
    ];
    for (const c of casos) {
      const sim = new Simulacion(5, 3);
      sim.bodega = 1;
      const objetos = c.objetos.map(([id, z]) => ({ ...obj(id, 'roca', z), vida: 100, vida_max: 100 }));
      sim.objetos = objetos;
      sim.usar_radio();
      expect(objetos.map((o) => 100 - o.vida), JSON.stringify(c)).toEqual(c.danos);
    }
  });

  test('el reparto es independiente del orden del arreglo y desempata por id; el jefe no es objetivo', () => {
    const sim = new Simulacion(5, 3);
    sim.bodega = 1;
    const a = { ...obj(7, 'barco', 0.5), vida: 100 };
    const b = { ...obj(3, 'barco', 0.5), vida: 100 };
    const jefe = { ...obj(8, 'jefe', 0.3), vida: 100 };
    sim.objetos = [a, jefe, b];
    sim.usar_radio();
    expect(sim.objetos.map((o) => o.id)).toEqual([7, 8, 3]); // orden del arreglo intacto
    expect(jefe.vida).toBe(100);
    expect([b.vida, a.vida]).toEqual([96, 96]); // 2 objetivos (a y b, no el jefe): 4 de daño cada uno
  });

  test('derribos por Radio: puntos del obstáculo, sin disparos ni aciertos', () => {
    const sim = new Simulacion(5, 3);
    sim.bodega = 1;
    sim.objetos.push(obj(900, 'misil', 0.4), obj(901, 'barco', 0.6));
    sim.usar_radio(); // 4 misiles: 2 al misil (vida 1) y 2 al barco... reparto 2/2 → 4 y 4
    expect(sim.objetos).toHaveLength(0); // barco vida 3 con 4 de daño
    expect(sim.puntos_objetos).toBe(15 + 20);
    expect(sim.disparos).toBe(0);
    expect(sim.aciertos).toBe(0);
    expect(sim.eventos.some((e) => e.tipo === 'radio')).toBe(true);
    expect(sim.eventos.filter((e) => e.tipo === 'derribo')).toHaveLength(2);
  });

  test('con el campo vacío el Radio se gasta sin efecto', () => {
    const sim = new Simulacion(5, 3);
    sim.bodega = 1;
    expect(sim.usar_radio()).toBe(true);
    expect(sim.bodega).toBe(0);
    expect(sim.eventos).toEqual([{ tipo: 'radio', impactos: [] }]);
  });

  test('simular_ruta: usos válidos aplican; imposibles (sin bodega) se ignoran; usos ausentes = vacíos', () => {
    const base: EntradaRuta = { semilla: 42, nivel: 1, disparos: [], carriles: [] };
    const sin = simular_ruta(base);
    expect(simular_ruta({ ...base, usos: [] })).toEqual(sin);
    const con = simular_ruta({ ...base, usos: [{ t: 5000 }, { t: 9000 }] });
    expect(con.radios_usados).toBe(0);
    expect(con).toEqual(sin);
    expect(sin.recogidos).toEqual({ reparacion: 0, radio: 0 });
  });

  test('compatibilidad: una ruta del nivel 1 da el mismo resultado que sin recompensas (campos antiguos)', () => {
    const { entrada, sim } = jugar_bot(42, 1);
    const r = simular_ruta({ semilla: entrada.semilla, nivel: 1, disparos: entrada.disparos, carriles: entrada.carriles }); // sin `usos`
    expect(r).toEqual(sim.resultado());
    expect(r).toMatchObject({ completada: true, casco: 5, estrellas: 3, recogidos: { reparacion: 0, radio: 0 }, radios_usados: 0 });
  });

  test('la reejecución con usos coincide con la simulación en vivo (niveles 2 y 3, 40 semillas)', () => {
    let usos = 0;
    for (const nivel of [2, 3] as const) {
      for (const s of semillas.slice(0, 40)) {
        const { entrada, sim } = jugar_bot(s, nivel);
        const r = simular_ruta(JSON.parse(JSON.stringify(entrada)));
        expect(r, `nivel ${nivel} semilla ${s}`).toEqual(sim.resultado());
        usos += r.radios_usados;
      }
    }
    expect(usos).toBeGreaterThan(20);
  });

  test('el bot recoge cajas cambiando de carril y usa el Radio con ≥ 3 obstáculos', () => {
    let rep = 0, rad = 0, usados = 0;
    for (const s of semillas.slice(0, 50)) {
      const r = jugar_bot(s, 3).sim.resultado();
      rep += r.recogidos.reparacion;
      rad += r.recogidos.radio;
      usados += r.radios_usados;
    }
    expect(rep).toBeGreaterThan(50 * 1.5);
    expect(rad).toBeGreaterThan(50 * 1.5);
    expect(usados).toBeGreaterThan(50 * 1.2);
    const sim = new Simulacion(5, 3);
    sim.bodega = 1;
    sim.objetos.push(obj(1, 'roca', 0.9), obj(2, 'roca', 0.8));
    bot_jugar(sim);
    expect(sim.radios_usados).toBe(0); // con 2 obstáculos espera
    sim.objetos.push(obj(3, 'roca', 0.7, 2));
    bot_jugar(sim);
    expect(sim.radios_usados).toBe(1);
  });

  test('balance con 200 semillas: el bot sigue ganando pero el nivel 3 sigue siendo exigente', () => {
    const est: Record<number, number[]> = { 1: [0, 0, 0, 0], 2: [0, 0, 0, 0], 3: [0, 0, 0, 0] };
    let victorias3 = 0;
    for (const nivel of [1, 2, 3] as const) {
      for (let k = 0; k < 200; k++) {
        const r = jugar_bot(1000 + k * 7919, nivel).sim.resultado();
        est[nivel][r.estrellas]++;
        if (nivel === 3 && r.completada) victorias3++;
      }
    }
    expect(est[1][3]).toBe(200);
    expect(est[2][0]).toBe(0);
    expect(victorias3 / 200).toBeGreaterThan(0.9);
    expect(victorias3 / 200).toBeLessThan(0.995);
    expect(est[3][3] / 200).toBeLessThan(0.8); // no regalado: menos de 4 de cada 5 con 3 estrellas
  });
});
