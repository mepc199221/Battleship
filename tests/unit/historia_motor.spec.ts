import { expect, test } from '@playwright/test';
import { simular_ruta, generar_ruta, Simulacion, proyectar, vida_para, calcular_estrellas, calcular_puntos, tiempo_paso_ms, type EntradaRuta } from '../../src/engine/historia';
import { bot_jugar } from '../../src/engine/historia/bot';

/** Juega con el bot y devuelve la entrada grabada. */
function grabar(semilla: number, nivel: 1 | 2 | 3, opciones: { error?: number; cada?: number } = {}): { entrada: EntradaRuta; sim: Simulacion } {
  const sim = new Simulacion(semilla, nivel);
  let n = 0;
  while (!sim.terminada && n < 60 * 200) {
    if (n % (opciones.cada ?? 1) === 0) bot_jugar(sim, opciones.error ?? 0);
    sim.paso();
    n++;
  }
  return { entrada: { semilla, nivel, disparos: sim.registro_disparos, carriles: sim.registro_carriles, usos: sim.registro_usos }, sim };
}

test.describe('motor historia', () => {
  test('rutas: deterministas, distintas por semilla y por nivel, con jefe y oleadas crecientes', () => {
    expect(generar_ruta(7, 1)).toEqual(generar_ruta(7, 1));
    expect(generar_ruta(7, 1)).not.toEqual(generar_ruta(8, 1));
    expect(generar_ruta(7, 1).apariciones).not.toEqual(generar_ruta(7, 2).apariciones);
    expect([1, 2, 3].map((n) => generar_ruta(5, n as 1 | 2 | 3).duracion_ms)).toEqual([60000, 75000, 90000]);
    const r = generar_ruta(11, 3);
    const por_oleada = r.oleadas_ms.map((_, k) => r.apariciones.filter((a) => a.oleada === k).length);
    expect(por_oleada[por_oleada.length - 1]).toBeGreaterThan(por_oleada[0]);
    expect(r.jefe_ms).toBe(r.duracion_ms - 20000);
    expect(r.apariciones.every((a) => a.t_ms < r.jefe_ms)).toBe(true);
    expect(r.apariciones.filter((a) => a.oleada === 0).every((a) => a.tipo !== 'misil')).toBe(true);
  });

  test('vida × nivel redondeada hacia arriba', () => {
    expect([1, 2, 3].map((n) => vida_para('roca', n as 1 | 2 | 3))).toEqual([4, 6, 9]); // nivel 3: +5 % extra (recompensas, 10.7)
    expect([1, 2, 3].map((n) => vida_para('barco', n as 1 | 2 | 3))).toEqual([3, 5, 7]);
    expect([1, 2, 3].map((n) => vida_para('misil', n as 1 | 2 | 3))).toEqual([1, 2, 2]);
    expect([1, 2, 3].map((n) => vida_para('jefe', n as 1 | 2 | 3))).toEqual([20, 30, 42]);
  });

  test('determinismo: misma entrada, mismo resultado, y rápido', () => {
    const { entrada } = grabar(123, 3);
    const t0 = performance.now();
    const a = simular_ruta(entrada);
    const ms = performance.now() - t0;
    expect(simular_ruta(entrada)).toEqual(a);
    expect(ms).toBeLessThan(50);
    expect(simular_ruta(JSON.parse(JSON.stringify(entrada)))).toEqual(a);
  });

  test('la reejecución coincide con la simulación en vivo', () => {
    for (const [s, n] of [[1, 1], [2, 2], [3, 3]] as const) {
      const { entrada, sim } = grabar(s, n, { error: 0.01, cada: 2 });
      expect(simular_ruta(entrada)).toEqual(sim.resultado());
    }
  });

  test('bot perfecto completa con 3 estrellas en el nivel 1; sin hacer nada es derrota', () => {
    const { entrada } = grabar(42, 1);
    const r = simular_ruta(entrada);
    expect(r.completada).toBe(true);
    expect(r.derrota).toBe(false);
    expect(r.casco).toBe(5);
    expect(r.estrellas).toBe(3);
    expect(r.puntos).toBeGreaterThan(500);
    const idle = simular_ruta({ semilla: 42, nivel: 1, disparos: [], carriles: [] });
    expect(idle.derrota).toBe(true);
    expect(idle.completada).toBe(false);
    expect(idle.estrellas).toBe(0);
    expect(idle.casco).toBe(0);
  });

  test('el bot perfecto completa los tres niveles (rutas factibles)', () => {
    for (const n of [1, 2, 3] as const) for (const semilla of [1, 77, 4242]) expect(simular_ruta(grabar(semilla, n).entrada).completada, `nivel ${n} semilla ${semilla}`).toBe(true);
  });

  test('daño 1 por impacto y vida de la roca; barra baja y se derriba', () => {
    const sim = new Simulacion(9, 2); // nivel 2: roca de 6, barco de 5
    let n = 0;
    while (sim.objetos.length === 0 && n++ < 600) sim.paso();
    const o = sim.objetos[0];
    const vida = o.vida;
    expect(vida).toBe(vida_para(o.tipo, 2));
    const p = proyectar(o);
    expect(sim.disparar(p.x, p.y)?.acierto).toBe(true);
    expect(o.vida).toBe(vida - 1);
    expect(sim.disparar(0.01, 0.01)).toBeNull(); // en recarga
  });

  test('cadencia: 0,35 s de recarga y coordenadas inválidas ignoradas', () => {
    const sim = new Simulacion(1, 1);
    expect(sim.disparar(0.5, 0.5)).not.toBeNull();
    for (let i = 0; i < 20; i++) sim.paso(); // 333 ms
    expect(tiempo_paso_ms(20)).toBeLessThan(350);
    expect(sim.disparar(0.5, 0.5)).toBeNull();
    sim.paso();
    sim.paso();
    expect(sim.disparar(0.5, 0.5)).not.toBeNull();
    expect(sim.disparar(NaN, 0.5)).toBeNull();
    // desde fuera: disparos demasiado seguidos no cuentan
    const r = simular_ruta({ semilla: 1, nivel: 1, disparos: Array.from({ length: 100 }, (_, i) => ({ t: 5000 + i * 10, x: 0.5, y: 0.5 })), carriles: [] });
    expect(r.disparos).toBeLessThanOrEqual(Math.ceil(1000 / 350) + 1);
  });

  test('colisión quita 1 de casco y esquivar por carril evita las rocas', () => {
    const sim = new Simulacion(3, 1);
    // Fuerza una roca en el carril del barco.
    sim.objetos.push({ id: 900, tipo: 'roca', vida: 4, vida_max: 4, z: 0.0005, x: 0, x0: 0, x1: 0, fase: 0, edad_s: 0, z0: 1, proximo_misil_s: 0 });
    sim.paso();
    sim.paso();
    expect(sim.casco).toBe(4);
    const sim2 = new Simulacion(3, 1);
    sim2.cambiar_carril(1);
    for (let i = 0; i < 40; i++) sim2.paso(); // el barco ya está en el carril 1
    sim2.objetos.push({ id: 901, tipo: 'roca', vida: 4, vida_max: 4, z: 0.0005, x: -1, x0: -1, x1: -1, fase: 0, edad_s: 0, z0: 1, proximo_misil_s: 0 });
    sim2.paso();
    sim2.paso();
    expect(sim2.casco).toBe(5);
  });

  test('misil: 1 impacto lo derriba y da 15 puntos; si llega, quita 1 de casco', () => {
    const sim = new Simulacion(3, 1);
    sim.objetos.push({ id: 900, tipo: 'misil', vida: 1, vida_max: 1, z: 0.5, x: 0, x0: 0, x1: 0, fase: 0, edad_s: 0, z0: 1, proximo_misil_s: 0 });
    const p = proyectar(sim.objetos[0]);
    expect(sim.disparar(p.x, p.y)?.acierto).toBe(true);
    expect(sim.objetos.length).toBe(0);
    expect(sim.puntos_objetos).toBe(15);
    const sim2 = new Simulacion(3, 1);
    sim2.objetos.push({ id: 901, tipo: 'misil', vida: 1, vida_max: 1, z: 0.02, x: 0, x0: 0, x1: 0, fase: 0, edad_s: 0, z0: 1, proximo_misil_s: 0 });
    for (let i = 0; i < 5; i++) sim2.paso();
    expect(sim2.casco).toBe(4);
  });

  test('jefe: aparece al final, vida 20×nivel; derribarlo completa la ruta', () => {
    const sim = new Simulacion(5, 1);
    sim.casco = 999;
    while (!sim.jefe && sim.paso_n < 60 * 70) sim.paso();
    expect(sim.jefe).toBeDefined();
    expect(sim.jefe!.vida).toBe(20);
    expect(sim.t_ms).toBeGreaterThanOrEqual(sim.ruta.jefe_ms);
    let n = 0;
    while (!sim.terminada && n++ < 60 * 60) {
      sim.paso();
      bot_jugar(sim);
    }
    expect(sim.completada).toBe(true);
    expect(sim.resultado().puntos).toBeGreaterThanOrEqual(150);
  });

  test('puntuación y estrellas', () => {
    expect(calcular_estrellas(false, 5, 10, 10)).toBe(0);
    expect(calcular_estrellas(true, 1, 10, 10)).toBe(1);
    expect(calcular_estrellas(true, 3, 10, 1)).toBe(2);
    expect(calcular_estrellas(true, 5, 10, 6)).toBe(2);
    expect(calcular_estrellas(true, 5, 10, 7)).toBe(3);
    expect(calcular_puntos({ puntos_objetos: 100, completada: true, casco: 4, disparos: 10, aciertos: 5 })).toBe(100 + 400 + 100);
    expect(calcular_puntos({ puntos_objetos: 100, completada: false, casco: 4, disparos: 10, aciertos: 5 })).toBe(100);
  });

  test('entradas hostiles no rompen la simulación', () => {
    const r = simular_ruta({ semilla: 4, nivel: 1, disparos: [{ t: NaN, x: 0, y: 0 }, { t: -5, x: 1, y: 1 }, { t: 100, x: Infinity, y: 0 }], carriles: [{ t: 10, c: 7 as never }] });
    expect(r.disparos).toBe(0);
    expect(r.derrota).toBe(true);
  });
});
