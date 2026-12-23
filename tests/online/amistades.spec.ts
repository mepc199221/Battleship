import { expect, test } from '@playwright/test';
import type { PGlite } from '@electric-sql/pglite';
import { aplicar_migraciones, como, crear_base, comprobar_rls_activo, error_de } from './harness';

const ana = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const beto = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const caro = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const codigo_jug = (i: number) => `JUGA${'ABCDEFGHJKLMNPQRSTUVW'[i]}222`;
const sin_perfil = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const quien = (id: string) => ({ rol: 'authenticated' as const, user_id: id });

/** `profiles` y su trigger vienen de la migración 0002 real; `realtime.messages` solo existe en Supabase, se simula. */
const stub = `
create schema realtime;
create function realtime.topic() returns text language sql stable as $$ select current_setting('realtime.topic', true) $$;
create table realtime.messages (id serial primary key, extension text not null, payload text);
alter table realtime.messages enable row level security;
grant usage on schema realtime to authenticated, anon;
grant select, insert on realtime.messages to authenticated, anon;
grant usage on all sequences in schema realtime to authenticated, anon;
`;

async function crear_usuario(db: PGlite, id: string, apodo: string, codigo: string) {
  // El perfil lo crea el trigger de 0002; se fija el código para poder usarlo en las pruebas.
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)`, [id, `${apodo}@jugadores.interno`, JSON.stringify({ usuario: apodo })]);
  await db.query(`update public.profiles set friend_code = $2 where id = $1`, [id, codigo]);
}

async function crear(): Promise<PGlite> {
  const db = await crear_base({ migrar: false });
  await db.exec(stub);
  await aplicar_migraciones(db);
  for (const [id, apodo, codigo] of [[ana, 'ana', 'ANA22222'], [beto, 'beto', 'BETA2222'], [caro, 'caro', 'CARA2222']]) await crear_usuario(db, id, apodo, codigo);
  await crear_usuario(db, sin_perfil, 'sinperfil', 'SNPR2222');
  await db.exec(`delete from public.profiles where id = '${sin_perfil}'`);
  return db;
}

const rpc = (db: PGlite, id: string, sql: string, params: unknown[] = []) => como<{ r: any }>(db, quien(id), `select ${sql} as r`, params, { commit: true });
const enviar = (db: PGlite, de: string, a: string) => rpc(db, de, 'public.send_friend_request($1)', [a]);
const filas = async (db: PGlite) => (await db.query<{ n: number }>('select count(*)::int as n from public.friendships')).rows[0].n;
const estado = async (db: PGlite) => (await db.query<{ status: string }>('select status from public.friendships')).rows.map((x) => x.status);

async function ser_amigos(db: PGlite, a: string, b: string, codigo_b: string) {
  const r = await enviar(db, a, codigo_b);
  await rpc(db, b, 'public.respond_friend_request($1::uuid, true)', [r[0].r.friendship_id]);
}

test.describe('0004_amistades (PGlite)', () => {
  test('aplica en la base, es idempotente y deja RLS activo', async () => {
    const db = await crear();
    expect(await error_de(() => aplicar_migraciones(db))).toBeNull();
    expect(await comprobar_rls_activo(db)).toBeNull();
    const t = await db.query(`select 1 from pg_class where relname = 'friendships' and relrowsecurity and relforcerowsecurity`);
    expect(t.rows).toHaveLength(1);
    await db.close();
  });

  test('restricciones: sin auto-amistad ni pares duplicados en cualquier orden', async () => {
    const db = await crear();
    expect(await error_de(() => db.exec(`insert into public.friendships(requester_id, addressee_id, status) values ('${ana}','${ana}','pending')`))).toMatch(/friendships_no_auto/);
    await db.exec(`insert into public.friendships(requester_id, addressee_id, status) values ('${ana}','${beto}','pending')`);
    expect(await error_de(() => db.exec(`insert into public.friendships(requester_id, addressee_id, status) values ('${ana}','${beto}','pending')`))).toMatch(/friendships_par_unico/);
    expect(await error_de(() => db.exec(`insert into public.friendships(requester_id, addressee_id, status) values ('${beto}','${ana}','accepted')`))).toMatch(/friendships_par_unico/);
    expect(await error_de(() => db.exec(`insert into public.friendships(requester_id, addressee_id, status) values ('${beto}','${caro}','raro')`))).toMatch(/check/);
    await db.close();
  });

  test('RLS: un tercero no ve filas, el cliente no escribe directo y anon no puede nada', async () => {
    const db = await crear();
    await ser_amigos(db, ana, beto, 'BETA2222');
    expect(await como(db, quien(ana), 'select * from public.friendships')).toHaveLength(1);
    expect(await como(db, quien(beto), 'select * from public.friendships')).toHaveLength(1);
    expect(await como(db, quien(caro), 'select * from public.friendships')).toHaveLength(0);
    expect(await como(db, { rol: 'service_role' }, 'select * from public.friendships')).toHaveLength(1);
    expect(await error_de(() => como(db, { rol: 'anon' }, 'select * from public.friendships'))).toMatch(/permission denied/);

    const ins = await error_de(() => como(db, quien(caro), `insert into public.friendships(requester_id, addressee_id, status) values ('${caro}','${ana}','accepted')`));
    expect(ins).toMatch(/permission denied/);
    expect(await error_de(() => como(db, quien(ana), `update public.friendships set status = 'blocked'`))).toMatch(/permission denied/);
    expect(await error_de(() => como(db, quien(ana), `delete from public.friendships`))).toMatch(/permission denied/);
    expect(await filas(db)).toBe(1);
    await db.close();
  });

  test('RPC: anon no puede ejecutarlas', async () => {
    const db = await crear();
    expect(await error_de(() => como(db, { rol: 'anon' }, `select public.send_friend_request('BETA2222')`))).toMatch(/permission denied/);
    expect(await error_de(() => como(db, quien(ana), `select public.are_friends('${ana}','${beto}')`))).toMatch(/permission denied/);
    expect(await error_de(() => como(db, quien(ana), `select public.resolve_player('${ana}','BETA2222')`))).toMatch(/permission denied/);
    await db.close();
  });

  test('solicitud por código, por apodo (sin distinguir mayúsculas) y aceptación', async () => {
    const db = await crear();
    const r1 = await enviar(db, ana, 'beta2222');
    expect(r1[0].r.status).toBe('pending');
    const lista_beto = await como<any>(db, quien(beto), 'select * from public.list_friendships()');
    expect(lista_beto).toMatchObject([{ direction: 'incoming', nickname: 'ana', user_id: ana }]);
    await rpc(db, beto, 'public.respond_friend_request($1::uuid, true)', [r1[0].r.friendship_id]);
    expect(await estado(db)).toEqual(['accepted']);
    expect((await como<any>(db, quien(ana), 'select * from public.list_friendships()'))[0]).toMatchObject({ direction: 'friend', nickname: 'beto' });

    await db.exec(`delete from public.friendships`);
    const r2 = await enviar(db, ana, '  caro ');
    expect(r2[0].r.status).toBe('pending');
    await db.close();
  });

  test('errores: a uno mismo, inexistente, duplicada, ya amigos y sin perfil', async () => {
    const db = await crear();
    expect(await error_de(() => enviar(db, ana, 'ANA22222'))).toMatch(/self_request/);
    expect(await error_de(() => enviar(db, ana, 'NOEXISTE'))).toMatch(/not_found/);
    expect(await error_de(() => enviar(db, ana, "'; drop table x; --"))).toMatch(/not_found/);
    expect(await error_de(() => enviar(db, sin_perfil, 'BETA2222'))).toMatch(/profile_required/);
    await enviar(db, ana, 'BETA2222');
    expect(await error_de(() => enviar(db, ana, 'BETA2222'))).toMatch(/already_pending/);
    await db.exec(`update public.friendships set status = 'accepted'`);
    expect(await error_de(() => enviar(db, ana, 'BETA2222'))).toMatch(/already_friends/);
    expect(await error_de(() => enviar(db, beto, 'ANA22222'))).toMatch(/already_friends/);
    expect(await filas(db)).toBe(1);
    await db.close();
  });

  test('responder: solo el destinatario acepta o rechaza; solo el remitente cancela', async () => {
    const db = await crear();
    const id = (await enviar(db, ana, 'BETA2222'))[0].r.friendship_id;
    // Intrusa, remitente y rol equivocado: mismo error, nada cambia.
    expect(await error_de(() => rpc(db, caro, 'public.respond_friend_request($1::uuid, true)', [id]))).toMatch(/request_not_found/);
    expect(await error_de(() => rpc(db, ana, 'public.respond_friend_request($1::uuid, true)', [id]))).toMatch(/request_not_found/);
    expect(await error_de(() => rpc(db, beto, 'public.cancel_friend_request($1::uuid)', [id]))).toMatch(/request_not_found/);
    expect(await error_de(() => rpc(db, caro, 'public.cancel_friend_request($1::uuid)', [id]))).toMatch(/request_not_found/);
    expect(await estado(db)).toEqual(['pending']);
    // Rechazar borra y no deja rastro visible para el remitente.
    await rpc(db, beto, 'public.respond_friend_request($1::uuid, false)', [id]);
    expect(await filas(db)).toBe(0);
    expect(await como(db, quien(ana), 'select * from public.list_friendships()')).toHaveLength(0);
    // Cancelar.
    const id2 = (await enviar(db, ana, 'BETA2222'))[0].r.friendship_id;
    await rpc(db, ana, 'public.cancel_friend_request($1::uuid)', [id2]);
    expect(await filas(db)).toBe(0);
    // Una solicitud ya aceptada no se puede "cancelar" ni volver a responder.
    const id3 = (await enviar(db, ana, 'BETA2222'))[0].r.friendship_id;
    await rpc(db, beto, 'public.respond_friend_request($1::uuid, true)', [id3]);
    expect(await error_de(() => rpc(db, ana, 'public.cancel_friend_request($1::uuid)', [id3]))).toMatch(/request_not_found/);
    expect(await estado(db)).toEqual(['accepted']);
    await db.close();
  });

  test('límite de 20 solicitudes pendientes enviadas', async () => {
    const db = await crear();
    for (let i = 0; i < 21; i++) {
      const id = `eeeeeeee-eeee-4eee-8eee-${String(i).padStart(12, '0')}`;
      await crear_usuario(db, id, `jug${i}`, codigo_jug(i));
    }
    for (let i = 0; i < 20; i++) await enviar(db, ana, codigo_jug(i));
    expect(await error_de(() => enviar(db, ana, codigo_jug(20)))).toMatch(/too_many_pending/);
    // Las recibidas no cuentan: otra persona sí puede invitar a Ana.
    expect((await enviar(db, beto, 'ANA22222'))[0].r.status).toBe('pending');
    await db.close();
  });

  test('solicitudes cruzadas se resuelven como aceptación y nunca quedan dos filas', async () => {
    const db = await crear();
    await enviar(db, ana, 'BETA2222');
    const r = await enviar(db, beto, 'ANA22222');
    expect(r[0].r.status).toBe('accepted');
    expect(await filas(db)).toBe(1);
    expect(await estado(db)).toEqual(['accepted']);
    await db.close();
  });

  test('eliminar amigo: cualquiera de los dos; no se puede eliminar a un no amigo', async () => {
    const db = await crear();
    await ser_amigos(db, ana, beto, 'BETA2222');
    expect(await error_de(() => rpc(db, caro, `public.remove_friend('${ana}'::uuid)`))).toMatch(/friendship_not_found/);
    await rpc(db, beto, `public.remove_friend('${ana}'::uuid)`);
    expect(await filas(db)).toBe(0);
    await ser_amigos(db, ana, beto, 'BETA2222');
    await rpc(db, ana, `public.remove_friend('${beto}'::uuid)`);
    expect(await filas(db)).toBe(0);
    await db.close();
  });

  test('bloquear: elimina la amistad, el bloqueado no lo ve, no puede solicitar y obtiene el mismo error que un inexistente', async () => {
    const db = await crear();
    await ser_amigos(db, ana, beto, 'BETA2222');
    await rpc(db, ana, `public.block_user('${beto}'::uuid)`);
    expect(await estado(db)).toEqual(['blocked']);
    // Quien bloqueó lo ve; el bloqueado no.
    expect(await como(db, quien(ana), 'select status from public.friendships')).toEqual([{ status: 'blocked' }]);
    expect(await como(db, quien(beto), 'select status from public.friendships')).toHaveLength(0);
    expect(await como(db, quien(beto), 'select * from public.list_friendships()')).toHaveLength(0);
    expect(await como<any>(db, quien(ana), 'select * from public.list_friendships()')).toMatchObject([{ direction: 'blocked', nickname: 'beto' }]);
    // El bloqueado: indistinguible de un código inexistente (también en la invitación).
    const bloqueado = await error_de(() => enviar(db, beto, 'ANA22222'));
    const inexistente = await error_de(() => enviar(db, beto, 'NOEXISTE'));
    expect(bloqueado).toBe(inexistente);
    expect(bloqueado).toMatch(/not_found/);
    expect(await error_de(() => rpc(db, beto, `public.lookup_invite('ANA22222')`))).toMatch(/not_found/);
    // Quien bloqueó recibe un error propio si intenta invitar a quien bloqueó.
    expect(await error_de(() => enviar(db, ana, 'BETA2222'))).toMatch(/user_blocked/);
    // Bloquear a quien me invitó borra su solicitud.
    await enviar(db, caro, 'ANA22222');
    await rpc(db, ana, `public.block_user('${caro}'::uuid)`);
    expect((await estado(db)).sort()).toEqual(['blocked', 'blocked']);
    // Desbloquear permite volver a solicitar; el bloqueado no puede desbloquear a quien lo bloqueó.
    await rpc(db, beto, `public.unblock_user('${ana}'::uuid)`);
    expect(await filas(db)).toBe(2);
    await rpc(db, ana, `public.unblock_user('${beto}'::uuid)`);
    expect(await filas(db)).toBe(1);
    expect((await enviar(db, beto, 'ANA22222'))[0].r.status).toBe('pending');
    await db.close();
  });

  test('si ya me bloquearon, bloquear de vuelta no pisa su bloqueo', async () => {
    const db = await crear();
    await rpc(db, ana, `public.block_user('${beto}'::uuid)`);
    await rpc(db, beto, `public.block_user('${ana}'::uuid)`);
    expect(await db.query(`select 1 from public.friendships where requester_id = '${ana}' and status = 'blocked'`)).toMatchObject({ rows: [expect.anything()] });
    expect(await filas(db)).toBe(1);
    await db.close();
  });

  test('búsqueda: lookup_invite solo da apodo/código/semilla y no filtra más datos', async () => {
    const db = await crear();
    const r = await rpc(db, ana, `public.lookup_invite('beta2222')`);
    expect(Object.keys(r[0].r).sort()).toEqual(['friend_code', 'general_seed', 'is_self', 'nickname']);
    expect(r[0].r).toMatchObject({ nickname: 'beto', is_self: false });
    expect((await rpc(db, ana, `public.lookup_invite('ANA22222')`))[0].r.is_self).toBe(true);
    // Sin sesión: nada.
    expect(await error_de(() => como(db, { rol: 'anon' }, `select public.lookup_invite('BETA2222')`))).toMatch(/permission denied/);
    await db.close();
  });

  test('el apodo se resuelve sin distinguir mayúsculas y un apodo con comodines no coincide con nadie', async () => {
    const db = await crear();
    expect((await enviar(db, beto, 'ANA'))[0].r.status).toBe('pending');
    expect(await error_de(() => enviar(db, caro, 'an%'))).toMatch(/not_found/);
    expect(await error_de(() => enviar(db, caro, '%'))).toMatch(/not_found/);
    await db.close();
  });
});

test.describe('presencia: canal privado por persona (RLS de realtime.messages)', () => {
  const topic = (id: string) => `presence:user:${id}`;
  async function fijar_topic(db: PGlite, t: string) {
    await db.query(`select set_config('realtime.topic', $1, false)`, [t]);
  }
  const lee = (db: PGlite, id: string) =>
    como<{ n: number }>(db, quien(id), `select count(*)::int as n from realtime.messages where extension = 'presence'`).then((r) => r[0].n);

  test('el dueño y sus amigos reciben; un no-amigo, un anónimo y un bloqueado no', async () => {
    const db = await crear();
    await db.exec(`insert into realtime.messages(extension, payload) values ('presence', '{}'), ('broadcast', '{}')`);
    await ser_amigos(db, ana, beto, 'BETA2222'); // Caro no es amiga de nadie
    await fijar_topic(db, topic(ana));
    expect(await lee(db, ana)).toBe(1);
    expect(await lee(db, beto)).toBe(1);
    expect(await lee(db, caro)).toBe(0); // no amiga
    expect(await como(db, { rol: 'anon' }, `select * from realtime.messages`)).toHaveLength(0);
    // Solo presencia: una difusión normal no se concede con esta política.
    expect((await como<any>(db, quien(beto), `select count(*)::int as n from realtime.messages where extension = 'broadcast'`))[0].n).toBe(0);
    // Bloqueo: Beto deja de recibir la presencia de Ana (y Ana la de Beto).
    await rpc(db, ana, `public.block_user('${beto}'::uuid)`);
    expect(await lee(db, beto)).toBe(0);
    await fijar_topic(db, topic(beto));
    expect(await lee(db, ana)).toBe(0);
    expect(await lee(db, beto)).toBe(1); // el dueño siempre ve la suya
    await db.close();
  });

  test('eliminar al amigo corta la presencia; solicitudes pendientes no la dan', async () => {
    const db = await crear();
    await db.exec(`insert into realtime.messages(extension) values ('presence')`);
    await fijar_topic(db, topic(ana));
    await enviar(db, beto, 'ANA22222'); // pendiente
    expect(await lee(db, beto)).toBe(0);
    const id = (await como<any>(db, quien(ana), `select id from public.friendships`))[0].id;
    await rpc(db, ana, 'public.respond_friend_request($1::uuid, true)', [id]);
    expect(await lee(db, beto)).toBe(1);
    await rpc(db, beto, `public.remove_friend('${ana}'::uuid)`);
    expect(await lee(db, beto)).toBe(0);
    await db.close();
  });

  test('topics ajenos o mal formados no se autorizan; publicar solo en el canal propio', async () => {
    const db = await crear();
    await ser_amigos(db, ana, beto, 'BETA2222');
    const puede = async (id: string, t: string | null) => (await como<any>(db, quien(id), 'select public.can_read_presence($1) as ok', [t]))[0].ok;
    expect(await puede(beto, topic(ana))).toBe(true);
    expect(await puede(caro, topic(ana))).toBe(false);
    expect(await puede(beto, 'presence:global')).toBe(false);
    expect(await puede(beto, `presence:user:${ana}' or true`)).toBe(false);
    expect(await puede(beto, null)).toBe(false);
    const publica = async (id: string, t: string) => (await como<any>(db, quien(id), 'select public.can_publish_presence($1) as ok', [t]))[0].ok;
    expect(await publica(ana, topic(ana))).toBe(true);
    expect(await publica(beto, topic(ana))).toBe(false); // ni un amigo puede suplantar el estado
    // Inserción real en realtime.messages con la política de publicación.
    await fijar_topic(db, topic(ana));
    expect(await error_de(() => como(db, quien(ana), `insert into realtime.messages(extension) values ('presence')`))).toBeNull();
    expect(await error_de(() => como(db, quien(beto), `insert into realtime.messages(extension) values ('presence')`))).toMatch(/row-level security/);
    expect(await error_de(() => como(db, quien(ana), `insert into realtime.messages(extension) values ('broadcast')`))).toMatch(/row-level security/);
    await db.close();
  });
});
