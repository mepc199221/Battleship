import { expect, test } from '@playwright/test';
import type { PGlite } from '@electric-sql/pglite';
import { aplicar_migraciones, comprobar_rls_activo, como, crear_base, error_de } from './harness';

const ana = '11111111-1111-4111-8111-111111111111';
const beto = '22222222-2222-4222-8222-222222222222';

async function crear_usuario(db: PGlite, id: string, usuario?: string, correo?: string) {
  const meta = usuario ? JSON.stringify({ usuario }) : '{}';
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)`, [id, correo ?? `${usuario}@jugadores.interno`, meta]);
}

async function base_con_dos(): Promise<PGlite> {
  const db = await crear_base();
  await crear_usuario(db, ana, 'ana_1');
  await crear_usuario(db, beto, 'beto_2');
  return db;
}

test.describe('profiles: tabla, alta automática y restricciones', () => {
  test('las migraciones 0002 y 0003 aplican en limpio y son idempotentes; todas las tablas tienen RLS', async () => {
    const db = await crear_base();
    expect(await error_de(() => aplicar_migraciones(db))).toBeNull();
    expect(await error_de(() => aplicar_migraciones(db))).toBeNull();
    expect(await comprobar_rls_activo(db)).toBeNull();
    await db.close();
  });

  test('crear un usuario crea su perfil con apodo = usuario, código de amigo y semilla', async () => {
    const db = await base_con_dos();
    const r = await db.query<{ nickname: string; friend_code: string; general_seed: string }>(
      `select nickname, friend_code, general_seed from public.profiles where id = '${ana}'`,
    );
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].nickname).toBe('ana_1');
    expect(r.rows[0].friend_code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(r.rows[0].general_seed.length).toBeGreaterThan(0);
    await db.close();
  });

  test('el apodo se normaliza a minúsculas y, sin metadata, sale de la parte local del correo técnico', async () => {
    const db = await crear_base();
    await crear_usuario(db, ana, 'Capitan_7');
    await crear_usuario(db, beto, undefined, 'prueba_dia1@jugadores.interno');
    const r = await db.query<{ nickname: string }>(`select nickname from public.profiles order by nickname`);
    expect(r.rows.map((f) => f.nickname)).toEqual(['capitan_7', 'prueba_dia1']);
    await db.close();
  });

  test('rechaza apodos inválidos: se impide crear el usuario entero', async () => {
    const db = await crear_base();
    for (const malo of ['ab', 'a'.repeat(15), 'con espacio', 'ñandú_1', 'a-b-c']) {
      const e = await error_de(() => crear_usuario(db, ana, malo, `x${Math.random().toString(36).slice(2, 8)}@jugadores.interno`));
      expect(e, malo).toMatch(/profiles_nickname_formato/);
    }
    expect((await db.query(`select 1 from auth.users`)).rows).toHaveLength(0);
    await db.close();
  });

  test('rechaza apodos duplicados sin distinguir mayúsculas', async () => {
    const db = await crear_base();
    await crear_usuario(db, ana, 'Capitan_7');
    const e = await error_de(() => crear_usuario(db, beto, 'CAPITAN_7', 'otro@jugadores.interno'));
    expect(e).toMatch(/profiles_nickname_lower_key|duplicate/);
    await db.close();
  });

  test('200 usuarios nuevos tienen 200 códigos de amigo distintos', async () => {
    const db = await crear_base();
    await db.exec(`
      insert into auth.users (id, email, raw_user_meta_data)
      select gen_random_uuid(), 'jug' || n || '@jugadores.interno', jsonb_build_object('usuario', 'jug' || n)
      from generate_series(1, 200) n`);
    const r = await db.query<{ total: number; distintos: number }>(
      `select count(*)::int as total, count(distinct friend_code)::int as distintos from public.profiles`,
    );
    expect(r.rows[0]).toEqual({ total: 200, distintos: 200 });
    await db.close();
  });

  test('borrar el usuario borra su perfil en cascada y libera el usuario para un registro nuevo', async () => {
    const db = await base_con_dos();
    await db.exec(`delete from auth.users where id = '${ana}'`);
    expect((await db.query(`select 1 from public.profiles where id = '${ana}'`)).rows).toHaveLength(0);
    const huerfanos = await db.query(`select 1 from public.profiles p where not exists (select 1 from auth.users u where u.id = p.id)`);
    expect(huerfanos.rows).toHaveLength(0);
    expect((await db.query(`select 1 from public.profiles`)).rows).toHaveLength(1); // beto sigue
    // el usuario queda libre
    expect(await error_de(() => crear_usuario(db, '33333333-3333-4333-8333-333333333333', 'ana_1'))).toBeNull();
    await db.close();
  });
});

test.describe('profiles: RLS con tres identidades (anónimo, propietario, otro)', () => {
  test('anónimo no obtiene datos ni de la tabla ni de la vista', async () => {
    const db = await base_con_dos();
    expect(await error_de(() => como(db, { rol: 'anon' }, 'select id from public.profiles'))).toMatch(/permission denied/);
    expect(await error_de(() => como(db, { rol: 'anon' }, 'select id from public.public_profiles'))).toMatch(/permission denied/);
    await db.close();
  });

  test('un autenticado lee apodo, código y semilla de otros por la vista, sin datos de contacto', async () => {
    const db = await base_con_dos();
    const filas = await como<Record<string, unknown>>(db, { rol: 'authenticated', user_id: ana }, `select * from public.public_profiles where id = '${beto}'`);
    expect(filas).toHaveLength(1);
    expect(Object.keys(filas[0]).sort()).toEqual(['friend_code', 'general_seed', 'id', 'nickname']);
    expect(filas[0].nickname).toBe('beto_2');
    expect(JSON.stringify(filas)).not.toContain('jugadores.interno');
    // la tabla no expone columnas fuera de las públicas ni correo alguno
    for (const col of ['email', 'last_seen_at', 'created_at']) {
      expect(await error_de(() => como(db, { rol: 'authenticated', user_id: ana }, `select ${col} from public.profiles`)), col).not.toBeNull();
    }
    expect(await como(db, { rol: 'authenticated', user_id: ana }, 'select nickname from public.profiles')).toHaveLength(2);
    await db.close();
  });

  test('un autenticado no lee auth.users (donde está el correo técnico)', async () => {
    const db = await base_con_dos();
    expect(await error_de(() => como(db, { rol: 'authenticated', user_id: ana }, 'select email from auth.users'))).toMatch(/permission denied/);
    expect(await error_de(() => como(db, { rol: 'anon' }, 'select email from auth.users'))).toMatch(/permission denied/);
    await db.close();
  });

  test('el propietario puede cambiar la semilla de su general', async () => {
    const db = await base_con_dos();
    const r = await como<{ general_seed: string }>(
      db,
      { rol: 'authenticated', user_id: ana },
      `update public.profiles set general_seed = 'nueva-semilla' where id = '${ana}' returning general_seed`,
      [],
      { commit: true },
    );
    expect(r).toEqual([{ general_seed: 'nueva-semilla' }]);
    const vista = await como<{ general_seed: string }>(db, { rol: 'authenticated', user_id: beto }, `select general_seed from public.public_profiles where id = '${ana}'`);
    expect(vista[0].general_seed).toBe('nueva-semilla');
    await db.close();
  });

  test('un usuario no modifica el perfil de otro: 0 filas afectadas y nada cambia', async () => {
    const db = await base_con_dos();
    const antes = (await db.query<{ general_seed: string }>(`select general_seed from public.profiles where id = '${beto}'`)).rows[0].general_seed;
    const r = await como(db, { rol: 'authenticated', user_id: ana }, `update public.profiles set general_seed = 'robada' where id = '${beto}' returning id`, [], { commit: true });
    expect(r).toHaveLength(0);
    const despues = (await db.query<{ general_seed: string }>(`select general_seed from public.profiles where id = '${beto}'`)).rows[0].general_seed;
    expect(despues).toBe(antes);
    await db.close();
  });

  test('nadie cambia el apodo, el código de amigo ni el id; ni siquiera el propietario', async () => {
    const db = await base_con_dos();
    for (const col of ["nickname = 'otro_nombre'", "friend_code = 'AAAAAAAA'", `id = '${beto}'`, 'last_seen_at = now()']) {
      const e = await error_de(() => como(db, { rol: 'authenticated', user_id: ana }, `update public.profiles set ${col} where id = '${ana}'`));
      expect(e, col).toMatch(/permission denied/);
    }
    const e = await error_de(() => como(db, { rol: 'anon' }, `update public.profiles set general_seed = 'x'`));
    expect(e).toMatch(/permission denied/);
    await db.close();
  });

  test('el cliente no inserta ni borra perfiles', async () => {
    const db = await base_con_dos();
    const nuevo = '44444444-4444-4444-8444-444444444444';
    const e1 = await error_de(() => como(db, { rol: 'authenticated', user_id: nuevo }, `insert into public.profiles (id, nickname, friend_code, general_seed) values ('${nuevo}', 'intruso', 'ABCDEFGH', 's')`));
    expect(e1).toMatch(/permission denied|row-level security/);
    const e2 = await error_de(() => como(db, { rol: 'authenticated', user_id: ana }, `delete from public.profiles where id = '${ana}'`));
    expect(e2).toMatch(/permission denied/);
    const e3 = await error_de(() => como(db, { rol: 'anon' }, `insert into public.profiles (id, nickname, friend_code, general_seed) values ('${nuevo}', 'intruso', 'ABCDEFGH', 's')`));
    expect(e3).toMatch(/permission denied|row-level security/);
    expect((await db.query(`select 1 from public.profiles`)).rows).toHaveLength(2);
    await db.close();
  });

  test('el cliente no puede ejecutar la función del trigger de alta', async () => {
    const db = await base_con_dos();
    const e = await error_de(() => como(db, { rol: 'authenticated', user_id: ana }, `select public.crear_perfil_de_usuario()`));
    expect(e).toMatch(/permission denied/);
    await db.close();
  });

  test('la service role sí gestiona los perfiles', async () => {
    const db = await base_con_dos();
    expect(await como(db, { rol: 'service_role' }, 'select id from public.profiles')).toHaveLength(2);
    await db.close();
  });
});

test.describe('auth_attempts: solo la clave de servicio', () => {
  test('anónimo y autenticado no leen ni escriben; la service role sí', async () => {
    const db = await base_con_dos();
    await db.exec(`insert into public.auth_attempts (key, kind, failed) values ('u:ana_1', 'user', 2)`);
    for (const identidad of [{ rol: 'anon' as const }, { rol: 'authenticated' as const, user_id: ana }]) {
      const etiqueta = identidad.rol;
      expect(await error_de(() => como(db, identidad, 'select * from public.auth_attempts')), `${etiqueta} select`).toMatch(/permission denied/);
      expect(await error_de(() => como(db, identidad, `insert into public.auth_attempts (key, kind) values ('u:x', 'user')`)), `${etiqueta} insert`).toMatch(/permission denied/);
      expect(await error_de(() => como(db, identidad, `update public.auth_attempts set failed = 0`)), `${etiqueta} update`).toMatch(/permission denied/);
      expect(await error_de(() => como(db, identidad, 'delete from public.auth_attempts')), `${etiqueta} delete`).toMatch(/permission denied/);
    }
    expect(await como(db, { rol: 'service_role' }, 'select * from public.auth_attempts')).toHaveLength(1);
    await como(db, { rol: 'service_role' }, `update public.auth_attempts set failed = 3, locked_until = now() where key = 'u:ana_1'`, [], { commit: true });
    expect(await error_de(() => como(db, { rol: 'service_role' }, `insert into public.auth_attempts (key, kind) values ('x', 'invalido')`))).toMatch(/auth_attempts_kind/);
    await db.close();
  });

  test('aunque se concediera el privilegio por error, RLS sin políticas sigue bloqueando', async () => {
    const db = await base_con_dos();
    await db.exec(`insert into public.auth_attempts (key, kind) values ('u:ana_1', 'user')`);
    await db.exec(`grant all on public.auth_attempts to anon, authenticated`);
    expect(await como(db, { rol: 'anon' }, 'select * from public.auth_attempts')).toHaveLength(0);
    expect(await como(db, { rol: 'authenticated', user_id: ana }, 'select * from public.auth_attempts')).toHaveLength(0);
    expect(await error_de(() => como(db, { rol: 'authenticated', user_id: ana }, `insert into public.auth_attempts (key, kind) values ('u:x', 'user')`))).toMatch(/row-level security/);
    await db.close();
  });
});
