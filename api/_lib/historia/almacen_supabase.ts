import type { SupabaseClient } from '@supabase/supabase-js';
import type { almacen_historia, fila_progreso, ranking_crudo } from './servicio.js';
import { ConflictoRunEnCurso, EquipoNoPoseido, UsuarioInexistente } from './tipos.js';

/** Almacén real: Supabase con la service role (única que puede escribir; las tablas tienen RLS de solo lectura). */
/** El código SQLSTATE puede venir en `code` o, según la versión/ruta de PostgREST, solo en `message`/`details`. */
export function es_error_pg(error: { code?: string; message?: string; details?: string } | null | undefined, codigo: string, patron: RegExp): boolean {
  if (!error) return false;
  if (error.code === codigo) return true;
  return patron.test(`${error.message ?? ''} ${error.details ?? ''}`) || (error.message ?? '').includes(codigo) || (error.details ?? '').includes(codigo);
}

export function crear_almacen_historia(admin: () => SupabaseClient): almacen_historia {
  const fallo = (op: string): never => {
    throw new Error(`historia ${op} falló`);
  };
  return {
    async invalidar_en_curso(user_id) {
      // Pasa a `invalida` la partida abierta y devuelve el equipo declarado (una sola vez; sin usos verificados se devuelve todo).
      const { error } = await admin().rpc('historia_invalidar_devolviendo', { p_user: user_id });
      if (error) fallo('invalidar');
    },
    async inicios_desde(user_id, desde_ms) {
      const { data, error } = await admin()
        .from('story_runs')
        .select('started_at')
        .eq('user_id', user_id)
        .gte('started_at', new Date(desde_ms).toISOString())
        .order('started_at', { ascending: true })
        .limit(100);
      if (error) fallo('contar');
      const filas = (data ?? []) as { started_at: string }[];
      return { total: filas.length, mas_antiguo: filas.length ? Date.parse(filas[0].started_at) : null };
    },
    async crear_run(r) {
      if (r.equipo && r.equipo.length > 0 && r.run_id) {
        // Con equipo: partida y descuento del inventario en una sola transacción.
        const { data: d, error: e } = await admin().rpc('historia_iniciar', {
          p_run: r.run_id, p_user: r.user_id, p_country: r.country, p_level: r.level, p_seed: r.seed,
          p_started: new Date(r.started_at).toISOString(), p_equipo: r.equipo, p_ref_idx: r.ref_idx ?? null,
        });
        if (es_error_pg(e, '23505', /duplicate key|story_runs_en_curso_uidx/i)) throw new ConflictoRunEnCurso();
        if (es_error_pg(e, '23503', /foreign key|story_runs_user_id_fkey/i)) throw new UsuarioInexistente();
        if (e) fallo('crear');
        const res = d as { ok?: boolean; error?: string } | null;
        if (res?.error === 'not_owned') throw new EquipoNoPoseido();
        if (!res?.ok) fallo('crear');
        return r.run_id;
      }
      const { data, error } = await admin()
        .from('story_runs')
        .insert({ user_id: r.user_id, country: r.country, level: r.level, seed: r.seed, started_at: new Date(r.started_at).toISOString() })
        .select('id')
        .single();
      // 23505: índice único `story_runs_en_curso_uidx` (peticiones concurrentes del mismo usuario).
      if (es_error_pg(error, '23505', /duplicate key|story_runs_en_curso_uidx/i)) throw new ConflictoRunEnCurso();
      // 23503: clave foránea a auth.users (token válido de un usuario ya borrado).
      if (es_error_pg(error, '23503', /foreign key|story_runs_user_id_fkey/i)) throw new UsuarioInexistente();
      if (error || !data) fallo('crear');
      return (data as { id: string }).id;
    },
    async obtener_run(id) {
      const { data, error } = await admin().from('story_runs').select('id, user_id, country, level, seed, started_at, status').eq('id', id).maybeSingle();
      if (error) fallo('leer');
      if (!data) return null;
      const f = data as { id: string; user_id: string; country: string; level: 1 | 2 | 3; seed: number; started_at: string; status: 'en_curso' };
      const { data: eq, error: e2 } = await admin().rpc('historia_equipo_run', { p_run: id });
      if (e2) fallo('leer');
      return { ...f, started_at: Date.parse(f.started_at), equipo: (eq ?? []) as { item_id: string; qty: number }[] };
    },
    async registrar_fin(c) {
      const { data, error } = await admin().rpc('historia_registrar_fin_v2', {
        p_run: c.run_id, p_user: c.user_id, p_status: c.status, p_score: c.score, p_hull: c.hull, p_shots: c.shots,
        p_hits: c.hits, p_duration_ms: c.duration_ms, p_stars: c.stars, p_usados: c.usados ?? {}, p_devolver: c.devolver !== false,
        p_version: c.pago?.version ?? 0, p_saldo_cif: c.pago?.saldo_cifrado ?? null, p_asientos: c.pago?.asientos ?? [],
      });
      // 40001: el monedero cambió entre medias (control optimista): el servicio recalcula el premio y reintenta.
      if (es_error_pg(error, '40001', /conflicto de versi/i)) return { progreso: null, conflicto: true };
      if (error) fallo('cerrar');
      if (!data) return null;
      const d = data as { progreso?: fila_progreso | null; devueltos?: Record<string, number>; conflicto?: boolean };
      return d.conflicto ? { progreso: null, conflicto: true } : { progreso: d.progreso ?? null, devueltos: d.devueltos ?? {} };
    },
    async progreso(user_id) {
      const { data, error } = await admin()
        .from('story_progress')
        .select('country, conquered_at, best_score, best_time_ms, stars')
        .eq('user_id', user_id)
        .order('country', { ascending: true });
      if (error) fallo('progreso');
      return (data ?? []) as fila_progreso[];
    },
    async ranking(user_id, limite) {
      const { data, error } = await admin().rpc('historia_ranking', { p_user: user_id, p_limit: limite });
      if (error || !data) fallo('ranking');
      return data as ranking_crudo;
    },
  };
}
