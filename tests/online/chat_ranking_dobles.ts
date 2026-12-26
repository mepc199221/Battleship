/** Dobles para chat y ranking: las funciones SQL reales (migraciones 0006/0007) sobre PGlite, emisor que graba y reloj manual. */
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { almacen_chat_por_rpc } from '../../api/_lib/chat/almacen_rpc';
import { crear_handlers_chat } from '../../api/_lib/chat/servicio';
import type { peticion_api, respuesta_api } from '../../api/_lib/handler';
import { almacen_ranking_por_rpc } from '../../api/_lib/ranking/almacen_rpc';
import { crear_handlers_ranking } from '../../api/_lib/ranking/servicio';
import { jwt, montar_salas, type entorno_salas } from './salas_dobles';

export interface entorno_cr extends entorno_salas {
  chat: ReturnType<typeof crear_handlers_chat>;
  ranking: ReturnType<typeof crear_handlers_ranking>;
  http(handler: (req: peticion_api, res: respuesta_api) => Promise<void>, metodo: string, quien: string | null, cuerpo?: unknown, query?: Record<string, string>): Promise<{ estado: number; cuerpo: any }>;
}

export async function montar_chat_ranking(): Promise<entorno_cr> {
  const e = await montar_salas();
  const db = e.db;
  const chat = crear_handlers_chat({
    almacen: almacen_chat_por_rpc(async (funcion, args) => {
      const claves = Object.keys(args);
      const sql = `select public.${funcion}(${claves.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`;
      return (await db.query<{ r: unknown }>(sql, claves.map((k) => args[k]))).rows[0].r;
    }),
    emisor: { async emitir(code, evs) { for (const ev of evs) e.eventos.push({ canal: `room:${code}`, evento: structuredClone(ev) }); } },
    ahora: () => e.reloj.ahora,
  });
  const ranking = crear_handlers_ranking({
    almacen: almacen_ranking_por_rpc(async (funcion, args) => {
      const claves = Object.keys(args);
      const tipos: Record<string, string> = { p_user: 'uuid', p_before_ms: 'bigint', p_before_room: 'uuid', p_limit: 'int', p_room: 'uuid' };
      const sql = `select public.${funcion}(${claves.map((k, i) => `${k} => $${i + 1}::${tipos[k]}`).join(', ')}) as r`;
      return (await db.query<{ r: unknown }>(sql, claves.map((k) => args[k]))).rows[0].r;
    }),
  });
  async function http(handler: (req: peticion_api, res: respuesta_api) => Promise<void>, metodo: string, quien: string | null, cuerpo?: unknown, query: Record<string, string> = {}) {
    let estado = 0;
    let respuesta: unknown;
    const res: respuesta_api = { status(c) { estado = c; return res; }, json(c) { respuesta = c; return res; }, setHeader() { return res; } };
    await handler({ method: metodo, headers: quien ? { authorization: `Bearer ${jwt(quien)}` } : {}, body: cuerpo, query }, res);
    return { estado, cuerpo: respuesta as any };
  }
  return { ...e, chat, ranking, http };
}

/** Sala con anfitrión e invitado ya unidos; devuelve el código. */
export async function sala_de(e: entorno_salas, host: string, guest: string): Promise<string> {
  const { cuerpo } = await e.llamar('create', host);
  await e.llamar('join', guest, { code: cuerpo.code });
  return cuerpo.code as string;
}

const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const codigo_azar = (): string => Array.from({ length: 6 }, () => alfabeto[Math.floor(Math.random() * alfabeto.length)]).join('');

/** Inserta una sala terminada y su resultado directamente (el servidor lo haría en rooms_save). */
export async function partida(db: PGlite, p: { ganador: string; perdedor: string; ws: number; ls: number; wh: number; lh: number; fin: number }): Promise<string> {
  const id = randomUUID();
  await db.query(
    `insert into public.rooms (id, code, host_id, guest_id, status, winner_id, end_reason, finished_at) values ($1, $2, $3, $4, 'finished', $3, 'victory', to_timestamp($5 / 1000.0))`,
    [id, codigo_azar(), p.ganador, p.perdedor, p.fin],
  );
  await db.query(
    `insert into public.match_results (room_id, winner_id, loser_id, winner_shots, loser_shots, winner_hits, loser_hits, finished_at) values ($1, $2, $3, $4, $5, $6, $7, to_timestamp($8 / 1000.0))`,
    [id, p.ganador, p.perdedor, p.ws, p.ls, p.wh, p.lh, p.fin],
  );
  return id;
}
