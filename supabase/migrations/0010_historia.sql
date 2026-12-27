-- 0010_historia: modo historia «Conquista los mares» (docs/historia/DISENO.md). Idempotente.
--
-- Seguridad:
--   * story_runs y story_progress: RLS activado. El usuario solo LEE lo suyo (auth.uid()). No hay políticas de
--     INSERT/UPDATE/DELETE para clientes y se revocan todos los privilegios salvo SELECT: solo escribe el servidor
--     (service_role, que salta RLS) tras reejecutar la simulación. Así un cliente no puede inventar resultados.
--   * anon no tiene ningún acceso. Ambas tablas se borran en cascada al borrar la cuenta (privacidad).
--   * historia_registrar_fin() es SECURITY DEFINER solo para cerrar la partida y actualizar el progreso en UNA
--     transacción (sin condiciones de carrera ni cierres dobles). search_path vacío y execute solo para service_role.

create table if not exists public.story_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  country text not null check (char_length(country) between 1 and 80),
  level smallint not null check (level between 1 and 3),
  seed bigint not null check (seed >= 0),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'en_curso' check (status in ('en_curso', 'completada', 'derrota', 'invalida')),
  score int check (score >= 0),
  hull smallint check (hull between 0 and 5),
  shots int check (shots >= 0),
  hits int check (hits >= 0),
  duration_ms int check (duration_ms >= 0),
  stars smallint check (stars between 0 and 3)
);

create index if not exists story_runs_user_idx on public.story_runs (user_id, started_at desc);
-- Una sola partida en curso por usuario (también ante peticiones concurrentes).
create unique index if not exists story_runs_en_curso_uidx on public.story_runs (user_id) where status = 'en_curso';
create index if not exists story_runs_pais_puntos_idx on public.story_runs (country, score desc) where status = 'completada';

create table if not exists public.story_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  country text not null check (char_length(country) between 1 and 80),
  conquered_at timestamptz not null default now(),
  best_score int not null check (best_score >= 0),
  best_time_ms int not null check (best_time_ms >= 0),
  stars smallint not null check (stars between 0 and 3),
  runs int not null default 1 check (runs >= 1),
  primary key (user_id, country)
);

alter table public.story_runs enable row level security;
alter table public.story_progress enable row level security;

drop policy if exists story_runs_select_propias on public.story_runs;
create policy story_runs_select_propias on public.story_runs
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists story_progress_select_propio on public.story_progress;
create policy story_progress_select_propio on public.story_progress
  for select to authenticated using ((select auth.uid()) = user_id);

revoke all on public.story_runs from public, anon, authenticated;
revoke all on public.story_progress from public, anon, authenticated;
grant select on public.story_runs to authenticated;
grant select on public.story_progress to authenticated;

/* Cierra una partida en curso y, si se completó, actualiza el progreso del país. Devuelve:
     null                      → la partida no existe, no es del usuario o ya estaba cerrada (no cambia nada);
     {"progreso": null}        → cerrada sin conquista (derrota / inválida);
     {"progreso": {...}}       → cerrada y país conquistado (mejores marcas acumuladas). */
create or replace function public.historia_registrar_fin(
  p_run uuid, p_user uuid, p_status text, p_score int, p_hull int, p_shots int, p_hits int,
  p_duration_ms int, p_stars int
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.story_runs;
  pr public.story_progress;
begin
  if p_status not in ('completada', 'derrota', 'invalida') then
    raise exception 'estado no válido' using errcode = '22023';
  end if;
  update public.story_runs
     set status = p_status, finished_at = now(), score = p_score, hull = p_hull, shots = p_shots,
         hits = p_hits, duration_ms = p_duration_ms, stars = p_stars
   where id = p_run and user_id = p_user and status = 'en_curso'
   returning * into r;
  if not found then
    return null;
  end if;
  if p_status <> 'completada' then
    return jsonb_build_object('progreso', null);
  end if;
  insert into public.story_progress as sp (user_id, country, conquered_at, best_score, best_time_ms, stars, runs)
  values (p_user, r.country, now(), p_score, p_duration_ms, p_stars, 1)
  on conflict (user_id, country) do update
    set best_score = greatest(sp.best_score, excluded.best_score),
        best_time_ms = least(sp.best_time_ms, excluded.best_time_ms),
        stars = greatest(sp.stars, excluded.stars),
        runs = sp.runs + 1
  returning * into pr;
  return jsonb_build_object('progreso', jsonb_build_object(
    'country', pr.country, 'conquered_at', pr.conquered_at, 'best_score', pr.best_score,
    'best_time_ms', pr.best_time_ms, 'stars', pr.stars));
end $$;

revoke all on function public.historia_registrar_fin(uuid, uuid, text, int, int, int, int, int, int) from public, anon, authenticated;
grant execute on function public.historia_registrar_fin(uuid, uuid, text, int, int, int, int, int, int) to service_role;
