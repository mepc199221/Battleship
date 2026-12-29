/** Fase 2 · Escudo y poderes elementales: motor (determinismo, cada poder, límites, fuzz), equipo, validación y balance. */
import { expect, test } from '@playwright/test';
import { golpes_rayo, mas_cercano, ticks_corrosion, fuego_dano_max_por_impacto } from '../../src/engine/artefactos/elementos';
import { id_motor, max_equipo_total, max_poderes_ruta, validar_equipo } from '../../src/engine/artefactos/equipo';
import { catalogo, catalogo_fase2, item_por_id } from '../../src/engine/artefactos/catalogo';
import { Simulacion, proyectar, simular_ruta, vida_para, tiempo_paso_ms, type equipo_ruta, type EntradaRuta, type objeto_sim, type tipo_equipo } from '../../src/engine/historia';
import { bot_jugar, bot_usar_equipo } from '../../src/engine/historia/bot';
import { comprobar_trampas, leer_cuerpo_fin } from '../../api/_lib/historia/validar';

let n_id = 900;
function obj(tipo: objeto_sim['tipo'], z: number, x = 0, vida?: number): objeto_sim {
  const v = vida ?? vida_para(tipo, 1);
  return { id: n_id++, tipo, vida: v, vida_max: v, z, x, x0: x, x1: x, fase: 0, edad_s: 0, z0: 1, proximo_misil_s: 0 };
}
const avanzar = (sim: Simulacion, ms: number) => {
  const fin = sim.t_ms + ms;
  while (sim.t_ms < fin && !sim.terminada) sim.paso();
};

function jugar(semilla: number, nivel: 1 | 2 | 3, equipo?: equipo_ruta) {
  const sim = new Simulacion(semilla, nivel, equipo);
  let n = 0;
  while (!sim.terminada && n++ < 60 * 200) {
    bot_usar_equipo(sim);
    bot_jugar(sim);
    sim.paso();
  }
  const entrada: EntradaRuta = { semilla, nivel, disparos: sim.registro_disparos, carriles: sim.registro_carriles, usos: sim.registro_usos, ...(equipo ? { equipo } : {}) };
  return { sim, entrada };
}

test.describe('Fase 2 · motor: funciones puras (elementos)', () => {
  test('mas_cercano y golpes_rayo: orden, desempates y jefe', () => {
    const c = [
      { id: 1, x: 0.5, y: 0.5, z: 0.5 }, { id: 2, x: 0.7, y: 0.5, z: 0.5 }, { id: 3, x: 0.3, y: 0.5, z: 0.5 }, { id: 4, x: 0.9, y: 0.5, z: 0.5 },
    ];
    expect(mas_cercano(c, { x: 0.5, y: 0.5 })?.id).toBe(1);
    expect(mas_cercano([], { x: 0, y: 0 })).toBeUndefined();
    expect(mas_cercano(c, { x: 0.5, y: 0.5 }, new Set([1]))?.id).toBe(2); // empate 2/3 → menor id
    expect(golpes_rayo(c, { x: 0.5, y: 0.5 })).toEqual([{ id: 1, dano: 5, posicion: 0 }, { id: 2, dano: 2, posicion: 1 }, { id: 4, dano: 2, posicion: 2 }]);
    expect(golpes_rayo([], { x: 0, y: 0 })).toEqual([]);
    expect(golpes_rayo(c.slice(0, 2), { x: 0, y: 0 })).toHaveLength(2);
    expect(golpes_rayo(c, { x: 0.5, y: 0.5 }, 1)[0].dano).toBe(5); // jefe como principal: 5 como máximo
    expect(golpes_rayo(c, { x: 0.5, y: 0.5 }, 2)[1].dano).toBe(2);
    expect(ticks_corrosion(false)).toBe(4);
    expect(ticks_corrosion(true)).toBe(2);
    expect(fuego_dano_max_por_impacto).toBe(3);
  });
});

test.describe('Fase 2 · motor: Escudo', () => {
  test('absorbe exactamente 2 impactos y el tercero quita casco; sin usarlo no protege', () => {
    for (const [usar, esperado, absorbidos] of [[true, 4, 2], [false, 2, 0]] as const) {
      const sim = new Simulacion(5, 2, { escudo: 1 });
      sim.objetos.push(obj('roca', 0.001), obj('roca', 0.001), obj('roca', 0.001));
      if (usar) expect(sim.usar_escudo()).toBe(true);
      sim.paso();
      expect(sim.casco).toBe(esperado);
      expect(sim.impactos_absorbidos).toBe(absorbidos);
      expect(sim.eventos.filter((e) => e.tipo === 'escudo_absorbe')).toHaveLength(absorbidos);
      expect(sim.eventos.filter((e) => e.tipo === 'choque')).toHaveLength(3 - absorbidos);
    }
  });
  test('un solo uso por ruta, sin equipo no se puede y el casco no sube por encima de 5', () => {
    const sin = new Simulacion(5, 2);
    expect(sin.usar_escudo()).toBe(false);
    const sim = new Simulacion(5, 2, { escudo: 5 }); // el motor recorta a 1
    expect(sim.usar_escudo()).toBe(true);
    expect(sim.usar_escudo()).toBe(false);
    expect(sim.casco).toBe(5);
    expect(sim.registro_usos).toEqual([{ t: 0, item: 'escudo' }]);
  });
});

test.describe('Fase 2 · motor: Hielo', () => {
  test('durante 6 s todo va al 50 %, después vuelve a la velocidad normal; los misiles del jefe en vuelo no se frenan', () => {
    const base = new Simulacion(5, 1);
    const frio = new Simulacion(5, 1, { hielo: 1 });
    const misil_a = obj('misil', 0.9);
    misil_a.z0 = 0.95;
    const misil_b = { ...misil_a, id: n_id++ };
    const roca_a = obj('roca', 1);
    const roca_b = { ...roca_a, id: n_id++ };
    base.objetos.push(roca_a, misil_a);
    frio.objetos.push(roca_b, misil_b);
    expect(frio.usar_hielo()).toBe(true);
    expect(frio.hielo_activo).toBe(true);
    avanzar(base, 1000);
    avanzar(frio, 1000);
    expect((1 - roca_b.z) / (1 - roca_a.z)).toBeCloseTo(0.5, 2);
    expect(misil_b.z).toBeCloseTo(misil_a.z, 10); // misil con z0 < 1 y ya volando al usar el hielo: inmune
    avanzar(base, 6000);
    avanzar(frio, 6000);
    expect(frio.hielo_activo).toBe(false);
    const z_antes = roca_b.z;
    const za = roca_a.z;
    avanzar(base, 1000);
    avanzar(frio, 1000);
    if (za > 0.1) expect(z_antes - roca_b.z).toBeCloseTo(za - roca_a.z, 4); // otra vez a velocidad normal
    expect(frio.usar_hielo()).toBe(false); // un uso por ruta
  });
  test('el jefe también se frena (movimiento y cadencia de misiles)', () => {
    const a = new Simulacion(5, 3);
    const b = new Simulacion(5, 3, { hielo: 1 });
    const ja = obj('jefe', 0.3, 0, 42);
    ja.proximo_misil_s = 2;
    const jb = { ...ja, id: n_id++ };
    a.objetos.push(ja);
    b.objetos.push(jb);
    b.usar_hielo();
    avanzar(a, 1500);
    avanzar(b, 1500);
    expect(jb.edad_s).toBeCloseTo(ja.edad_s / 2, 3);
    expect(jb.proximo_misil_s).toBeGreaterThan(ja.proximo_misil_s);
  });
});

test.describe('Fase 2 · motor: Fuego', () => {
  test('12 s activo; un impacto quema 1 por segundo durante 3 s (3 en total, sin acumular) y no cuenta como acierto', () => {
    const sim = new Simulacion(5, 1, { fuego: 1 });
    const o = obj('roca', 0.5, 0, 20);
    sim.objetos.push(o);
    expect(sim.usar_fuego()).toBe(true);
    const p = proyectar(o);
    sim.disparar(p.x, p.y);
    expect(o.vida).toBe(19);
    expect(sim.aciertos).toBe(1);
    avanzar(sim, 600); // segundo impacto dentro de la quemadura: solo refresca
    const q = proyectar(o);
    sim.disparar(q.x, q.y);
    expect(o.vida).toBe(18);
    avanzar(sim, 8000);
    expect(o.vida).toBe(18 - 3); // quemaduras a 1 s, 2 s y 3 s tras el primer impacto; el refresco (fin 3,6 s) no añade un 4.º ni acumula
    expect(sim.aciertos).toBe(2);
    expect(sim.disparos).toBe(2);
  });
  test('una quemadura que mata da los puntos del obstáculo y solo se activa dentro de los 12 s', () => {
    const sim = new Simulacion(5, 1, { fuego: 1 });
    const o = obj('roca', 0.5, 0, 3);
    sim.objetos.push(o);
    sim.usar_fuego();
    const p = proyectar(o);
    sim.disparar(p.x, p.y);
    avanzar(sim, 2300);
    expect(sim.objetos.includes(o)).toBe(false);
    expect(sim.puntos_objetos).toBe(10);
    expect(sim.eventos.length + 1).toBeGreaterThan(0);
    const tarde = new Simulacion(5, 1, { fuego: 1 });
    tarde.usar_fuego();
    avanzar(tarde, 12_100);
    expect(tarde.fuego_activo).toBe(false);
    const o2 = obj('roca', 0.5, 0, 20);
    tarde.objetos.push(o2);
    tarde.casco = 99;
    const p2 = proyectar(o2);
    tarde.disparar(p2.x, p2.y);
    expect(o2.quema_prox_ms).toBeUndefined();
  });
  test('quemar al jefe hasta matarlo cierra la ruta con victoria', () => {
    const sim = new Simulacion(5, 1, { fuego: 1 });
    const j = obj('jefe', 0.3, 0, 2);
    sim.objetos.push(j);
    sim.usar_fuego();
    const p = proyectar(j);
    sim.disparar(p.x, p.y);
    avanzar(sim, 1500);
    expect(sim.completada).toBe(true);
  });
});

test.describe('Fase 2 · motor: Rayo', () => {
  test('5 al principal y 2 a los 2 siguientes (cadena por cercanía); el resto no se toca', () => {
    const sim = new Simulacion(5, 1, { rayo: 1 });
    const [a, b, c, d] = [obj('roca', 0.5, 0, 30), obj('roca', 0.5, 1, 30), obj('roca', 0.5, -1, 30), obj('roca', 0.5, 2, 30)];
    sim.objetos.push(a, b, c, d);
    const p = proyectar(a);
    expect(sim.usar_rayo(p.x, p.y)).toBe(true);
    expect([a.vida, b.vida, c.vida, d.vida]).toEqual([25, 28, 30, 28]);
    expect(sim.registro_usos).toEqual([{ t: 0, item: 'rayo', x: p.x, y: p.y }]);
    expect(sim.aciertos).toBe(0);
    expect(sim.usar_rayo(p.x, p.y)).toBe(false);
  });
  test('contra el jefe: como máximo 5; sin objetivos o con cursor inválido no se consume', () => {
    const sim = new Simulacion(5, 3, { rayo: 1 });
    expect(sim.usar_rayo(0.5, 0.5)).toBe(false);
    sim.objetos.push(obj('jefe', 0.3, 0, 42));
    expect(sim.usar_rayo(NaN, 0)).toBe(false);
    expect(sim.usar_rayo(undefined, 0)).toBe(false);
    expect(sim.reservas.rayo).toBe(1);
    expect(sim.usar_rayo(0.5, 0.5)).toBe(true);
    expect(sim.jefe?.vida).toBe(37);
  });
  test('matar con el rayo da puntos y no cuenta como disparo', () => {
    const sim = new Simulacion(5, 1, { rayo: 1 });
    const a = obj('roca', 0.5, 0, 4);
    sim.objetos.push(a);
    const p = proyectar(a);
    sim.usar_rayo(p.x, p.y);
    expect(sim.objetos.includes(a)).toBe(false);
    expect(sim.puntos_objetos).toBe(10);
    expect(sim.disparos).toBe(0);
  });
});

test.describe('Fase 2 · motor: Corrosión', () => {
  test('1 de daño cada 2 s hasta 4 (jefe: 2); no se acumula; si el objetivo cae, el efecto termina', () => {
    const sim = new Simulacion(5, 1, { corrosion: 1 });
    const o = obj('roca', 0.7, 0, 20);
    sim.objetos.push(o);
    const p = proyectar(o);
    expect(sim.usar_corrosion(p.x, p.y)).toBe(true);
    avanzar(sim, 1900);
    expect(o.vida).toBe(20);
    avanzar(sim, 200);
    expect(o.vida).toBe(19);
    avanzar(sim, 9000);
    expect(o.vida).toBe(16);
    const sj = new Simulacion(5, 3, { corrosion: 1 });
    const j = obj('jefe', 0.3, 0, 42);
    sj.objetos.push(j);
    const pj = proyectar(j);
    sj.usar_corrosion(pj.x, pj.y);
    avanzar(sj, 10_000);
    expect(j.vida).toBe(40);
    const sm = new Simulacion(5, 1, { corrosion: 1 });
    const m = obj('roca', 0.7, 0, 2);
    sm.objetos.push(m);
    const pm = proyectar(m);
    sm.usar_corrosion(pm.x, pm.y);
    avanzar(sm, 10_000);
    expect(sm.objetos.includes(m)).toBe(false);
    expect(sm.puntos_objetos).toBe(10);
  });
});

test.describe('Fase 2 · motor: enfriamiento, existencias y compatibilidad', () => {
  test('los poderes comparten 3 s de enfriamiento y cada uno se usa una vez; Escudo no entra en él', () => {
    const sim = new Simulacion(5, 3, { fuego: 1, hielo: 1, escudo: 1 });
    sim.objetos.push(obj('roca', 0.9));
    expect(sim.usar_fuego()).toBe(true);
    expect(sim.usar_hielo()).toBe(false);
    expect(sim.usar_escudo()).toBe(true);
    avanzar(sim, 2900);
    expect(sim.usar_hielo()).toBe(false);
    avanzar(sim, 200);
    expect(sim.usar_hielo()).toBe(true);
    expect(sim.usar_fuego()).toBe(false);
    expect(sim.poderes_usados).toEqual({ fuego: 1, hielo: 1, rayo: 0, corrosion: 0 });
  });
  test('sin equipo nuevo todo es igual que antes (resultado y reejecución), con los campos nuevos a cero', () => {
    for (const s of [1, 7, 42, 4242]) {
      const { sim, entrada } = jugar(s, 3);
      const r = simular_ruta(JSON.parse(JSON.stringify(entrada)));
      expect(r).toEqual(sim.resultado());
      expect(r).toMatchObject({ escudos_usados: 0, impactos_absorbidos: 0, poderes_usados: { fuego: 0, hielo: 0, rayo: 0, corrosion: 0 } });
    }
  });
  test('un uso de un artículo no equipado no hace nada (ni tiempo ni daño), y un item desconocido tampoco', () => {
    const base: EntradaRuta = { semilla: 7, nivel: 3, disparos: [], carriles: [] };
    const sin = simular_ruta(base);
    const con = simular_ruta({ ...base, usos: [{ t: 1000, item: 'rayo', x: 0, y: 0 }, { t: 2000, item: 'fuego' }, { t: 3000, item: 'escudo' }, { t: 4000, item: 'banana' as tipo_equipo }] });
    expect(con).toEqual(sin);
  });
  test('reejecución idéntica a la partida en vivo con cada poder y con equipos mezclados (nivel 3, 30 semillas)', () => {
    const equipos: equipo_ruta[] = [{ escudo: 1 }, { fuego: 1 }, { hielo: 1 }, { rayo: 1 }, { corrosion: 1 }, { escudo: 1, hielo: 1, reparacion: 2 }, { fuego: 1, rayo: 1, radio: 2 }];
    let usos = 0;
    for (const eq of equipos) {
      for (let k = 0; k < 30; k++) {
        const { sim, entrada } = jugar(1 + k * 7919, 3, eq);
        const a = simular_ruta(JSON.parse(JSON.stringify(entrada)));
        const b = simular_ruta(JSON.parse(JSON.stringify(entrada)));
        expect(a, JSON.stringify(eq)).toEqual(sim.resultado());
        expect(b).toEqual(a);
        usos += a.escudos_usados + a.poderes_usados.fuego + a.poderes_usados.hielo + a.poderes_usados.rayo + a.poderes_usados.corrosion;
      }
    }
    expect(usos).toBeGreaterThan(150);
  });
  test('fuzz: usos aleatorios nunca rompen la simulación, solo se aceptan los posibles y no superan lo equipado', () => {
    let semilla = 12345;
    const rnd = () => ((semilla = (Math.imul(semilla, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    const items: tipo_equipo[] = ['radio', 'reparacion', 'escudo', 'fuego', 'hielo', 'rayo', 'corrosion'];
    for (let i = 0; i < 150; i++) {
      const eq: equipo_ruta = { radio: Math.floor(rnd() * 3), reparacion: Math.floor(rnd() * 3), escudo: Math.floor(rnd() * 3), fuego: Math.floor(rnd() * 3), hielo: Math.floor(rnd() * 3), rayo: Math.floor(rnd() * 3), corrosion: Math.floor(rnd() * 3) };
      const usos = Array.from({ length: Math.floor(rnd() * 30) }, () => ({ t: Math.floor(rnd() * 100_000), item: items[Math.floor(rnd() * items.length)], x: rnd() * 3 - 1.5, y: rnd() * 3 - 1.5 })).sort((a, b) => a.t - b.t);
      const e: EntradaRuta = { semilla: 1 + i * 31, nivel: ((i % 3) + 1) as 1 | 2 | 3, disparos: [], carriles: [], usos, equipo: eq };
      const r = simular_ruta(e);
      expect(simular_ruta(e)).toEqual(r);
      expect(Number.isFinite(r.puntos) && r.casco >= 0 && r.casco <= 5).toBe(true);
      expect(r.escudos_usados).toBeLessThanOrEqual(1);
      for (const k of ['fuego', 'hielo', 'rayo', 'corrosion'] as const) expect(r.poderes_usados[k]).toBeLessThanOrEqual(1);
      expect(r.reparaciones_usadas).toBeLessThanOrEqual(eq.reparacion ?? 0);
    }
  });
});

test.describe('Fase 2 · equipo, catálogo y validación del servidor', () => {
  test('catálogo: Fase 2 con los precios de la propuesta, solo historia y consumible', () => {
    const esperado: Record<string, number> = { poder_fuego: 400, poder_hielo: 400, poder_rayo: 900, poder_corrosion: 400, escudo: 250 };
    for (const i of catalogo_fase2) {
      expect(i.price).toBe(esperado[i.id]);
      expect(i.modes).toEqual(['historia']);
      expect(i.permanent).toBe(false);
    }
    expect(new Set(catalogo.map((i) => i.id)).size).toBe(catalogo.length);
    expect(item_por_id('poder_rayo')?.rarity).toBe('epica');
    expect(id_motor('poder_hielo')).toBe('hielo');
    expect(id_motor('escudo')).toBe('escudo');
  });
  test('límites de equipo: ≤ 4 unidades, ≤ 2 por id, 1 de cada poder y escudo, ≤ 2 poderes distintos', () => {
    const ok = (l: unknown) => validar_equipo(l).ok;
    expect(ok([{ item_id: 'escudo', qty: 1 }, { item_id: 'poder_hielo', qty: 1 }, { item_id: 'reparacion', qty: 2 }])).toBe(true);
    expect(ok([{ item_id: 'poder_fuego', qty: 2 }])).toBe(false);
    expect(ok([{ item_id: 'escudo', qty: 2 }])).toBe(false);
    expect(ok([{ item_id: 'escudo', qty: 1 }, { item_id: 'poder_hielo', qty: 1 }, { item_id: 'poder_rayo', qty: 1 }])).toBe(false);
    expect(max_poderes_ruta).toBe(2);
    expect(ok([{ item_id: 'poder_hielo', qty: 1 }, { item_id: 'reparacion', qty: 2 }, { item_id: 'radio', qty: 2 }])).toBe(false); // 5 unidades
    expect(max_equipo_total).toBe(4);
    expect(ok([{ item_id: 'poder_hielo', qty: 1 }, { item_id: 'poder_hielo', qty: 1 }])).toBe(false);
    expect(ok([{ item_id: 'poder_inventado', qty: 1 }])).toBe(false);
    expect(ok([{ item_id: 'poder_hielo', qty: 1, extra: 1 }])).toBe(false);
    expect(ok([{ item_id: 'radio', qty: 1 }, { item_id: 'reparacion', qty: 1 }])).toBe(true); // Fase 1 intacta
  });
  test('cuerpo de fin: acepta los items nuevos, rechaza los desconocidos y los cursores fuera de [-1, 1]', () => {
    const base = { run_id: '11111111-1111-4111-8111-111111111111', eventos: [], carril: [] };
    const r = leer_cuerpo_fin({ ...base, usos: [{ t: 10, item: 'escudo' }, { t: 10, item: 'rayo', x: 0.2, y: 0.4 }, { t: 20, item: 'fuego', x: 9 }] });
    expect(r.usos).toEqual([{ t: 10, item: 'escudo' }, { t: 10, item: 'rayo', x: 0.2, y: 0.4 }, { t: 20, item: 'fuego' }]);
    expect(() => leer_cuerpo_fin({ ...base, usos: [{ t: 1, item: 'banana' }] })).toThrow();
    expect(() => leer_cuerpo_fin({ ...base, usos: [{ t: 1, item: 'rayo', x: 'a', y: 0 }] })).toThrow();
    expect(() => comprobar_trampas([], [], 3, 90_000, [{ t: 10, item: 'rayo', x: 2, y: 0 } as never])).toThrow();
    expect(() => comprobar_trampas([], [], 3, 90_000, [{ t: 10, item: 'escudo' }, { t: 10, item: 'hielo' }])).not.toThrow(); // mismo instante y distinto artículo: lo decide el motor
    expect(() => comprobar_trampas([], [], 3, 90_000, [{ t: 10, item: 'escudo' }, { t: 10, item: 'escudo' }])).toThrow(); // mismo artículo repetido: trampa
    expect(() => comprobar_trampas([], [], 3, 90_000, [{ t: 20 }, { t: 10 }])).toThrow(); // decrecientes: trampa
  });
});

test.describe('Fase 2 · balance (bot, nivel 3, 200 semillas; números en docs/artefactos/BALANCE_FASE2.md)', () => {
  const N = 200;
  const medir = (equipo?: equipo_ruta) => {
    let g = 0, e3 = 0, dur = 0, pmax = 0, gan = 0;
    for (let k = 0; k < N; k++) {
      const { sim } = jugar(1000 + k * 7919, 3, equipo);
      const r = sim.resultado();
      if (r.completada) { g++; dur += r.duracion_ms; }
      if (r.estrellas === 3) e3++;
      pmax = Math.max(pmax, r.puntos);
      gan += r.puntos;
    }
    return { gana: g / N, e3: e3 / N, dur: dur / Math.max(1, g), pmax, media: gan / N };
  };
  test('el nivel 3 sigue siendo exigente sin equipo; ningún artículo suelto empeora ni dispara la curva; el máximo permitido gana casi siempre', () => {
    const base = medir();
    expect(base.gana).toBeGreaterThan(0.9);
    expect(base.gana).toBeLessThan(0.995);
    expect(base.e3).toBeLessThan(0.8);
    const sueltos: equipo_ruta[] = [{ escudo: 1 }, { fuego: 1 }, { hielo: 1 }, { rayo: 1 }, { corrosion: 1 }];
    for (const eq of sueltos) {
      const m = medir(eq);
      const nombre = JSON.stringify(eq);
      expect(m.gana, nombre).toBeGreaterThanOrEqual(base.gana - 0.01); // ningún poder perjudica
      expect(m.e3 - base.e3, nombre).toBeLessThanOrEqual(0.3); // ni regala las estrellas con una sola unidad
      expect(m.e3, nombre).toBeLessThan(0.95);
      expect(m.pmax, nombre).toBeLessThanOrEqual(base.pmax * 1.05); // la puntuación máxima apenas cambia
      expect(m.dur, nombre).toBeGreaterThan(base.dur * 0.85); // la ruta no se acorta de forma absurda
    }
    for (const eq of [{ escudo: 1, hielo: 1, reparacion: 2 }, { rayo: 1, fuego: 1, radio: 2 }] as equipo_ruta[]) {
      const m = medir(eq);
      expect(m.gana).toBeGreaterThanOrEqual(0.99);
      expect(m.pmax).toBeLessThanOrEqual(base.pmax * 1.05);
    }
  });
  test('economía: una sola unidad de poder cuesta más que lo que paga repetir una ruta de nivel 3 (no se puede farmear con ellos)', () => {
    const repeticion_n3 = 20 + 10 * 3 + 10 * 3;
    for (const i of catalogo_fase2) expect(i.price).toBeGreaterThan(repeticion_n3);
  });
  test('duración de simulación: el tiempo del motor de las rutas con poderes cabe en el margen de la ruta (+25 s)', () => {
    for (let k = 0; k < 20; k++) {
      const { sim } = jugar(50 + k * 13, 3, { fuego: 1, hielo: 1 });
      expect(sim.resultado().duracion_ms).toBeLessThanOrEqual(tiempo_paso_ms(60 * 115));
    }
  });
});
