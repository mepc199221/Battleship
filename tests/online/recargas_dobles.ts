/**
 * Dobles para recargas: las funciones SQL reales (migraciones 0012 y 0015) sobre PGlite detrás de `rpc`, cifrado con una clave
 * maestra generada en cada ejecución, pasarelas simuladas con secretos generados al vuelo y reloj manual. Los usuarios se generan
 * con `randomUUID()`: no hay ids, claves ni importes de usuarios escritos en el código.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { almacen_artefactos_por_rpc } from '../../api/_lib/artefactos/almacen_rpc';
import { crear_cripto } from '../../api/_lib/artefactos/cripto';
import { crear_handlers_artefactos, type dependencias_artefactos } from '../../api/_lib/artefactos/servicio';
import type { peticion_api, respuesta_api } from '../../api/_lib/handler';
import { almacen_recargas_por_rpc } from '../../api/_lib/recargas/almacen_rpc';
import { crear_cripto_recargas } from '../../api/_lib/recargas/cripto';
import { crear_pasarela_simulada, type pasarela_simulada } from '../../api/_lib/recargas/pasarela_simulada';
import { crear_handlers_recargas, type dependencias_recargas } from '../../api/_lib/recargas/servicio';
import { crear_servicio_tasa } from '../../api/_lib/recargas/tasa';
import type { verificador_bancario } from '../../api/_lib/recargas/tipos';
import { crear_base } from './harness';
import { jwt, secreto_jwt } from './artefactos_dobles';

const tipos: Record<string, string> = {
  p_user: 'uuid', p_pedido: 'uuid', p_id: 'uuid', p_version: 'int', p_asiento: 'jsonb', p_asientos: 'jsonb', p_dia: 'date', p_antes: 'bigint',
  p_limit: 'int', p_desde: 'timestamptz', p_desde_pagados: 'timestamptz', p_expira: 'timestamptz', p_creado: 'timestamptz', p_ahora: 'timestamptz', p_estados: 'jsonb',
  p_tasa_micro: 'bigint', p_qty: 'int',
};

export async function rpc_sql(db: PGlite, funcion: string, args: Record<string, unknown>): Promise<unknown> {
  const claves = Object.keys(args);
  const valores = claves.map((k) => (tipos[k] === 'jsonb' ? JSON.stringify(args[k]) : args[k]));
  const sql = `select public.${funcion}(${claves.map((k, i) => `${k} => $${i + 1}${tipos[k] ? `::${tipos[k]}` : ''}`).join(', ')}) as r`;
  return (await db.query<{ r: unknown }>(sql, valores)).rows[0].r;
}

/** Entorno del servidor de pruebas: claves FALSAS generadas al vuelo (nunca reales). */
export function entorno_base(extra: Record<string, string> = {}): Record<string, string> {
  const falso = () => randomBytes(18).toString('hex');
  return {
    RECARGAS: 'on', RECARGAS_URL_BASE: 'https://app.invalid',
    STRIPE_ENABLED: 'on', STRIPE_SECRET_KEY: falso(), STRIPE_WEBHOOK_SECRET: falso(),
    PAYPAL_ENABLED: 'on', PAYPAL_CLIENT_ID: falso(), PAYPAL_CLIENT_SECRET: falso(), PAYPAL_WEBHOOK_ID: falso(),
    CRON_SECRET: falso(), RECARGAS_ADMIN_SECRET: falso(), RECARGAS_ANTIGUEDAD_H: '24',
    ...extra,
  };
}

export interface entorno_recargas {
  db: PGlite;
  reloj: { ahora: number };
  env: Record<string, string>;
  deps: dependencias_recargas;
  h: ReturnType<typeof crear_handlers_recargas>;
  art: ReturnType<typeof crear_handlers_artefactos>;
  stripe: pasarela_simulada;
  paypal: pasarela_simulada;
  secreto_stripe: string;
  cripto: ReturnType<typeof crear_cripto>;
  cripto_r: ReturnType<typeof crear_cripto_recargas>;
  tasa_fuente: { valor: string | null; cae: boolean; llamadas: number };
  verificador: { activo: verificador_bancario | null };
  crear_usuario(opciones?: { antiguedad_h?: number }): Promise<string>;
  http(handler: (req: peticion_api, res: respuesta_api) => Promise<void>, metodo: string, quien: string | null, cuerpo?: unknown, query?: Record<string, string>, cabeceras?: Record<string, string>, crudo?: string): Promise<{ estado: number; cuerpo: any }>;
  /** Envía un aviso firmado al webhook de la pasarela simulada. */
  aviso(pasarela: 'stripe' | 'paypal', tipo: string, ref: string | null, opciones?: { id?: string; pedido?: string | null; firma?: string }): Promise<{ estado: number; cuerpo: any }>;
  saldo(u: string): Promise<number>;
  libro(u: string): Promise<{ origen: string; reason: string; delta: number; balance_after: number }[]>;
  pedido(ref: string): Promise<{ estado: string; revision: boolean }>;
  crear_pedido(u: string, metodo?: string, paquete?: string, extra?: object): Promise<{ estado: number; cuerpo: any }>;
  dar_anclas(u: string, n: number): Promise<void>;
  cerrar(): Promise<void>;
}

export async function montar_recargas(opciones: { env?: Record<string, string>; sin_cifrado?: boolean } = {}): Promise<entorno_recargas> {
  process.env.SUPABASE_JWT_SECRET = secreto_jwt;
  const db = await crear_base();
  const reloj = { ahora: Date.UTC(2027, 0, 5, 12, 0, 0) };
  const claves: Record<number, Buffer> = opciones.sin_cifrado ? {} : { 1: randomBytes(32) };
  const cripto = crear_cripto({ claves });
  const cripto_r = crear_cripto_recargas({ claves });
  const rpc = (f: string, a: Record<string, unknown>) => rpc_sql(db, f, a);
  const art_deps: dependencias_artefactos = { almacen: almacen_artefactos_por_rpc(rpc), cripto, ahora: () => reloj.ahora };
  const almacen = almacen_recargas_por_rpc(rpc);
  const env = entorno_base(opciones.env);
  const secreto_stripe = randomBytes(16).toString('hex');
  const stripe = crear_pasarela_simulada(secreto_stripe);
  const paypal = crear_pasarela_simulada(randomBytes(16).toString('hex'));
  const tasa_fuente = { valor: null as string | null, cae: false, llamadas: 0 };
  const verificador = { activo: null as verificador_bancario | null };
  const fetch_tasa = (async () => {
    tasa_fuente.llamadas++;
    if (tasa_fuente.cae || tasa_fuente.valor === null) return new Response('no', { status: 503 });
    return new Response(JSON.stringify({ promedio: tasa_fuente.valor }), { status: 200 });
  }) as unknown as typeof fetch;
  const tasa = crear_servicio_tasa({ almacen, fetch: fetch_tasa, ahora: () => reloj.ahora, env: () => env });
  const deps: dependencias_recargas = {
    almacen, art: art_deps, cripto: cripto_r, tasa, env: () => env,
    obtener_pasarela: (m) => (m === 'stripe' ? stripe.pasarela : m === 'paypal' ? paypal.pasarela : null),
    get verificador() { return verificador.activo; },
    ahora: () => reloj.ahora, uuid: () => randomUUID(),
  } as dependencias_recargas;
  const h = crear_handlers_recargas(deps);
  const art = crear_handlers_artefactos(art_deps);
  const usuarios: string[] = [];

  async function http(handler: (req: peticion_api, res: respuesta_api) => Promise<void>, metodo: string, quien: string | null, cuerpo?: unknown, query: Record<string, string> = {}, cabeceras: Record<string, string> = {}, crudo?: string) {
    const headers: Record<string, string> = { ...(quien ? { authorization: `Bearer ${jwt(quien)}` } : {}), ...cabeceras };
    const req: peticion_api = { method: metodo, headers, body: cuerpo, query, ...(crudo !== undefined ? { rawBody: crudo } : {}) };
    let estado = 0;
    let salida: unknown;
    const res: respuesta_api = { status(c) { estado = c; return res; }, json(c) { salida = c; return undefined; }, setHeader() { return undefined; } };
    await handler(req, res);
    return { estado, cuerpo: salida as any };
  }

  const o: entorno_recargas = {
    db, reloj, env, deps, h, art, stripe, paypal, secreto_stripe, cripto, cripto_r, tasa_fuente, verificador, http,
    async crear_usuario(op = {}) {
      const id = randomUUID();
      await db.query(`insert into auth.users (id, email, created_at) values ($1, $2, now() - ($3 || ' hours')::interval)`, [id, `u_${id.slice(0, 8)}`, String(op.antiguedad_h ?? 100)]);
      usuarios.push(id);
      return id;
    },
    async aviso(pasarela, tipo, ref, opciones = {}) {
      const g = pasarela === 'stripe' ? stripe : paypal;
      const { cabeceras, cuerpo } = g.evento(tipo, ref, opciones);
      return http(pasarela === 'stripe' ? h.webhook_stripe : h.webhook_paypal, 'POST', null, undefined, {}, cabeceras, cuerpo);
    },
    async saldo(u) { return (await http(art.saldo, 'GET', u)).cuerpo.balance as number; },
    async libro(u) { return (await http(art.historial, 'GET', u)).cuerpo.movements; },
    async pedido(ref) { const f = (await db.query<{ estado: string; revision: boolean }>('select estado, revision from public.recarga_pedidos where id = $1', [ref])).rows[0]; return f; },
    crear_pedido(u, metodo = 'stripe', paquete = 'marinero', extra = {}) {
      return http(h.crear, 'POST', u, { paquete_id: paquete, metodo, idem_key: randomUUID(), terminos: '2026-12-28-borrador', ...extra });
    },
    async dar_anclas(u, n) {
      // Regalo del servidor al libro (origen `regalo`), como lo haría un ajuste administrativo, usando el mismo mecanismo atómico.
      const { cargar_estado } = await import('../../api/_lib/artefactos/servicio');
      const { version, estado } = await cargar_estado(art_deps, u);
      const saldo = estado.s + n;
      await art_deps.almacen.acreditar({
        user_id: u, version, saldo_cifrado: cripto.sellar_estado(u, { ...estado, s: saldo }), dia: null,
        asientos: [{ origen: 'regalo', reason: 'ajuste_admin', ref_idx: cripto.indice_ref(u, `regalo:${randomUUID()}`), importe_cifrado: cripto.sellar_importe(u, n), saldo_cifrado: cripto.sellar_importe(u, saldo) }],
      });
    },
    async cerrar() {
      for (const u of usuarios) await db.query('delete from auth.users where id = $1', [u]);
      await db.close();
    },
  };
  return o;
}
