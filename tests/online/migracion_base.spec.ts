import { expect, test } from '@playwright/test';
import { aplicar_migraciones, comprobar_rls_activo, como, crear_base, error_de } from './harness';

const ana = '11111111-1111-4111-8111-111111111111';

test.describe('migración 0001_base (PGlite)', () => {
  test('aplica en una base vacía y es idempotente al repetirse', async () => {
    const db = await crear_base();
    expect(await error_de(() => aplicar_migraciones(db))).toBeNull(); // segunda vez
    expect(await error_de(() => aplicar_migraciones(db))).toBeNull(); // tercera
    const ext = await db.query<{ extname: string }>(`select extname from pg_extension where extname = 'pgcrypto'`);
    expect(ext.rows).toHaveLength(1);
    await db.close();
  });

  test('una tabla nueva de public nace con RLS activo', async () => {
    const db = await crear_base();
    await db.exec(`create table public.prueba_a (id int primary key, dueno uuid)`);
    await db.exec(`create table public.prueba_b as select 1 as x`);
    const r = await db.query<{ relname: string; relrowsecurity: boolean }>(
      `select relname, relrowsecurity from pg_class where relname in ('prueba_a','prueba_b') order by relname`,
    );
    expect(r.rows).toEqual([
      { relname: 'prueba_a', relrowsecurity: true },
      { relname: 'prueba_b', relrowsecurity: true },
    ]);
    expect(await comprobar_rls_activo(db)).toBeNull();
    await db.close();
  });

  test('sin política, anon y authenticated no leen ni escriben; la service role sí', async () => {
    const db = await crear_base();
    await db.exec(`create table public.prueba_a (id int primary key, dueno uuid)`);
    await db.exec(`insert into public.prueba_a values (1, '${ana}')`);

    expect(await como(db, { rol: 'anon' }, 'select * from public.prueba_a')).toHaveLength(0);
    expect(await como(db, { rol: 'authenticated', user_id: ana }, 'select * from public.prueba_a')).toHaveLength(0);
    const escritura = await error_de(() => como(db, { rol: 'authenticated', user_id: ana }, `insert into public.prueba_a values (2, '${ana}')`));
    expect(escritura).toMatch(/row-level security/);
    expect(await como(db, { rol: 'service_role' }, 'select * from public.prueba_a')).toHaveLength(1);
    await db.close();
  });

  test('una política con auth.uid() deja a cada usuario ver solo lo suyo', async () => {
    const db = await crear_base();
    const beto = '22222222-2222-4222-8222-222222222222';
    await db.exec(`create table public.prueba_a (id int primary key, dueno uuid)`);
    await db.exec(`create policy propio on public.prueba_a for select to authenticated using (dueno = auth.uid())`);
    await db.exec(`insert into public.prueba_a values (1, '${ana}'), (2, '${beto}')`);

    expect(await como(db, { rol: 'authenticated', user_id: ana }, 'select id from public.prueba_a')).toEqual([{ id: 1 }]);
    expect(await como(db, { rol: 'authenticated', user_id: beto }, 'select id from public.prueba_a')).toEqual([{ id: 2 }]);
    expect(await como(db, { rol: 'anon' }, 'select id from public.prueba_a')).toHaveLength(0);
    await db.close();
  });

  test('rls_activo.sql detecta una tabla sin RLS', async () => {
    const db = await crear_base();
    await db.exec(`create table public.prueba_a (id int)`);
    await db.exec(`alter table public.prueba_a disable row level security`);
    expect(await comprobar_rls_activo(db)).toMatch(/prueba_a/);
    await db.exec(`alter table public.prueba_a enable row level security`);
    expect(await comprobar_rls_activo(db)).toBeNull();
    await db.close();
  });

  test('set_updated_at actualiza la marca de tiempo', async () => {
    const db = await crear_base();
    await db.exec(`create table public.prueba_t (id int primary key, updated_at timestamptz not null default '2000-01-01')`);
    await db.exec(`create trigger t before update on public.prueba_t for each row execute function public.set_updated_at()`);
    await db.exec(`insert into public.prueba_t values (1)`);
    await db.exec(`update public.prueba_t set id = 1`);
    const r = await db.query<{ ok: boolean }>(`select updated_at > '2020-01-01' as ok from public.prueba_t`);
    expect(r.rows[0].ok).toBe(true);
    await db.close();
  });
});
