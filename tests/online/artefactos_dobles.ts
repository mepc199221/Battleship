/**
 * Dobles para artefactos: las funciones SQL reales (migración 0012) sobre PGlite detrás de `rpc`, cifrado con una clave maestra
 * generada en cada ejecución (nunca fija), reloj manual y un «PostgREST» mínimo para el almacén real de historia.
 * Los usuarios se generan con `randomUUID()` y se borran al cerrar: no hay ids ni saldos escritos en el código.
 */
import { randomBytes, randomUUID, createHmac } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import type { SupabaseClient } from '@supabase/supabase-js';
import { almacen_artefactos_por_rpc } from '../../api/_lib/artefactos/almacen_rpc';
import { crear_cripto } from '../../api/_lib/artefactos/cripto';
import { crear_puerto_historia } from '../../api/_lib/artefactos/puerto_historia';
import { crear_handlers_artefactos, type dependencias_artefactos } from '../../api/_lib/artefactos/servicio';
import type { peticion_api, respuesta_api } from '../../api/_lib/handler';
import { crear_almacen_historia } from '../../api/_lib/historia/almacen_supabase';
import { crear_handlers_historia, type dependencias_historia } from '../../api/_lib/historia/servicio';
import { country_catalog } from '../../src/data/country_catalog';
import { crear_base } from './harness';

export const secreto_jwt = randomBytes(24).toString('hex');
const tipos: Record<string, string> = {
  p_user: 'uuid', p_run: 'uuid', p_version: 'int', p_qty: 'int', p_asiento: 'jsonb', p_asientos: 'jsonb', p_dia: 'date', p_antes: 'bigint',
  p_limit: 'int', p_before_ms: 'bigint', p_before_room: 'uuid', p_desde: 'timestamptz', p_equipo: 'jsonb', p_usados: 'jsonb', p_started: 'timestamptz', p_seed: 'bigint', p_level: 'int',
  p_score: 'int', p_hull: 'int', p_shots: 'int', p_hits: 'int', p_duration_ms: 'int', p_stars: 'int', p_devolver: 'boolean',
};

export async function rpc_sql(db: PGlite, funcion: string, args: Record<string, unknown>): Promise<unknown> {
  const claves = Object.keys(args);
  const valores = claves.map((k) => (tipos[k] === 'jsonb' ? JSON.stringify(args[k]) : args[k]));
  const sql = `select public.${funcion}(${claves.map((k, i) => `${k} => $${i + 1}${tipos[k] ? `::${tipos[k]}` : ''}`).join(', ')}) as r`;
  return (await db.query<{ r: unknown }>(sql, valores)).rows[0].r;
}

export function jwt(sub: string): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const c = b64({ alg: 'HS256', typ: 'JWT' });
  const p = b64({ sub, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 600 });
  return `${c}.${p}.${createHmac('sha256', secreto_jwt).update(`${c}.${p}`).digest('base64url')}`;
}

/** Mínimo de PostgREST sobre PGlite para el almacén real de historia: solo las consultas que ese almacén hace. */
function admin_falso(db: PGlite): SupabaseClient {
  const columnas = (c: string) => c.split(',').map((x) => x.trim()).filter((x) => /^[a-z_]+$/.test(x)).join(', ');
  const from = (tabla: string) => {
    const f: { cols: string; eq: [string, unknown][]; gte: [string, string][]; orden?: [string, boolean]; limite?: number; insertar?: Record<string, unknown> } = { cols: '*', eq: [], gte: [] };
    const ejecutar = async (modo: 'varias' | 'una' | 'quizas') => {
      try {
        if (f.insertar) {
          const k = Object.keys(f.insertar);
          const r = await db.query(`insert into public.${tabla} (${k.join(', ')}) values (${k.map((_, i) => `$${i + 1}`).join(', ')}) returning ${f.cols === '*' ? '*' : f.cols}`, k.map((x) => (f.insertar as Record<string, unknown>)[x]));
          return { data: modo === 'varias' ? r.rows : r.rows[0], error: null };
        }
        const dondes = [...f.eq.map(([c], i) => `${c} = $${i + 1}`), ...f.gte.map(([c], i) => `${c} >= $${f.eq.length + i + 1}`)];
        const vals = [...f.eq.map(([, v]) => v), ...f.gte.map(([, v]) => v)];
        const sql = `select ${f.cols} from public.${tabla}${dondes.length ? ` where ${dondes.join(' and ')}` : ''}${f.orden ? ` order by ${f.orden[0]} ${f.orden[1] ? 'asc' : 'desc'}` : ''}${f.limite ? ` limit ${f.limite}` : ''}`;
        const r = await db.query<Record<string, unknown>>(sql, vals);
        const norm = r.rows.map((x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v])));
        return { data: modo === 'varias' ? norm : norm[0] ?? null, error: null };
      } catch (e) {
        const m = e as { code?: string; message?: string };
        return { data: null, error: { code: m.code, message: m.message } };
      }
    };
    const b = {
      select(c = '*') { f.cols = columnas(c) || '*'; return b; },
      insert(v: Record<string, unknown>) { f.insertar = v; return b; },
      eq(c: string, v: unknown) { f.eq.push([c, v]); return b; },
      gte(c: string, v: string) { f.gte.push([c, v]); return b; },
      order(c: string, o: { ascending: boolean }) { f.orden = [c, o.ascending]; return b; },
      limit(n: number) { f.limite = n; return b; },
      single: () => ejecutar('una'),
      maybeSingle: () => ejecutar('quizas'),
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => ejecutar('varias').then(res, rej),
    };
    return b;
  };
  const rpc = async (funcion: string, args: Record<string, unknown>) => {
    try {
      return { data: await rpc_sql(db, funcion, args), error: null };
    } catch (e) {
      const m = e as { code?: string; message?: string };
      return { data: null, error: { code: m.code, message: m.message } };
    }
  };
  return { from, rpc } as unknown as SupabaseClient;
}

export interface entorno_artefactos {
  db: PGlite;
  reloj: { ahora: number };
  deps: dependencias_artefactos;
  h: ReturnType<typeof crear_handlers_artefactos>;
  historia: ReturnType<typeof crear_handlers_historia>;
  simulado: { resultado: () => Record<string, unknown> };
  cripto: ReturnType<typeof crear_cripto>;
  crear_usuario(): Promise<string>;
  http(handler: (req: peticion_api, res: respuesta_api) => Promise<void>, metodo: string, quien: string | null, cuerpo?: unknown, query?: Record<string, string>): Promise<{ estado: number; cuerpo: any }>;
}

export async function montar_artefactos(opciones: { cripto?: ReturnType<typeof crear_cripto>; semillas?: number[]; simular?: dependencias_historia['simular'] } = {}): Promise<entorno_artefactos> {
  process.env.SUPABASE_JWT_SECRET = secreto_jwt;
  const db = await crear_base();
  const reloj = { ahora: Date.UTC(2027, 0, 5, 12, 0, 0) };
  const cripto = opciones.cripto ?? crear_cripto({ claves: { 1: randomBytes(32) } });
  const rpc = (funcion: string, args: Record<string, unknown>) => rpc_sql(db, funcion, args);
  const deps: dependencias_artefactos = { almacen: almacen_artefactos_por_rpc(rpc), cripto, ahora: () => reloj.ahora };
  const h = crear_handlers_artefactos(deps);
  const simulado = { resultado: (): Record<string, unknown> => ({}) };
  const dh: dependencias_historia = {
    almacen: crear_almacen_historia(() => admin_falso(db)),
    simular: opciones.simular ?? (() => ({ completada: true, derrota: false, puntos: 500, casco: 4, disparos: 10, aciertos: 8, duracion_ms: 1000, estrellas: 2, recogidos: { reparacion: 0, radio: 0 }, radios_usados: 0, reparaciones_usadas: 0, ...simulado.resultado() }) as never),
    nivel_de_pais: (c) => country_catalog.find((x) => x.name_en === c)?.level,
    semilla: () => 4242,
    ahora: () => reloj.ahora,
    artefactos: crear_puerto_historia(deps),
  };
  const historia = crear_handlers_historia(dh);
  const usuarios: string[] = [];
  async function crear_usuario() {
    const id = randomUUID();
    const n = `u_${id.slice(0, 8)}`;
    await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)`, [id, `${n}@jugadores.interno`, JSON.stringify({ usuario: n })]);
    usuarios.push(id);
    return id;
  }
  async function http(handler: (req: peticion_api, res: respuesta_api) => Promise<void>, metodo: string, quien: string | null, cuerpo?: unknown, query: Record<string, string> = {}) {
    let estado = 0;
    let respuesta: unknown;
    const res: respuesta_api = { status(c) { estado = c; return res; }, json(c) { respuesta = c; return res; }, setHeader() { return res; } };
    await handler({ method: metodo, headers: quien ? { authorization: `Bearer ${jwt(quien)}` } : {}, body: cuerpo, query }, res);
    return { estado, cuerpo: respuesta as any };
  }
  return { db, reloj, deps, h, historia, simulado, cripto, crear_usuario, http };
}

/** Da `n` Anclas a un usuario por la vía real (asiento «ganada» sellado), sin tocar el tope diario. */
export async function dar_anclas(e: entorno_artefactos, user_id: string, n: number): Promise<void> {
  const { version, estado } = await (await import('../../api/_lib/artefactos/servicio')).cargar_estado(e.deps, user_id);
  const nuevo = { ...estado, s: estado.s + n };
  const r = await e.deps.almacen.acreditar({
    user_id, version, dia: null, saldo_cifrado: e.cripto.sellar_estado(user_id, nuevo),
    asientos: [{ origen: 'regalo', reason: 'ajuste_admin', ref_idx: e.cripto.indice_ref(user_id, `regalo:${randomUUID()}`), importe_cifrado: e.cripto.sellar_importe(user_id, n), saldo_cifrado: e.cripto.sellar_importe(user_id, nuevo.s) }],
  });
  if (!('ok' in r)) throw new Error('no se pudo dar saldo en la prueba');
}
