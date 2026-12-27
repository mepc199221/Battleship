/**
 * Arnés reutilizable para probar migraciones SQL y políticas RLS sin cuentas ni Docker:
 * PGlite (Postgres real en WASM) + una pequeña simulación de Supabase (supabase_shim.sql).
 *
 * Uso típico en una prueba de otro cambio (p. ej. salas):
 *   const db = await crear_base();                       // shim + todas las migraciones
 *   await db.exec(`insert into auth.users(id) values ('${ana}')`);
 *   const filas = await como(db, { rol: 'authenticated', user_id: ana }, 'select * from public.room_boards');
 *   const error = await error_de(() => como(db, { rol: 'anon' }, 'select 1 from public.rooms'));
 *
 * `como` ejecuta en una transacción con `set local role` y `request.jwt.claims`, tal como PostgREST,
 * y siempre hace rollback: las consultas de prueba no dejan rastro. `como(..., { commit: true })` conserva.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const raiz = process.cwd();
export const dir_migraciones = join(raiz, 'supabase', 'migrations');
export const ruta_rls_activo = join(raiz, 'supabase', 'tests', 'rls_activo.sql');

export type rol_supabase = 'anon' | 'authenticated' | 'service_role';
export interface identidad {
  rol: rol_supabase;
  /** Obligatorio para `authenticated` si la política usa auth.uid(). */
  user_id?: string;
}

export function listar_migraciones(): string[] {
  return readdirSync(dir_migraciones).filter((f) => f.endsWith('.sql')).sort();
}

export function leer_migracion(nombre: string): string {
  return readFileSync(join(dir_migraciones, nombre), 'utf8');
}

/** Base vacía con la simulación de Supabase; `migrar: false` para controlar el orden a mano. */
export async function crear_base(opciones: { migrar?: boolean } = {}): Promise<PGlite> {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.waitReady;
  await db.exec(readFileSync(join(raiz, 'tests', 'online', 'supabase_shim.sql'), 'utf8'));
  if (opciones.migrar !== false) await aplicar_migraciones(db);
  return db;
}

export async function aplicar_migraciones(db: PGlite): Promise<void> {
  for (const nombre of listar_migraciones()) await db.exec(leer_migracion(nombre));
}

const regex_uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ejecuta `sql` con la identidad indicada. Lanza el error de Postgres si RLS o los permisos lo impiden. */
export async function como<T = Record<string, unknown>>(
  db: PGlite,
  quien: identidad,
  sql: string,
  params: unknown[] = [],
  opciones: { commit?: boolean } = {},
): Promise<T[]> {
  if (quien.user_id !== undefined && !regex_uuid.test(quien.user_id)) throw new Error('user_id debe ser un uuid');
  const claims = JSON.stringify({ role: quien.rol, ...(quien.user_id ? { sub: quien.user_id } : {}) });
  let filas: T[] = [];
  await db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [claims]);
    await tx.exec(`set local role ${quien.rol}`);
    const r = await tx.query<T>(sql, params);
    filas = r.rows;
    if (!opciones.commit) await tx.rollback();
  });
  return filas;
}

/** Devuelve el mensaje del error de Postgres, o `null` si la operación no falló. */
export async function error_de(accion: () => Promise<unknown>): Promise<string | null> {
  try {
    await accion();
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** Ejecuta supabase/tests/rls_activo.sql; devuelve el error (tablas sin RLS) o `null` si todo correcto. */
export async function comprobar_rls_activo(db: PGlite): Promise<string | null> {
  return error_de(() => db.exec(readFileSync(ruta_rls_activo, 'utf8')));
}
