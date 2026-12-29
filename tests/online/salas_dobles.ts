/**
 * Dobles para probar los endpoints de salas sin Supabase real: base PGlite con las migraciones
 * reales detrás de `rpc_sql`, emisor que graba eventos, amistades en memoria y reloj manual.
 */
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { crear_cripto } from '../../api/_lib/artefactos/cripto';
import type { PGlite } from '@electric-sql/pglite';
import { create_rng } from '../../src/engine/rng';
import { almacen_por_rpc, type emisor_salas, type estado_amistad, type evento_chat, type friendship_lookup } from '../../api/_lib/rooms/almacen';
import { crear_handlers_salas, type dependencias_salas } from '../../api/_lib/rooms/servicio';
import type { peticion_api, respuesta_api } from '../../api/_lib/handler';
import type { room_event } from '../../api/_lib/rooms/types';
import { crear_base } from './harness';

export const secreto_jwt = 'secreto-jwt-solo-de-prueba';
export const ana = '11111111-1111-4111-8111-111111111111';
export const beto = '22222222-2222-4222-8222-222222222222';
export const caro = '33333333-3333-4333-8333-333333333333';
export const t0 = 1_700_000_000_000;

export function jwt(sub: string, exp = Math.floor(Date.now() / 1000) + 600): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const c = b64({ alg: 'HS256', typ: 'JWT' });
  const p = b64({ sub, role: 'authenticated', exp });
  return `${c}.${p}.${createHmac('sha256', secreto_jwt).update(`${c}.${p}`).digest('base64url')}`;
}

export interface entorno_salas {
  db: PGlite;
  handlers: ReturnType<typeof crear_handlers_salas>;
  reloj: { ahora: number };
  eventos: Array<{ canal: string; evento: room_event | evento_chat | Record<string, unknown> }>;
  amistades: Map<string, estado_amistad>;
  llamar(handler: keyof ReturnType<typeof crear_handlers_salas>, quien: string | null, cuerpo?: unknown, query?: Record<string, string>): Promise<{ estado: number; cuerpo: any }>;
}

export async function montar_salas(opciones: { sin_cripto?: boolean } = {}): Promise<entorno_salas> {
  process.env.SUPABASE_JWT_SECRET = secreto_jwt;
  const db = await crear_base();
  for (const [id, nombre] of [[ana, 'ana_1'], [beto, 'beto_2'], [caro, 'caro_3']]) {
    await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)`, [id, `${nombre}@jugadores.interno`, JSON.stringify({ usuario: nombre })]);
  }
  const reloj = { ahora: t0 };
  const eventos: entorno_salas['eventos'] = [];
  const amistades = new Map<string, estado_amistad>();
  const emisor: emisor_salas = {
    async emitir(code, evs) {
      for (const e of evs) eventos.push({ canal: `room:${code}`, evento: structuredClone(e) });
    },
    async notificar(user_id, aviso) {
      eventos.push({ canal: `user:${user_id}`, evento: { ...aviso } });
    },
  };
  const amigos: friendship_lookup = {
    async estado(a, b) {
      return amistades.get([a, b].sort().join('|')) ?? 'none';
    },
  };
  const almacen = almacen_por_rpc(async (funcion, args) => {
    if (funcion === 'rooms_load') return (await db.query<{ r: unknown }>('select public.rooms_load($1) as r', [args.p_code])).rows[0].r;
    if (funcion === 'rooms_guardar') return (await db.query<{ r: unknown }>('select public.rooms_guardar($1::jsonb) as r', [JSON.stringify(args.payload)])).rows[0].r;
    throw new Error(`rpc no soportada en la prueba: ${funcion}`);
  });
  const rng = create_rng(7);
  // Clave de cifrado de la prueba: generada en cada ejecución (nunca fija) para el índice ciego de la declaración de artículo.
  const cripto = crear_cripto({ claves: { 1: randomBytes(32) } });
  const deps: dependencias_salas = {
    almacen, emisor, amistades: amigos, ahora: () => reloj.ahora, rng: () => rng, nuevo_id: () => randomUUID(),
    ...(opciones.sin_cripto ? {} : { indice_sala: (u: string, r: string) => cripto.indice_ref(u, `sala:${r}`) }),
  };
  const handlers = crear_handlers_salas(deps);

  async function llamar(handler: keyof typeof handlers, quien: string | null, cuerpo?: unknown, query: Record<string, string> = {}) {
    let estado = 0;
    let respuesta: unknown;
    const res: respuesta_api = {
      status(c) {
        estado = c;
        return res;
      },
      json(c) {
        respuesta = c;
        return res;
      },
      setHeader() {
        return res;
      },
    };
    const headers: Record<string, string> = quien ? { authorization: quien.startsWith('raw:') ? quien.slice(4) : `Bearer ${jwt(quien)}` } : {};
    const req: peticion_api = { method: handler === 'state' || handler === 'info' ? 'GET' : 'POST', headers, body: cuerpo, query };
    await handlers[handler](req, res);
    return { estado, cuerpo: respuesta as any };
  }
  return { db, handlers, reloj, eventos, amistades, llamar };
}

/** Ejecuta `expire_rooms` con el reloj simulado. */
export async function barrer(db: PGlite, ms: number): Promise<number> {
  const r = await db.query<{ n: number }>('select public.expire_rooms(to_timestamp($1 / 1000.0)) as n', [ms]);
  return r.rows[0].n;
}
