-- 0005_salas: salas, tableros, disparos y resultados de partida (online-salas-partida). Idempotente.
--
-- Seguridad (docs/online/CONTRATOS.md, match-security):
--   * rooms: lectura solo para anfitrión, invitado e invitado por reto.
--   * room_boards: lectura SOLO del propio jugador (el tablero del rival jamás es legible).
--   * room_shots: lectura solo de los dos participantes; solo contiene resultados.
--   * match_results: sin acceso de cliente (el ranking lo leerá a través de una vista/servidor).
--   * Ningún cliente escribe estas tablas: no hay políticas de escritura Y además se revocan los
--     privilegios de escritura. Solo el servidor (service_role, que salta RLS) escribe, siempre
--     mediante rooms_save() para que cada transición sea atómica.
-- Realtime: estas tablas NO se añaden a la publicación `supabase_realtime`; el tiempo real sale
-- solo de eventos Broadcast públicos que emite el servidor en `room:<code>`.

/* ───────────────────────── Tablas ───────────────────────── */

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  host_id uuid not null references auth.users (id) on delete cascade,
  guest_id uuid references auth.users (id) on delete cascade,
  invited_id uuid references auth.users (id) on delete cascade,
  status text not null default 'waiting',
  turn_player_id uuid references auth.users (id) on delete set null,
  turn_deadline timestamptz,
  winner_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  shot_count int not null default 0,
  host_seen_at timestamptz,
  guest_seen_at timestamptz,
  last_activity_at timestamptz not null default now(),
  host_rematch boolean not null default false,
  guest_rematch boolean not null default false,
  rematch_code text,
  end_reason text,
  -- Versión para concurrencia optimista: cada escritura del servidor la incrementa.
  rev int not null default 0,
  constraint rooms_code_key unique (code),
  constraint rooms_code_formato check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  constraint rooms_status_valido check (status in ('waiting', 'placing', 'battle', 'finished', 'abandoned')),
  constraint rooms_end_reason_valido check (end_reason is null or end_reason in ('victory', 'abandon', 'timeout_abandon', 'inactive')),
  constraint rooms_guest_distinto check (guest_id is null or guest_id <> host_id)
);

create index if not exists rooms_host_idx on public.rooms (host_id);
create index if not exists rooms_guest_idx on public.rooms (guest_id);
create index if not exists rooms_invited_idx on public.rooms (invited_id) where invited_id is not null;
create index if not exists rooms_vivas_idx on public.rooms (status) where status in ('waiting', 'placing', 'battle');

create table if not exists public.room_boards (
  room_id uuid not null references public.rooms (id) on delete cascade,
  player_id uuid not null references auth.users (id) on delete cascade,
  ships jsonb not null,
  ready boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (room_id, player_id),
  constraint room_boards_ships_es_lista check (jsonb_typeof(ships) = 'array')
);

create table if not exists public.room_shots (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms (id) on delete cascade,
  n int not null,
  shooter_id uuid not null references auth.users (id) on delete cascade,
  cell text not null,
  result text not null,
  ship_id text,
  created_at timestamptz not null default now(),
  constraint room_shots_n_unico unique (room_id, n),
  constraint room_shots_casilla_unica unique (room_id, shooter_id, cell),
  constraint room_shots_n_positivo check (n > 0),
  constraint room_shots_cell_formato check (cell ~ '^[A-J](10|[1-9])$'),
  constraint room_shots_result_valido check (result in ('water', 'hit', 'sunk'))
);

create table if not exists public.match_results (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  winner_id uuid not null references auth.users (id) on delete cascade,
  loser_id uuid not null references auth.users (id) on delete cascade,
  winner_shots int not null,
  loser_shots int not null,
  winner_hits int not null default 0,
  loser_hits int not null default 0,
  finished_at timestamptz not null default now(),
  constraint match_results_una_por_sala unique (room_id)
);

/* ───────────────────────── RLS ───────────────────────── */

alter table public.rooms enable row level security;
alter table public.room_boards enable row level security;
alter table public.room_shots enable row level security;
alter table public.match_results enable row level security;

drop policy if exists rooms_select_participantes on public.rooms;
create policy rooms_select_participantes on public.rooms
  for select to authenticated
  using (auth.uid() in (host_id, guest_id, invited_id));

drop policy if exists room_boards_select_propio on public.room_boards;
create policy room_boards_select_propio on public.room_boards
  for select to authenticated
  using (player_id = auth.uid());

drop policy if exists room_shots_select_participantes on public.room_shots;
create policy room_shots_select_participantes on public.room_shots
  for select to authenticated
  using (exists (
    select 1 from public.rooms r
    where r.id = room_shots.room_id and auth.uid() in (r.host_id, r.guest_id)
  ));

-- match_results: sin políticas = ningún acceso de cliente.

-- Defensa en profundidad: aunque se añadiera una política por error, el cliente no tiene
-- privilegio de escritura (y anónimo no tiene ni lectura).
revoke all on public.rooms, public.room_boards, public.room_shots, public.match_results from anon;
revoke insert, update, delete, truncate on public.rooms, public.room_boards, public.room_shots from authenticated;
revoke all on public.match_results from authenticated;

/* ───────────────────────── Funciones del servidor ─────────────────────────
   Solo service_role puede ejecutarlas (security definer + revoke). Los tiempos viajan como
   milisegundos epoch, igual que el módulo puro api/_lib/rooms. */

create or replace function public.rooms_ms(t timestamptz)
returns bigint language sql immutable set search_path = '' as $$
  select (extract(epoch from t) * 1000)::bigint
$$;

create or replace function public.rooms_ts(ms bigint)
returns timestamptz language sql immutable set search_path = '' as $$
  select to_timestamp(ms / 1000.0)
$$;

-- Estado completo de una sala por código: { rev, room, boards, shots } o null.
create or replace function public.rooms_load(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r public.rooms;
begin
  select * into r from public.rooms where code = upper(p_code);
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'rev', r.rev,
    'room', jsonb_build_object(
      'id', r.id, 'code', r.code, 'host_id', r.host_id, 'guest_id', r.guest_id, 'invited_id', r.invited_id,
      'status', r.status, 'turn_player_id', r.turn_player_id, 'turn_deadline', public.rooms_ms(r.turn_deadline),
      'winner_id', r.winner_id, 'created_at', public.rooms_ms(r.created_at), 'finished_at', public.rooms_ms(r.finished_at),
      'shot_count', r.shot_count, 'host_seen_at', public.rooms_ms(r.host_seen_at), 'guest_seen_at', public.rooms_ms(r.guest_seen_at),
      'last_activity_at', public.rooms_ms(r.last_activity_at), 'host_rematch', r.host_rematch, 'guest_rematch', r.guest_rematch,
      'end_reason', r.end_reason, 'rematch_code', r.rematch_code
    ),
    'boards', coalesce((select jsonb_object_agg(b.player_id, b.ships) from public.room_boards b where b.room_id = r.id and b.ready), '{}'::jsonb),
    'shots', coalesce((
      select jsonb_agg(jsonb_build_object('n', s.n, 'shooter_id', s.shooter_id, 'cell', s.cell, 'result', s.result, 'ship_id', s.ship_id) order by s.n)
      from public.room_shots s where s.room_id = r.id
    ), '[]'::jsonb)
  );
end;
$$;

-- Inserta una sala nueva a partir de un registro JSON (crear, retar, revancha).
create or replace function public.rooms_insert(p jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.rooms (id, code, host_id, guest_id, invited_id, status, created_at, shot_count,
                            host_seen_at, guest_seen_at, last_activity_at)
  values ((p->>'id')::uuid, p->>'code', (p->>'host_id')::uuid, (p->>'guest_id')::uuid, (p->>'invited_id')::uuid,
          p->>'status', public.rooms_ts((p->>'created_at')::bigint), 0,
          public.rooms_ts((p->>'host_seen_at')::bigint), public.rooms_ts((p->>'guest_seen_at')::bigint),
          public.rooms_ts((p->>'last_activity_at')::bigint))
$$;

-- Guarda una transición de forma atómica. Devuelve true si se aplicó y false si perdió la carrera
-- (versión distinta, n duplicado o código de sala repetido): el llamador recarga y reintenta.
-- payload: { expected_rev, room|null, new_boards[], new_shots[], created|null, result|null }
create or replace function public.rooms_save(payload jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  rm jsonb := payload -> 'room';
  rid uuid;
  filas int;
  b jsonb;
  s jsonb;
  res jsonb := payload -> 'result';
begin
  if rm is not null and rm <> 'null'::jsonb then
    rid := (rm->>'id')::uuid;
    update public.rooms set
      guest_id = (rm->>'guest_id')::uuid,
      status = rm->>'status',
      turn_player_id = (rm->>'turn_player_id')::uuid,
      turn_deadline = public.rooms_ts((rm->>'turn_deadline')::bigint),
      winner_id = (rm->>'winner_id')::uuid,
      finished_at = public.rooms_ts((rm->>'finished_at')::bigint),
      shot_count = (rm->>'shot_count')::int,
      host_seen_at = public.rooms_ts((rm->>'host_seen_at')::bigint),
      guest_seen_at = public.rooms_ts((rm->>'guest_seen_at')::bigint),
      last_activity_at = public.rooms_ts((rm->>'last_activity_at')::bigint),
      host_rematch = (rm->>'host_rematch')::boolean,
      guest_rematch = (rm->>'guest_rematch')::boolean,
      rematch_code = rm->>'rematch_code',
      end_reason = rm->>'end_reason',
      rev = rev + 1
    where id = rid and rev = (payload->>'expected_rev')::int;
    get diagnostics filas = row_count;
    if filas = 0 then
      return false;
    end if;

    for b in select * from jsonb_array_elements(coalesce(payload->'new_boards', '[]'::jsonb)) loop
      insert into public.room_boards (room_id, player_id, ships, ready)
      values (rid, (b->>'player_id')::uuid, b->'ships', true);
    end loop;
    for s in select * from jsonb_array_elements(coalesce(payload->'new_shots', '[]'::jsonb)) loop
      insert into public.room_shots (room_id, n, shooter_id, cell, result, ship_id)
      values (rid, (s->>'n')::int, (s->>'shooter_id')::uuid, s->>'cell', s->>'result', s->>'ship_id');
    end loop;
    if res is not null and res <> 'null'::jsonb then
      insert into public.match_results (room_id, winner_id, loser_id, winner_shots, loser_shots, winner_hits, loser_hits, finished_at)
      values (rid, (res->>'winner_id')::uuid, (res->>'loser_id')::uuid, (res->>'winner_shots')::int, (res->>'loser_shots')::int,
              (res->>'winner_hits')::int, (res->>'loser_hits')::int, public.rooms_ts((res->>'finished_at')::bigint))
      on conflict (room_id) do nothing;
    end if;
  end if;

  if payload->'created' is not null and payload->'created' <> 'null'::jsonb then
    perform public.rooms_insert(payload->'created'->'room');
  end if;
  return true;
exception
  when unique_violation then
    return false; -- la subtransacción se revierte entera: no queda nada a medias
end;
$$;

-- Barrido programado: aplica turnos vencidos, abandonos por desconexión y salas inactivas.
-- Equivale a expire_match() del módulo puro (mismos umbrales) y es idempotente. `p_now` permite
-- pruebas con reloj simulado. Devuelve cuántas salas cambió.
create or replace function public.expire_rooms(p_now timestamptz default now())
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.rooms;
  cambiadas int := 0;
  idle_host numeric;
  idle_guest numeric;
  host_gone boolean;
  guest_gone boolean;
  perdedor uuid;
  ganador uuid;
  res_hits_w int;
  res_hits_l int;
  disparos_w int;
  disparos_l int;
begin
  for r in
    select * from public.rooms where status in ('waiting', 'placing', 'battle') order by id for update skip locked
  loop
    if r.status in ('waiting', 'placing') then
      if extract(epoch from (p_now - r.last_activity_at)) * 1000 > 30 * 60000 then
        update public.rooms set status = 'abandoned', winner_id = null, end_reason = 'inactive',
          finished_at = p_now, rev = rev + 1 where id = r.id;
        cambiadas := cambiadas + 1;
      end if;
    elsif r.guest_id is not null then
      idle_host := extract(epoch from (p_now - coalesce(r.host_seen_at, r.last_activity_at))) * 1000;
      idle_guest := extract(epoch from (p_now - coalesce(r.guest_seen_at, r.last_activity_at))) * 1000;
      host_gone := idle_host > 120000;
      guest_gone := idle_guest > 120000;
      if host_gone or guest_gone then
        perdedor := case when host_gone then r.host_id else r.guest_id end;
        if host_gone and guest_gone then
          perdedor := case when idle_host > idle_guest then r.host_id
                           when idle_guest > idle_host then r.guest_id
                           else coalesce(r.turn_player_id, r.host_id) end;
        end if;
        ganador := case when perdedor = r.host_id then r.guest_id else r.host_id end;
        update public.rooms set status = 'abandoned', winner_id = ganador, end_reason = 'timeout_abandon',
          finished_at = p_now, turn_player_id = null, turn_deadline = null, rev = rev + 1 where id = r.id;
        select count(*), count(*) filter (where result in ('hit', 'sunk')) into disparos_w, res_hits_w
          from public.room_shots where room_id = r.id and shooter_id = ganador;
        select count(*), count(*) filter (where result in ('hit', 'sunk')) into disparos_l, res_hits_l
          from public.room_shots where room_id = r.id and shooter_id = perdedor;
        insert into public.match_results (room_id, winner_id, loser_id, winner_shots, loser_shots, winner_hits, loser_hits, finished_at)
        values (r.id, ganador, perdedor, disparos_w, disparos_l, res_hits_w, res_hits_l, p_now)
        on conflict (room_id) do nothing;
        cambiadas := cambiadas + 1;
      elsif r.turn_deadline is not null and r.turn_player_id is not null and p_now >= r.turn_deadline then
        update public.rooms set
          turn_player_id = case when r.turn_player_id = r.host_id then r.guest_id else r.host_id end,
          turn_deadline = p_now + interval '45 seconds', rev = rev + 1
        where id = r.id;
        cambiadas := cambiadas + 1;
      end if;
    end if;
  end loop;
  return cambiadas;
end;
$$;

-- Solo el servidor (service_role) ejecuta estas funciones; ni anon ni authenticated.
revoke all on function public.rooms_load(text), public.rooms_insert(jsonb), public.rooms_save(jsonb),
  public.expire_rooms(timestamptz), public.rooms_ms(timestamptz), public.rooms_ts(bigint) from public, anon, authenticated;
grant execute on function public.rooms_load(text), public.rooms_insert(jsonb), public.rooms_save(jsonb),
  public.expire_rooms(timestamptz), public.rooms_ms(timestamptz), public.rooms_ts(bigint) to service_role;

/* ───────────────────────── Programación (pg_cron, cada minuto) ─────────────────────────
   Solo si la extensión está disponible (Supabase: activarla en Database > Extensions). */
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('expire_rooms', '* * * * *', 'select public.expire_rooms()');
  end if;
end;
$$;
