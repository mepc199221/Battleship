import type { SupabaseClient } from '@supabase/supabase-js';
import type { almacen_historia, fila_progreso } from './servicio.js';
import { ConflictoRunEnCurso } from './tipos.js';

/** Almacén real: Supabase con la service role (única que puede escribir; las tablas tienen RLS de solo lectura). */
export function crear_almacen_historia(admin: () => SupabaseClient): almacen_historia {
  const fallo = (op: string): never => {
    throw new Error(`historia ${op} falló`);
  };
  return {
    async invalidar_en_curso(user_id) {
      const { error } = await admin()
        .from('story_runs')
        .update({ status: 'invalida', finished_at: new Date().toISOString() })
        .eq('user_id', user_id)
        .eq('status', 'en_curso');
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
      const { data, error } = await admin()
        .from('story_runs')
        .insert({ user_id: r.user_id, country: r.country, level: r.level, seed: r.seed, started_at: new Date(r.started_at).toISOString() })
        .select('id')
        .single();
      // 23505: índice único `story_runs_en_curso_uidx` (peticiones concurrentes del mismo usuario).
      if (error?.code === '23505') throw new ConflictoRunEnCurso();
      if (error || !data) fallo('crear');
      return (data as { id: string }).id;
    },
    async obtener_run(id) {
      const { data, error } = await admin().from('story_runs').select('id, user_id, country, level, seed, started_at, status').eq('id', id).maybeSingle();
      if (error) fallo('leer');
      if (!data) return null;
      const f = data as { id: string; user_id: string; country: string; level: 1 | 2 | 3; seed: number; started_at: string; status: 'en_curso' };
      return { ...f, started_at: Date.parse(f.started_at) };
    },
    async registrar_fin(c) {
      const { data, error } = await admin().rpc('historia_registrar_fin', {
        p_run: c.run_id, p_user: c.user_id, p_status: c.status, p_score: c.score, p_hull: c.hull, p_shots: c.shots,
        p_hits: c.hits, p_duration_ms: c.duration_ms, p_stars: c.stars,
      });
      if (error) fallo('cerrar');
      return data ? { progreso: (data as { progreso: fila_progreso | null }).progreso } : null;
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
  };
}
