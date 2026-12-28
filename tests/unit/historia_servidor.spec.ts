import { expect, test } from '@playwright/test';
import { createHmac } from 'node:crypto';
import type { peticion_api, respuesta_api } from '../../api/_lib/handler';
import {
  crear_handlers_historia, limite_inicios_hora, type almacen_historia, type cierre_run, type fila_progreso, type run_guardada,
} from '../../api/_lib/historia/servicio';
import { orden_campana, paises_desbloqueados } from '../../src/engine/historia/campana';
import { es_error_pg } from '../../api/_lib/historia/almacen_supabase';
import { ConflictoRunEnCurso, UsuarioInexistente, duracion_max_abierta_ms, duracion_ruta_ms, type EntradaRuta, type ResultadoRuta } from '../../api/_lib/historia/tipos';
import { comprobar_trampas } from '../../api/_lib/historia/validar';
import { country_catalog } from '../../src/data/country_catalog';
import { simular_ruta as simular_real } from '../../api/_lib/historia/motor';
import { Simulacion } from '../../src/engine/historia';
import { bot_jugar } from '../../src/engine/historia/bot';
import { max_usos } from '../../api/_lib/historia/validar';

/** Primeros países de la campaña (siempre abiertos, nivel 1). */
const PAIS1 = orden_campana()[0];
const PAIS2 = orden_campana()[1];
const secreto = 'secreto-de-prueba-generado-en-el-test';
const yo = '0b1f6c1e-6c9e-4f43-9a55-3f1b2f5d7a10';
const otro = '1c2f7d2f-7d0f-4a54-8b66-4a2c3a6e8b21';
const T0 = 1_800_000_000_000;

function token(sub: string): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const c = b64({ alg: 'HS256', typ: 'JWT' });
  const p = b64({ sub, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 600 });
  return `${c}.${p}.${createHmac('sha256', secreto).update(`${c}.${p}`).digest('base64url')}`;
}

async function llamar(h: (req: peticion_api, res: respuesta_api) => Promise<void>, metodo: string, sub: string | null, body?: unknown) {
  const salida = { estado: 0, cuerpo: undefined as any };
  const res: respuesta_api = {
    status(n) { salida.estado = n; return res; },
    json(c) { salida.cuerpo = c; },
    setHeader() {},
  };
  await h({ method: metodo, headers: sub ? { authorization: `Bearer ${token(sub)}` } : {}, body, query: {} }, res);
  return salida;
}

function montar(simulado: Partial<ResultadoRuta> | (() => ResultadoRuta) = {}) {
  const runs = new Map<string, run_guardada & { cierre?: cierre_run }>();
  const progreso = new Map<string, fila_progreso>();
  let reloj = T0;
  let n = 0;
  const entradas: EntradaRuta[] = [];
  const almacen: almacen_historia = {
    async invalidar_en_curso(u) { for (const r of runs.values()) if (r.user_id === u && r.status === 'en_curso') r.status = 'invalida'; },
    async inicios_desde(u, desde) {
      const t = [...runs.values()].filter((r) => r.user_id === u && r.started_at >= desde).map((r) => r.started_at).sort();
      return { total: t.length, mas_antiguo: t[0] ?? null };
    },
    async crear_run(r) { const id = `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`; runs.set(id, { id, status: 'en_curso', ...r }); return id; },
    async obtener_run(id) { const r = runs.get(id); return r ? { ...r } : null; },
    async registrar_fin(c) {
      const r = runs.get(c.run_id);
      if (!r || r.user_id !== c.user_id || r.status !== 'en_curso') return null;
      r.status = c.status; r.cierre = c;
      if (c.status !== 'completada') return { progreso: null };
      const p = progreso.get(`${c.user_id}|${r.country}`);
      const nuevo = { country: r.country, conquered_at: p?.conquered_at ?? 'ahora', best_score: Math.max(p?.best_score ?? 0, c.score), best_time_ms: Math.min(p?.best_time_ms ?? Infinity, c.duration_ms), stars: Math.max(p?.stars ?? 0, c.stars) };
      progreso.set(`${c.user_id}|${r.country}`, nuevo);
      return { progreso: nuevo };
    },
    async progreso(u) { return [...progreso].filter(([k]) => k.startsWith(u)).map(([, v]) => v); },
    async ranking() { return { entries: [], me: null, total_jugadores: 0 }; },
  };
  const base: ResultadoRuta = { completada: true, derrota: false, puntos: 900, casco: 4, disparos: 100, aciertos: 80, duracion_ms: 60_000, estrellas: 2 };
  const h = crear_handlers_historia({
    almacen,
    simular: (e) => { entradas.push(e); return typeof simulado === 'function' ? simulado() : { ...base, ...simulado }; },
    nivel_de_pais: (c) => country_catalog.find((x) => x.name_en === c)?.level,
    semilla: () => 4242,
    ahora: () => reloj,
  });
  const deps_base = { almacen, simular: () => ({ ...base, ...(typeof simulado === 'function' ? {} : simulado) }), nivel_de_pais: (c: string) => country_catalog.find((x) => x.name_en === c)?.level, semilla: () => 4242, ahora: () => reloj };
  return { h, deps_base, almacen, runs, progreso, entradas, avanzar: (ms: number) => { reloj += ms; } };
}

/** Deja todos los países de la campaña abiertos para `u` (conquistando la mitad del orden). */
function abrir_todo(m: { progreso: Map<string, fila_progreso> }, u: string) {
  for (const c of orden_campana().slice(0, Math.ceil(orden_campana().length / 2))) m.progreso.set(`${u}|${c}`, { country: c, conquered_at: 'x', best_score: 1, best_time_ms: 1, stars: 1 });
}

const eventos = (n: number, paso = 400) => Array.from({ length: n }, (_, i) => ({ t: 1000 + i * paso, x: 0.1, y: -0.2 }));

test.describe('historia · servidor', () => {
  test.beforeEach(() => { process.env.SUPABASE_JWT_SECRET = secreto; delete process.env.SENTRY_DSN; });

  test('inicio exige sesión, valida el país y devuelve semilla y nivel del catálogo', async () => {
    const m = montar();
    expect((await llamar(m.h.inicio, 'POST', null, { country: PAIS1 })).estado).toBe(401);
    expect((await llamar(m.h.inicio, 'GET', yo)).estado).toBe(405);
    for (const country of ['Atlantida', '', 5, undefined, 'x'.repeat(200)]) expect((await llamar(m.h.inicio, 'POST', yo, { country })).estado).toBe(400);
    const nivel3 = country_catalog.find((c) => c.level === 3)!;
    abrir_todo(m, yo);
    const r = await llamar(m.h.inicio, 'POST', yo, { country: nivel3.name_en });
    expect(r.estado).toBe(200);
    expect(r.cuerpo).toMatchObject({ seed: 4242, level: 3 });
    expect(r.cuerpo.started_at).toBe(new Date(T0).toISOString());
  });

  test('inicio invalida la partida en curso anterior y limita a 30 por hora', async () => {
    const m = montar();
    const a = (await llamar(m.h.inicio, 'POST', yo, { country: PAIS1 })).cuerpo.run_id;
    await llamar(m.h.inicio, 'POST', yo, { country: PAIS1 });
    expect(m.runs.get(a)!.status).toBe('invalida');
    for (let i = 2; i < limite_inicios_hora; i++) expect((await llamar(m.h.inicio, 'POST', yo, { country: PAIS1 })).estado).toBe(200);
    const r = await llamar(m.h.inicio, 'POST', yo, { country: PAIS1 });
    expect(r.estado).toBe(429);
    expect(r.cuerpo.error.code).toBe('rate_limited');
    expect(r.cuerpo.error.retry_after_s).toBeGreaterThan(0);
    expect((await llamar(m.h.inicio, 'POST', otro, { country: PAIS1 })).estado).toBe(200); // límite por usuario
    m.avanzar(3_600_001);
    expect((await llamar(m.h.inicio, 'POST', yo, { country: PAIS1 })).estado).toBe(200);
  });

  test('fin feliz: ignora la puntuación enviada, guarda el progreso y reenvía el resultado del motor', async () => {
    const m = montar();
    const { run_id } = (await llamar(m.h.inicio, 'POST', yo, { country: PAIS1 })).cuerpo;
    m.avanzar(60_000);
    const r = await llamar(m.h.fin, 'POST', yo, { run_id, eventos: eventos(20), carril: [{ t: 500, c: 1 }], score: 999999, stars: 3 });
    expect(r.estado).toBe(200);
    expect(r.cuerpo).toMatchObject({ status: 'completada', score: 900, stars: 2, conquistado: true });
    expect(r.cuerpo.progreso).toMatchObject({ country: PAIS1, best_score: 900 });
    expect(m.entradas[0]).toMatchObject({ semilla: 4242, nivel: 1 });
    expect(m.entradas[0].disparos).toHaveLength(20);
    expect(m.entradas[0].carriles).toEqual([{ t: 500, c: 1 }]);
  });

  test('derrota y ruta sin terminar no conquistan', async () => {
    for (const [sim, esperado] of [[{ completada: false, derrota: true, casco: 0, estrellas: 0 }, 'derrota'], [{ completada: false, derrota: false }, 'invalida']] as const) {
      const m = montar(sim);
      const { run_id } = (await llamar(m.h.inicio, 'POST', yo, { country: PAIS1 })).cuerpo;
      m.avanzar(60_000);
      const r = await llamar(m.h.fin, 'POST', yo, { run_id, eventos: [] });
      expect(r.cuerpo).toMatchObject({ status: esperado, conquistado: false, stars: 0, progreso: null });
      expect(m.progreso.size).toBe(0);
    }
  });

  test('cierre doble: 409 run_closed y no cambia nada', async () => {
    const m = montar();
    const { run_id } = (await llamar(m.h.inicio, 'POST', yo, { country: PAIS1 })).cuerpo;
    m.avanzar(60_000);
    await llamar(m.h.fin, 'POST', yo, { run_id, eventos: [] });
    const antes = JSON.stringify([...m.progreso]);
    const r = await llamar(m.h.fin, 'POST', yo, { run_id, eventos: [] });
    expect(r.estado).toBe(409);
    expect(r.cuerpo.error.code).toBe('run_closed');
    expect(JSON.stringify([...m.progreso])).toBe(antes);
  });

  test('partida ajena o inexistente: 404 indistinguibles, sin tocar la partida', async () => {
    const m = montar();
    const { run_id } = (await llamar(m.h.inicio, 'POST', yo, { country: PAIS1 })).cuerpo;
    m.avanzar(60_000);
    const ajena = await llamar(m.h.fin, 'POST', otro, { run_id, eventos: [] });
    const falsa = await llamar(m.h.fin, 'POST', otro, { run_id: '00000000-0000-4000-8000-999999999999', eventos: [] });
    expect([ajena.estado, falsa.estado]).toEqual([404, 404]);
    expect(ajena.cuerpo).toEqual(falsa.cuerpo);
    expect(m.runs.get(run_id)!.status).toBe('en_curso');
  });

  test('cuerpos mal formados: 400 y la partida sigue en curso', async () => {
    const m = montar();
    const { run_id } = (await llamar(m.h.inicio, 'POST', yo, { country: PAIS1 })).cuerpo;
    m.avanzar(60_000);
    const malos: unknown[] = [
      null, 'x', { run_id: 'no-uuid', eventos: [] }, { run_id }, { run_id, eventos: 'x' },
      { run_id, eventos: eventos(601) },
      { run_id, eventos: [{ t: 'a', x: 0, y: 0 }] },
      { run_id, eventos: [{ t: 1, x: null, y: 0 }] },
      { run_id, eventos: [{ t: 1, x: Infinity, y: 0 }] },
      { run_id, eventos: [], carril: [{ t: 1, c: 2 }] },
      { run_id, eventos: [], relleno: 'x'.repeat(70_000) },
    ];
    for (const b of malos) expect((await llamar(m.h.fin, 'POST', yo, b)).estado, JSON.stringify(b)?.slice(0, 60)).toBe(400);
    expect(m.runs.get(run_id)!.status).toBe('en_curso');
    expect(m.entradas).toHaveLength(0);
  });

  test('eventos imposibles invalidan la partida (422) sin ejecutar el motor', async () => {
    const casos: [string, () => unknown][] = [
      ['tiempos no crecientes', () => [{ t: 2000, x: 0, y: 0 }, { t: 1000, x: 0, y: 0 }]],
      ['tiempos repetidos', () => [{ t: 2000, x: 0, y: 0 }, { t: 2000, x: 0, y: 0 }]],
      ['tiempo negativo', () => [{ t: -5, x: 0, y: 0 }]],
      ['tiempo fuera de la ruta', () => [{ t: duracion_ruta_ms(1) + 25_001, x: 0, y: 0 }]],
      ['x fuera de rango', () => [{ t: 1000, x: 1.5, y: 0 }]],
      ['y fuera de rango', () => [{ t: 1000, x: 0, y: -1.01 }]],
      ['cadencia sostenida de 5 disparos/s', () => eventos(60, 200)],
    ];
    for (const [nombre, hacer] of casos) {
      const m = montar();
      const { run_id } = (await llamar(m.h.inicio, 'POST', yo, { country: PAIS1 })).cuerpo;
      m.avanzar(60_000);
      const r = await llamar(m.h.fin, 'POST', yo, { run_id, eventos: hacer() });
      expect(r.estado, nombre).toBe(422);
      expect(r.cuerpo.error.code).toBe('invalid_run');
      expect(m.runs.get(run_id)!.status, nombre).toBe('invalida');
      expect(m.entradas).toHaveLength(0);
      expect(m.progreso.size).toBe(0);
    }
  });

  test('victoria con duración real menor al 80 % de su duración simulada: invalida; justo el 80 % pasa', async () => {
    for (const nivel of [1, 2, 3] as const) {
      const pais = country_catalog.find((c) => c.level === nivel)!.name_en;
      const corto = montar({ duracion_ms: duracion_ruta_ms(nivel) });
      abrir_todo(corto, yo);
      const a = (await llamar(corto.h.inicio, 'POST', yo, { country: pais })).cuerpo.run_id;
      corto.avanzar(duracion_ruta_ms(nivel) * 0.8 - 1);
      expect((await llamar(corto.h.fin, 'POST', yo, { run_id: a, eventos: [] })).estado).toBe(422);
      const justo = montar({ duracion_ms: duracion_ruta_ms(nivel) });
      abrir_todo(justo, yo);
      const b = (await llamar(justo.h.inicio, 'POST', yo, { country: pais })).cuerpo.run_id;
      justo.avanzar(duracion_ruta_ms(nivel) * 0.8);
      expect((await llamar(justo.h.fin, 'POST', yo, { run_id: b, eventos: [] })).estado).toBe(200);
    }
  });

  test('cadencia legítima (cañón de 0,35 s) pasa; un motor incoherente invalida', async () => {
    expect(() => comprobar_trampas(eventos(150, 350), [], 1, 60_000)).not.toThrow();
    expect(() => comprobar_trampas(eventos(18, 300), [], 1, 60_000)).toThrow(); // 17 disparos en < 5 s
    const m = montar({ puntos: -1 });
    const { run_id } = (await llamar(m.h.inicio, 'POST', yo, { country: PAIS1 })).cuerpo;
    m.avanzar(60_000);
    expect((await llamar(m.h.fin, 'POST', yo, { run_id, eventos: [] })).estado).toBe(422);
    const roto = montar(() => { throw new Error('boom'); });
    const b = (await llamar(roto.h.inicio, 'POST', yo, { country: PAIS1 })).cuerpo.run_id;
    roto.avanzar(60_000);
    const r = await llamar(roto.h.fin, 'POST', yo, { run_id: b, eventos: [] });
    expect(r.estado).toBe(422);
    expect(JSON.stringify(r.cuerpo)).not.toContain('boom');
  });

  test('progreso: solo lo propio, ordenado por país, y acumula mejores marcas', async () => {
    const m = montar();
    for (const pais of [PAIS1, PAIS2, PAIS1, PAIS1]) {
      const { run_id } = (await llamar(m.h.inicio, 'POST', yo, { country: pais })).cuerpo;
      m.avanzar(60_000);
      await llamar(m.h.fin, 'POST', yo, { run_id, eventos: [] });
      m.avanzar(1);
    }
    const r = await llamar(m.h.progreso, 'GET', yo);
    expect(r.cuerpo.paises.map((p: fila_progreso) => p.country)).toEqual([PAIS1, PAIS2]);
    expect((await llamar(m.h.progreso, 'GET', otro)).cuerpo).toMatchObject({ paises: [], puntos_totales: 0 });
    expect((await llamar(m.h.progreso, 'GET', null)).estado).toBe(401);
    expect((await llamar(m.h.progreso, 'POST', yo)).estado).toBe(405);
  });

  test('la semilla solo se devuelve en inicio (fin y progreso no la incluyen)', async () => {
    const m = montar();
    const { run_id } = (await llamar(m.h.inicio, 'POST', yo, { country: PAIS1 })).cuerpo;
    m.avanzar(60_000);
    const fin = await llamar(m.h.fin, 'POST', yo, { run_id, eventos: [] });
    const prog = await llamar(m.h.progreso, 'GET', yo);
    expect(JSON.stringify([fin.cuerpo, prog.cuerpo])).not.toMatch(/seed|semilla|4242/);
  });

  test('inicio concurrente: un 23505 se reintenta una vez sin duplicar partidas en curso', async () => {
    const m = montar();
    const ajena = await m.almacen.crear_run({ user_id: yo, country: PAIS1, level: 1, seed: 1, started_at: T0 });
    let primera = true;
    const h = crear_handlers_historia({
      ...m.deps_base,
      almacen: {
        ...m.almacen,
        // La otra petición ya creó su partida: la primera inserción choca con el índice único.
        async crear_run(r) { if (primera) { primera = false; throw new ConflictoRunEnCurso(); } return m.almacen.crear_run(r); },
      },
    });
    const r = await llamar(h.inicio, 'POST', yo, { country: PAIS1 });
    expect(r.estado).toBe(200);
    expect(m.runs.get(ajena)!.status).toBe('invalida');
    expect([...m.runs.values()].filter((x) => x.user_id === yo && x.status === 'en_curso')).toHaveLength(1);
  });

  test('inicio con 23505 persistente: 409 run_in_progress, nunca 500', async () => {
    const m = montar();
    const h = crear_handlers_historia({ ...m.deps_base, almacen: { ...m.almacen, async crear_run() { throw new ConflictoRunEnCurso(); } } });
    const r = await llamar(h.inicio, 'POST', yo, { country: PAIS1 });
    expect(r.estado).toBe(409);
    expect(r.cuerpo).toEqual({ error: { code: 'run_in_progress', message: 'Ya hay una partida en curso.' } });
  });

  test('inicio: otros errores del almacén siguen siendo 500 y no se reintentan', async () => {
    const m = montar();
    let llamadas = 0;
    const h = crear_handlers_historia({ ...m.deps_base, almacen: { ...m.almacen, async crear_run() { llamadas++; throw new Error('boom'); } } });
    expect((await llamar(h.inicio, 'POST', yo, { country: PAIS1 })).estado).toBe(500);
    expect(llamadas).toBe(1);
  });

  test('duración máxima abierta: fin pasada ruta + 15 min es invalida (422) y no cierra con progreso', async () => {
    const m = montar();
    const { run_id } = (await llamar(m.h.inicio, 'POST', yo, { country: PAIS1 })).cuerpo;
    m.avanzar(duracion_max_abierta_ms(1) + 1);
    const r = await llamar(m.h.fin, 'POST', yo, { run_id, eventos: [] });
    expect(r.estado).toBe(422);
    expect(r.cuerpo.error.code).toBe('invalid_run');
    expect(m.runs.get(run_id)!.status).toBe('invalida');
    expect(m.progreso.size).toBe(0);
  });

  test('duración máxima abierta: justo en el límite sigue siendo válida y un inicio cierra la vieja como invalida', async () => {
    expect(duracion_max_abierta_ms(1)).toBe(duracion_ruta_ms(1) + 15 * 60 * 1000);
    expect(() => comprobar_trampas([], [], 1, duracion_max_abierta_ms(1))).not.toThrow();
    expect(() => comprobar_trampas([], [], 1, duracion_max_abierta_ms(1) + 1)).toThrow();
    const m = montar();
    const vieja = (await llamar(m.h.inicio, 'POST', yo, { country: PAIS1 })).cuerpo.run_id;
    m.avanzar(60 * 60 * 1000 - 1);
    await llamar(m.h.inicio, 'POST', yo, { country: PAIS1 });
    expect(m.runs.get(vieja)!.status).toBe('invalida');
  });

  test('JSON inválido: el getter de req.body lanza y la respuesta es 400 invalid_request en inicio y fin', async () => {
    const m = montar();
    for (const h of [m.h.inicio, m.h.fin]) {
      const salida = { estado: 0, cuerpo: undefined as any };
      const res: respuesta_api = { status(n) { salida.estado = n; return res; }, json(c) { salida.cuerpo = c; }, setHeader() {} };
      const req = { method: 'POST', headers: { authorization: `Bearer ${token(yo)}` }, query: {} } as peticion_api;
      Object.defineProperty(req, 'body', { get() { throw new SyntaxError('Invalid JSON'); } });
      await h(req, res);
      expect(salida.estado).toBe(400);
      expect(salida.cuerpo.error.code).toBe('invalid_request');
    }
    expect(m.runs.size).toBe(0);
  });

  test('usuario borrado (23503): inicio da 401 sin filtrar detalles', async () => {
    const m = montar();
    const h = crear_handlers_historia({ ...m.deps_base, almacen: { ...m.almacen, async crear_run() { throw new UsuarioInexistente(); } } });
    const r = await llamar(h.inicio, 'POST', yo, { country: PAIS1 });
    expect(r.estado).toBe(401);
    expect(JSON.stringify(r.cuerpo)).not.toMatch(/auth\.users|fkey|23503|foreign/i);
  });

  test('detección de errores de Postgres robusta a code, message y details', async () => {
    expect(es_error_pg({ code: '23505' }, '23505', /duplicate key/i)).toBe(true);
    expect(es_error_pg({ message: 'duplicate key value violates unique constraint "story_runs_en_curso_uidx"' }, '23505', /duplicate key/i)).toBe(true);
    expect(es_error_pg({ details: 'Key (user_id)=(x) already exists. 23505' }, '23505', /duplicate key/i)).toBe(true);
    expect(es_error_pg({ code: '23503', message: 'x' }, '23505', /duplicate key/i)).toBe(false);
    expect(es_error_pg(null, '23505', /duplicate key/i)).toBe(false);
    expect(es_error_pg({ message: 'insert or update violates foreign key constraint "story_runs_user_id_fkey"' }, '23503', /foreign key/i)).toBe(true);
  });

  test('derrota rápida legítima: 10 s simulados con 9 s reales es derrota (no conquista); con 1 s real, invalida', async () => {
    const derrota = { completada: false, derrota: true, casco: 0, puntos: 120, estrellas: 0 as const, duracion_ms: 10_000 };
    const ok = montar(derrota);
    const a = (await llamar(ok.h.inicio, 'POST', yo, { country: PAIS1 })).cuerpo.run_id;
    ok.avanzar(9000);
    const r = await llamar(ok.h.fin, 'POST', yo, { run_id: a, eventos: [] });
    expect(r.estado).toBe(200);
    expect(r.cuerpo).toMatchObject({ status: 'derrota', score: 120, stars: 0, conquistado: false, progreso: null });
    expect(ok.runs.get(a)!.cierre!.duration_ms).toBe(10_000);
    expect(ok.progreso.size).toBe(0);

    const trampa = montar(derrota);
    const b = (await llamar(trampa.h.inicio, 'POST', yo, { country: PAIS1 })).cuerpo.run_id;
    trampa.avanzar(1000);
    const t = await llamar(trampa.h.fin, 'POST', yo, { run_id: b, eventos: [] });
    expect(t.estado).toBe(422);
    expect(trampa.runs.get(b)!.status).toBe('invalida');
  });

  test('victoria cerrada antes del 80 % de su duración simulada: invalida y sin progreso', async () => {
    const m = montar({ duracion_ms: 60_000 });
    const { run_id } = (await llamar(m.h.inicio, 'POST', yo, { country: PAIS1 })).cuerpo;
    m.avanzar(30_000);
    expect((await llamar(m.h.fin, 'POST', yo, { run_id, eventos: [] })).estado).toBe(422);
    expect(m.progreso.size).toBe(0);
  });

  test('jefe que cae después de ruta + 5 s (hasta la prórroga de 25 s) es una victoria válida (6.8)', async () => {
    const dur = duracion_ruta_ms(3) + 8000; // p. ej. 98 s en Japón
    const nivel3 = country_catalog.find((c) => c.level === 3)!.name_en;
    const m = montar({ duracion_ms: dur });
    abrir_todo(m, yo);
    const { run_id } = (await llamar(m.h.inicio, 'POST', yo, { country: nivel3 })).cuerpo;
    m.avanzar(dur + 2000);
    const r = await llamar(m.h.fin, 'POST', yo, { run_id, eventos: [{ t: dur - 500, x: 0, y: 0 }] });
    expect(r.estado).toBe(200);
    expect(r.cuerpo.status).toBe('completada');
    expect(() => comprobar_trampas([], [{ t: duracion_ruta_ms(3) + 25_000, c: 1 }], 3, dur)).not.toThrow();
    expect(() => comprobar_trampas([], [{ t: duracion_ruta_ms(3) + 25_001, c: 1 }], 3, dur)).toThrow();
  });

  test('campaña: país bloqueado da 403 country_locked sin revelar el orden y sin consumir el límite ni crear partida', async () => {
    const m = montar();
    const bloqueado = orden_campana()[10];
    const r = await llamar(m.h.inicio, 'POST', yo, { country: bloqueado });
    expect(r.estado).toBe(403);
    expect(r.cuerpo).toEqual({ error: { code: 'country_locked', message: 'Ese país aún está bloqueado.' } });
    expect(m.runs.size).toBe(0);
    expect((await llamar(m.h.inicio, 'POST', yo, { country: orden_campana()[0] })).estado).toBe(200);
  });

  test('campaña: al conquistar se abren 2 países, fin lo informa y repetir un conquistado sigue permitido', async () => {
    const m = montar({ puntos: 900, estrellas: 2 });
    const orden = orden_campana();
    const pais = orden[0];
    expect((await llamar(m.h.inicio, 'POST', yo, { country: orden[3] })).estado).toBe(403);
    const { run_id } = (await llamar(m.h.inicio, 'POST', yo, { country: pais })).cuerpo;
    m.avanzar(60_000);
    const f = await llamar(m.h.fin, 'POST', yo, { run_id, eventos: [] });
    expect(f.estado).toBe(200);
    expect(f.cuerpo.desbloqueados_nuevos).toEqual(orden.slice(3, 5));
    expect(f.cuerpo.puntos_totales).toBe(900);
    expect(f.cuerpo.progreso).toMatchObject({ country: pais }); // campos anteriores intactos
    expect((await llamar(m.h.inicio, 'POST', yo, { country: orden[3] })).estado).toBe(200);
    // Repetir el conquistado: permitido y, sin país nuevo, no abre nada.
    m.avanzar(1);
    const otra = (await llamar(m.h.inicio, 'POST', yo, { country: pais })).cuerpo.run_id;
    m.avanzar(60_000);
    const f2 = await llamar(m.h.fin, 'POST', yo, { run_id: otra, eventos: [] });
    expect(f2.cuerpo.desbloqueados_nuevos).toEqual([]);
    expect(f2.cuerpo.puntos_totales).toBe(900);
  });

  test('campaña: progreso devuelve desbloqueados, siguientes y totales; derrotas y repeticiones peores no suman', async () => {
    let tanda = 0;
    const resultados: Partial<ResultadoRuta>[] = [{ puntos: 500, estrellas: 1 }, { puntos: 300, estrellas: 3 }, { completada: false, derrota: true, casco: 0, puntos: 700, estrellas: 0 }];
    const m = montar(() => ({ completada: true, derrota: false, puntos: 900, casco: 4, disparos: 100, aciertos: 80, duracion_ms: 60_000, estrellas: 2, ...resultados[tanda++] }) as ResultadoRuta);
    const [a, b] = orden_campana();
    for (const pais of [a, a, b]) {
      const { run_id } = (await llamar(m.h.inicio, 'POST', yo, { country: pais })).cuerpo;
      m.avanzar(60_000);
      await llamar(m.h.fin, 'POST', yo, { run_id, eventos: [] });
      m.avanzar(1);
    }
    const p = (await llamar(m.h.progreso, 'GET', yo)).cuerpo;
    expect(p.puntos_totales).toBe(500); // a: mejor 500 (la peor 300 no resta); b: derrota, no cuenta
    expect(p.estrellas_totales).toBe(3); // 1 (el motor doble) + 2 por la repetición peor
    expect(p.conquistados_total).toBe(1);
    expect(p.desbloqueados).toEqual(paises_desbloqueados([a]));
    expect(p.siguientes).toEqual(orden_campana().slice(5, 7));
    expect(p.paises).toHaveLength(1);
    const otro_usuario = (await llamar(m.h.progreso, 'GET', otro)).cuerpo;
    expect(otro_usuario).toMatchObject({ puntos_totales: 0, conquistados_total: 0, desbloqueados: orden_campana().slice(0, 3) });
  });
});

test.describe('historia · servidor · usos del Radio (10.x)', () => {
  test.beforeEach(() => { process.env.SUPABASE_JWT_SECRET = secreto; delete process.env.SENTRY_DSN; });

  async function abrir(m: ReturnType<typeof montar>, pais = PAIS1, espera = 60_000) {
    const { run_id } = (await llamar(m.h.inicio, 'POST', yo, { country: pais })).cuerpo;
    m.avanzar(espera);
    return run_id as string;
  }

  test('usos válidos llegan al motor; sin `usos` (cliente antiguo) funciona y se pasa vacío', async () => {
    const m = montar({ radios_usados: 2, recogidos: { reparacion: 0, radio: 2 } });
    const run_id = await abrir(m);
    const r = await llamar(m.h.fin, 'POST', yo, { run_id, eventos: [], usos: [{ t: 8000 }, { t: 12_000 }] });
    expect(r.estado).toBe(200);
    expect(m.entradas[0].usos).toEqual([{ t: 8000 }, { t: 12_000 }]);
    const m2 = montar();
    const run2 = await abrir(m2);
    expect((await llamar(m2.h.fin, 'POST', yo, { run_id: run2, eventos: [] })).estado).toBe(200);
    expect(m2.entradas[0].usos).toEqual([]);
  });

  test('forma inválida de `usos`: 400 y la partida sigue en curso', async () => {
    const m = montar();
    const run_id = await abrir(m);
    const malos: unknown[] = [
      'x', 5, {}, false, [1], [null], [[]], [{}], [{ t: 'a' }], [{ t: NaN }], [{ t: null }], [{ t: '5' }],
      Array.from({ length: max_usos + 1 }, (_, i) => ({ t: 1000 + i * 2000 })),
      Array.from({ length: 500 }, (_, i) => ({ t: 1000 + i * 2000 })),
    ];
    for (const usos of malos) {
      const r = await llamar(m.h.fin, 'POST', yo, { run_id, eventos: [], usos });
      // `false` tampoco es un arreglo.
      expect(r.estado, JSON.stringify(usos)?.slice(0, 50)).toBe(400);
    }
    expect(m.runs.get(run_id)!.status).toBe('en_curso');
    expect(m.entradas).toHaveLength(0);
  });

  test('tiempos de `usos` no crecientes, repetidos, negativos o fuera de la ruta: 422 e invalida', async () => {
    const casos: [string, { t: number }[]][] = [
      ['no creciente', [{ t: 9000 }, { t: 8000 }]],
      ['repetido', [{ t: 9000 }, { t: 9000 }]],
      ['negativo', [{ t: -1 }]],
      ['fuera de la ruta', [{ t: duracion_ruta_ms(1) + 25_001 }]],
    ];
    for (const [nombre, usos] of casos) {
      const m = montar();
      const run_id = await abrir(m);
      const r = await llamar(m.h.fin, 'POST', yo, { run_id, eventos: [], usos });
      expect(r.estado, nombre).toBe(422);
      expect(r.cuerpo.error.code).toBe('invalid_run');
      expect(m.runs.get(run_id)!.status).toBe('invalida');
      expect(m.entradas).toHaveLength(0);
    }
    // el margen es el mismo que el de los demás eventos
    expect(() => comprobar_trampas([], [], 1, 60_000, [{ t: duracion_ruta_ms(1) + 25_000 }])).not.toThrow();
  });

  test('uso imposible (el motor acepta menos usos de los enviados): 422 e invalida, sin progreso', async () => {
    const m = montar({ radios_usados: 0 });
    const run_id = await abrir(m);
    const r = await llamar(m.h.fin, 'POST', yo, { run_id, eventos: [], usos: [{ t: 8000 }] });
    expect(r.estado).toBe(422);
    expect(m.runs.get(run_id)!.status).toBe('invalida');
    expect(m.progreso.size).toBe(0);
  });

  test('con el motor real: un Radio en el nivel 1 (sin cajas) es imposible → 422; dos usos en el nivel 2 también', async () => {
    const nivel2 = country_catalog.find((c) => c.level === 2)!.name_en;
    for (const [pais, usos] of [[PAIS1, [{ t: 9000 }]], [nivel2, [{ t: 9000 }, { t: 12_000 }]]] as const) {
      const m = montar();
      abrir_todo(m, yo);
      const h = crear_handlers_historia({ ...m.deps_base, simular: simular_real });
      const { run_id } = (await llamar(h.inicio, 'POST', yo, { country: pais })).cuerpo;
      m.avanzar(80_000);
      const r = await llamar(h.fin, 'POST', yo, { run_id, eventos: [], usos });
      expect(r.estado, pais).toBe(422);
    }
  });

  test('con el motor real: una partida legítima con Radio se acepta y los puntos salen del servidor', async () => {
    const nivel2 = country_catalog.find((c) => c.level === 2)!.name_en;
    let semilla = 0;
    let sim = new Simulacion(1, 2);
    for (let s = 1; s < 200 && sim.radios_usados === 0; s++) {
      semilla = s;
      sim = new Simulacion(s, 2);
      for (let n = 0; !sim.terminada && n < 12_000; n++) { bot_jugar(sim); sim.paso(); }
    }
    expect(sim.radios_usados).toBeGreaterThan(0);
    const esperado = sim.resultado();
    const m = montar();
    abrir_todo(m, yo);
    const h = crear_handlers_historia({ ...m.deps_base, simular: simular_real, semilla: () => semilla });
    const { run_id } = (await llamar(h.inicio, 'POST', yo, { country: nivel2 })).cuerpo;
    m.avanzar(esperado.duracion_ms + 1000);
    const r = await llamar(h.fin, 'POST', yo, {
      run_id, eventos: sim.registro_disparos, carril: sim.registro_carriles, usos: sim.registro_usos,
      // lo que el cliente «afirme» no cuenta:
      score: 999_999, stars: 3, recogidos: { reparacion: 99, radio: 99 }, radios_usados: 0, casco: 5,
    });
    expect(r.estado).toBe(200);
    expect(r.cuerpo.status).toBe(esperado.completada ? 'completada' : 'derrota');
    expect(r.cuerpo.score).toBe(Math.round(esperado.puntos));
    expect(r.cuerpo.stars).toBe(esperado.completada ? esperado.estrellas : 0);
  });

  test('el mismo registro SIN `usos` no gana lo que ganó el Radio (los usos solo cuentan si se envían)', async () => {
    let semilla = 0;
    let sim = new Simulacion(1, 3);
    for (let s = 1; s < 200 && sim.radios_usados === 0; s++) {
      semilla = s;
      sim = new Simulacion(s, 3);
      for (let n = 0; !sim.terminada && n < 12_000; n++) { bot_jugar(sim); sim.paso(); }
    }
    const nivel3 = country_catalog.find((c) => c.level === 3)!.name_en;
    const m = montar();
    abrir_todo(m, yo);
    const h = crear_handlers_historia({ ...m.deps_base, simular: simular_real, semilla: () => semilla });
    const { run_id } = (await llamar(h.inicio, 'POST', yo, { country: nivel3 })).cuerpo;
    m.avanzar(100_000);
    const con = simular_real({ semilla, nivel: 3, disparos: sim.registro_disparos, carriles: sim.registro_carriles, usos: sim.registro_usos });
    const sin = simular_real({ semilla, nivel: 3, disparos: sim.registro_disparos, carriles: sim.registro_carriles });
    expect(sin.radios_usados).toBe(0);
    expect(sin.puntos).toBeLessThanOrEqual(con.puntos);
    const r = await llamar(h.fin, 'POST', yo, { run_id, eventos: sim.registro_disparos, carril: sim.registro_carriles });
    expect(r.estado).toBe(200);
    expect(r.cuerpo.score).toBe(Math.round(sin.puntos));
  });

  test('concurrencia: dos `fin` simultáneos con `usos` cierran una sola vez (200 y 409), sin doble conquista', async () => {
    const m = montar({ radios_usados: 1 });
    const run_id = await abrir(m);
    const cuerpo = { run_id, eventos: [], usos: [{ t: 8000 }] };
    const [a, b] = await Promise.all([llamar(m.h.fin, 'POST', yo, cuerpo), llamar(m.h.fin, 'POST', yo, cuerpo)]);
    expect([a.estado, b.estado].sort()).toEqual([200, 409]);
    expect(m.progreso.size).toBe(1);
    expect(m.progreso.get(`${yo}|${PAIS1}`)?.best_score).toBe(900);
  });
});
