-- 0007_ranking: ranking entre amigos, historial paginado y exportación (online-ranking-simple). Idempotente.
-- Depende de 0004 (friendships), 0002 (profiles) y 0005 (match_results con winner_hits/loser_hits).
--
-- Seguridad:
--   * match_results: el cliente solo puede LEER sus propias partidas (RLS por participante). INSERT,
--     UPDATE y DELETE no existen para clientes (sin política y con privilegios revocados): solo
--     escribe el servidor dentro de rooms_save()/expire_rooms() al cerrar la partida.
--   * friends_ranking: vista que devuelve únicamente al jugador autenticado y a sus amigos
--     ACEPTADOS (en ambos sentidos; bloqueados y pendientes quedan fuera), con agregados. Se ejecuta
--     con los permisos del dueño (no es security_invoker): un security_invoker necesitaría una
--     política que dejara leer a un cliente las partidas de sus amigos contra terceros, y eso filtra
--     identificadores ajenos. Aquí el cliente solo ve agregados y la vista filtra por auth.uid().
--     Sin sesión (auth.uid() nulo) no devuelve filas; anon no tiene acceso.
--   * Regla anti-amaño: no cuentan las partidas con menos de ranking_min_disparos() disparos totales
--     (5, igual que `default_min_total_shots` de api/_lib/ranking).

alter table public.match_results add column if not exists winner_hits int not null default 0;
alter table public.match_results add column if not exists loser_hits int not null default 0;

create index if not exists match_results_ganador_idx on public.match_results (winner_id, finished_at desc);
create index if not exists match_results_perdedor_idx on public.match_results (loser_id, finished_at desc);

drop policy if exists match_results_select_participantes on public.match_results;
create policy match_results_select_participantes on public.match_results
  for select to authenticated
  using ((select auth.uid()) in (winner_id, loser_id));

revoke all on public.match_results from anon, authenticated;
grant select on public.match_results to authenticated;

create or replace function public.ranking_min_disparos()
returns int language sql immutable set search_path = '' as $$ select 5 $$;

create or replace view public.friends_ranking with (security_barrier = true) as
  with incluidos as (
    select auth.uid() as id where auth.uid() is not null
    union
    select case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end
    from public.friendships f
    where f.status = 'accepted' and auth.uid() in (f.requester_id, f.addressee_id)
  ),
  validas as (
    select * from public.match_results m
    where m.winner_shots + m.loser_shots >= public.ranking_min_disparos()
  ),
  agregado as (
    select p.id as user_id, p.nickname, p.general_seed,
           (select count(*) from validas v where v.winner_id = p.id)::int as wins,
           (select count(*) from validas v where v.loser_id = p.id)::int as losses,
           (select coalesce(sum(case when v.winner_id = p.id then v.winner_shots else v.loser_shots end), 0)
              from validas v where p.id in (v.winner_id, v.loser_id))::int as shots,
           (select coalesce(sum(case when v.winner_id = p.id then v.winner_hits else v.loser_hits end), 0)
              from validas v where p.id in (v.winner_id, v.loser_id))::int as hits
    from public.profiles p join incluidos i on i.id = p.id
  )
  select a.user_id, a.nickname, a.general_seed, a.wins, a.losses, a.shots, a.hits,
         case when a.shots > 0 then round(a.hits * 100.0 / a.shots, 1) else 0 end::float8 as accuracy,
         (a.user_id = auth.uid()) as is_self
  from agregado a
  order by a.wins desc, accuracy desc, lower(a.nickname);

revoke all on table public.friends_ranking from public, anon, authenticated;
grant select on table public.friends_ranking to authenticated;

/* ───────────────────── Funciones del servidor (solo service_role) ─────────────────────
   Los endpoints llaman a estas funciones con el id sacado del JWT; los módulos puros de
   api/_lib/ranking calculan el resultado. Los tiempos viajan como milisegundos epoch. */

create or replace function public.match_to_json(m public.match_results)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('room_id', m.room_id, 'winner_id', m.winner_id, 'loser_id', m.loser_id,
    'winner_shots', m.winner_shots, 'loser_shots', m.loser_shots, 'winner_hits', m.winner_hits,
    'loser_hits', m.loser_hits, 'finished_at', public.rooms_ms(m.finished_at))
$$;

-- Datos crudos del ranking de un jugador: perfiles propios y de amigos aceptados, sus amistades
-- aceptadas y los resultados de esos jugadores. Sin correos ni identificadores de proveedores.
create or replace function public.ranking_datos(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with amistades as (
    select f.requester_id, f.addressee_id, f.status from public.friendships f
    where f.status = 'accepted' and p_user in (f.requester_id, f.addressee_id)
  ),
  incluidos as (
    select p_user as id
    union select requester_id from amistades union select addressee_id from amistades
  )
  select jsonb_build_object(
    'profiles', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname, 'general_seed', p.general_seed))
                          from public.profiles p where p.id in (select id from incluidos)), '[]'::jsonb),
    'friendships', coalesce((select jsonb_agg(to_jsonb(a)) from amistades a), '[]'::jsonb),
    'records', coalesce((select jsonb_agg(public.match_to_json(m)) from public.match_results m
                         where m.winner_id in (select id from incluidos) or m.loser_id in (select id from incluidos)), '[]'::jsonb)
  )
$$;

-- Una página del historial propio (más reciente primero): p_limit filas posteriores al cursor
-- (finished_at ms, room_id). Devuelve { records, nicknames } con los apodos de los rivales.
create or replace function public.matches_page(p_user uuid, p_before_ms bigint, p_before_room uuid, p_limit int)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with pagina as (
    select m.*
    from public.match_results m
    where p_user in (m.winner_id, m.loser_id)
      and (p_before_ms is null
           or public.rooms_ms(m.finished_at) < p_before_ms
           or (public.rooms_ms(m.finished_at) = p_before_ms and m.room_id < p_before_room))
    order by public.rooms_ms(m.finished_at) desc, m.room_id desc
    limit p_limit
  )
  select jsonb_build_object(
    'records', coalesce((select jsonb_agg(public.match_to_json(m) order by public.rooms_ms(m.finished_at) desc, m.room_id desc) from pagina m), '[]'::jsonb),
    'nicknames', coalesce((select jsonb_object_agg(p.id, p.nickname) from public.profiles p
                           where p.id in (select case when m.winner_id = p_user then m.loser_id else m.winner_id end from pagina m)), '{}'::jsonb)
  )
$$;

-- Datos para exportar una partida terminada: { state (como rooms_load), record, nicknames }.
-- Null si la sala no tiene resultado (no terminó) o el usuario no participó: indistinguible.
create or replace function public.match_export_data(p_room uuid, p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  m public.match_results;
  codigo text;
begin
  select * into m from public.match_results where room_id = p_room and p_user in (winner_id, loser_id);
  if not found then
    return null;
  end if;
  select code into codigo from public.rooms where id = p_room;
  return jsonb_build_object(
    'state', public.rooms_load(codigo),
    'record', public.match_to_json(m),
    'nicknames', coalesce((select jsonb_object_agg(p.id, p.nickname) from public.profiles p where p.id in (m.winner_id, m.loser_id)), '{}'::jsonb)
  );
end;
$$;

revoke all on function public.match_to_json(public.match_results), public.ranking_datos(uuid),
  public.matches_page(uuid, bigint, uuid, int), public.match_export_data(uuid, uuid) from public, anon, authenticated;
grant execute on function public.match_to_json(public.match_results), public.ranking_datos(uuid),
  public.matches_page(uuid, bigint, uuid, int), public.match_export_data(uuid, uuid) to service_role;
grant execute on function public.ranking_min_disparos() to authenticated, service_role;
