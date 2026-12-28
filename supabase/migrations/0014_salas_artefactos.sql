-- 0014_salas_artefactos: salas con regla «artefactos», artículo de partida «Desvío» e historial aparte. Aditiva e idempotente.
-- (docs/artefactos/PROPUESTA.md §5, openspec/changes/artefactos-marketplace/specs/artifact-match-items; Fase 3)
-- Depende de 0005 (salas), 0007 (ranking) y 0012 (inventario / catálogo).
--
-- Decisiones:
--   * `rooms.rules` ∈ clasica | artefactos (por defecto `clasica`): las salas y partidas existentes quedan clásicas y NADA cambia para
--     ellas. La regla se fija al crear la sala y no se puede cambiar (rooms_save no la toca).
--   * Las partidas «artefactos» NO entran en `match_results` (de ahí salen `friends_ranking`, `ranking_datos`, `matches_page` y
--     la exportación): van a `artifact_match_results` (historial aparte). El ranking queda intacto por construcción, sin tocar
--     ninguna de sus funciones ni vistas. Además `rooms_save` y `expire_rooms` desvían por la regla guardada en la base, no por
--     lo que diga el llamador (defensa en profundidad).
--   * `rooms_save` (0005) NO se toca (regresión cero para salas clásicas) y la nueva `rooms_guardar` la envuelve en una sola transacción: la sala (con su control de versión `rev`), la declaración del artículo
--     (descuento de inventario, idempotente), las cargas gastadas por un Desvío, la auditoría del disparo, el resultado del
--     historial y la devolución del artículo de una sala que no llegó a empezar se aplican TODOS o NINGUNO. Si pierde la carrera
--     por `rev` no queda nada; si el descuento no alcanza (`not_owned`) se revierte también el `ready`.
--     (La API usa `rooms_guardar`; `rooms_save` sigue existiendo con su contrato boolean.) Devuelve jsonb: `true` (aplicado), `false` (carrera: recargar y reintentar) o `{"error":"not_owned"|"items_not_allowed"|"invalid_request"}`.
--   * Tablas nuevas: RLS activo y SIN políticas ni privilegios para anon/authenticated (ni siquiera lo propio): el cliente solo ve lo
--     público a través de la API (`state`, eventos `loadout_declared`/`shot_resolved`), y el servidor (service_role) escribe.
--     `room_shot_audit` guarda la casilla apuntada de cada disparo desviado (auditoría); nunca sale por ninguna vista.
--   * Revancha: la sala nueva hereda la regla, pero el artículo no se arrastra (se declara de nuevo).

/* ───────────────────────── Esquema ───────────────────────── */

alter table public.rooms add column if not exists rules text not null default 'clasica';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'rooms_rules_valido' and conrelid = 'public.rooms'::regclass) then
    alter table public.rooms add constraint rooms_rules_valido check (rules in ('clasica', 'artefactos'));
  end if;
end $$;

alter table public.room_shots add column if not exists deflected boolean not null default false;

-- Artículo declarado por jugador y sala (como máximo uno). `ref_idx` = índice ciego de la declaración (lo calcula el servidor):
-- permite devolver el artículo sin que la base conozca ninguna referencia en claro.
create table if not exists public.room_loadouts (
  room_id uuid not null references public.rooms (id) on delete cascade,
  player_id uuid not null references auth.users (id) on delete cascade,
  item_id text not null references public.item_catalog (id),
  charges_left int not null check (charges_left >= 0 and charges_left <= 10),
  ref_idx text not null check (char_length(ref_idx) between 16 and 128),
  devuelto boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (room_id, player_id)
);

-- Auditoría de los disparos desviados: casilla apuntada y casilla de caída. Solo el servidor la escribe; nadie la lee desde cliente.
create table if not exists public.room_shot_audit (
  room_id uuid not null references public.rooms (id) on delete cascade,
  n int not null,
  shooter_id uuid not null references auth.users (id) on delete cascade,
  aimed_cell text not null check (aimed_cell ~ '^[A-J](10|[1-9])$'),
  landed_cell text not null check (landed_cell ~ '^[A-J](10|[1-9])$'),
  charges_after int not null check (charges_after >= 0),
  candidates int not null check (candidates > 0),
  created_at timestamptz not null default now(),
  primary key (room_id, n)
);

-- Historial aparte de partidas «artefactos» (no cuentan para el ranking).
create table if not exists public.artifact_match_results (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  winner_id uuid not null references auth.users (id) on delete cascade,
  loser_id uuid not null references auth.users (id) on delete cascade,
  winner_shots int not null,
  loser_shots int not null,
  winner_hits int not null default 0,
  loser_hits int not null default 0,
  finished_at timestamptz not null default now(),
  constraint artifact_match_results_una_por_sala unique (room_id)
);
create index if not exists artifact_match_ganador_idx on public.artifact_match_results (winner_id, finished_at desc);
create index if not exists artifact_match_perdedor_idx on public.artifact_match_results (loser_id, finished_at desc);

alter table public.room_loadouts enable row level security;
alter table public.room_shot_audit enable row level security;
alter table public.artifact_match_results enable row level security;
revoke all on public.room_loadouts, public.room_shot_audit, public.artifact_match_results from public, anon, authenticated;

-- El libro de inventario admite los motivos de sala (se sustituye la restricción conservando los anteriores).
alter table public.inventory_log drop constraint if exists inventory_log_reason_check;
alter table public.inventory_log drop constraint if exists inventory_log_reason_valido;
alter table public.inventory_log add constraint inventory_log_reason_valido
  check (reason in ('compra', 'historia_inicio', 'historia_devolucion', 'sala_declaracion', 'sala_devolucion'));

-- Semilla del catálogo de la Fase 3 (Desvío de misil: defensivo, 2 cargas por partida, cpu y online).
insert into public.item_catalog (id, kind, rarity, price, modes, permanent, max_stock, slots, sort) values
  ('desvio', 'defensivo', 'rara', 350, '{cpu,online}', false, 5, '{}', 17)
on conflict (id) do update set kind = excluded.kind, rarity = excluded.rarity, price = excluded.price, modes = excluded.modes,
  permanent = excluded.permanent, max_stock = excluded.max_stock, slots = excluded.slots, sort = excluded.sort;

/* ───────────────────────── Funciones ───────────────────────── */

-- Estado completo de una sala: añade la regla, los artículos declarados y la marca `deflected` de cada disparo.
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
      'end_reason', r.end_reason, 'rematch_code', r.rematch_code, 'rules', r.rules
    ),
    'boards', coalesce((select jsonb_object_agg(b.player_id, b.ships) from public.room_boards b where b.room_id = r.id and b.ready), '{}'::jsonb),
    'shots', coalesce((
      select jsonb_agg(jsonb_build_object('n', s.n, 'shooter_id', s.shooter_id, 'cell', s.cell, 'result', s.result, 'ship_id', s.ship_id,
                                          'deflected', s.deflected) order by s.n)
      from public.room_shots s where s.room_id = r.id
    ), '[]'::jsonb),
    'loadouts', coalesce((select jsonb_object_agg(l.player_id, jsonb_build_object('item_id', l.item_id, 'charges_left', l.charges_left))
                          from public.room_loadouts l where l.room_id = r.id), '{}'::jsonb)
  );
end;
$$;

-- Inserta una sala nueva (crear, retar, revancha) con su regla.
create or replace function public.rooms_insert(p jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.rooms (id, code, host_id, guest_id, invited_id, status, created_at, shot_count,
                            host_seen_at, guest_seen_at, last_activity_at, rules)
  values ((p->>'id')::uuid, p->>'code', (p->>'host_id')::uuid, (p->>'guest_id')::uuid, (p->>'invited_id')::uuid,
          p->>'status', public.rooms_ts((p->>'created_at')::bigint), 0,
          public.rooms_ts((p->>'host_seen_at')::bigint), public.rooms_ts((p->>'guest_seen_at')::bigint),
          public.rooms_ts((p->>'last_activity_at')::bigint), coalesce(p->>'rules', 'clasica'))
$$;

-- Devuelve (una sola vez) el artículo declarado en una sala que NO llegó a empezar (cerrada con menos de dos tableros).
-- Idempotente: el libro de inventario es único por (usuario, artículo, motivo, referencia) y además se marca `devuelto`.
create or replace function public.art_devolver_sala(p_room uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; l public.room_loadouts; n int := 0;
begin
  select * into r from public.rooms where id = p_room;
  if not found or r.status <> 'abandoned' then return 0; end if;
  if (select count(*) from public.room_boards where room_id = p_room) >= 2 then return 0; end if; -- la batalla llegó a empezar
  for l in select * from public.room_loadouts where room_id = p_room and not devuelto for update loop
    if public.art_mover_inventario(l.player_id, l.item_id, 1, 'sala_devolucion', l.ref_idx) then n := n + 1; end if;
    update public.room_loadouts set devuelto = true where room_id = l.room_id and player_id = l.player_id;
  end loop;
  return n;
end $$;

-- Guardado atómico de una transición de sala (todo o nada).
-- payload (además de lo de rooms_save): new_loadouts [{player_id,item_id,charges,ref_idx}], loadout_updates [{player_id,charges_left}],
--   new_audits [{n,shooter_id,aimed_cell,landed_cell,charges_after,candidates}], result (resultado de partida; según la REGLA GUARDADA va a
--   match_results o a artifact_match_results).
create or replace function public.rooms_guardar(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  rm jsonb := payload -> 'room';
  rid uuid;
  reglas text := 'clasica';
  base jsonb;
  res jsonb := payload -> 'result';
  l jsonb;
  c public.item_catalog;
  r public.rooms;
begin
  if rm is not null and rm <> 'null'::jsonb then
    rid := (rm->>'id')::uuid;
    select rules into reglas from public.rooms where id = rid;
    reglas := coalesce(reglas, 'clasica');
  end if;

  begin
    -- Una sala «artefactos» NUNCA escribe en match_results (ranking): el resultado se quita del payload y va al historial aparte.
    base := to_jsonb(public.rooms_save(case when reglas = 'artefactos' then payload - 'result' else payload end));
    if base is distinct from 'true'::jsonb then
      return base; -- carrera por versión, n o código: no se aplicó nada
    end if;
    if rid is null then
      return base;
    end if;
    select * into r from public.rooms where id = rid;

    for l in select * from jsonb_array_elements(coalesce(payload->'new_loadouts', '[]'::jsonb)) loop
      if reglas <> 'artefactos' then raise exception 'items_not_allowed' using errcode = 'P0013'; end if;
      select * into c from public.item_catalog where id = l->>'item_id';
      if not found or c.kind <> 'defensivo' or not ('online' = any (c.modes)) or not c.active
         or (l->>'player_id')::uuid not in (r.host_id, r.guest_id) then
        raise exception 'invalid_request' using errcode = 'P0014';
      end if;
      if not public.art_mover_inventario((l->>'player_id')::uuid, l->>'item_id', -1, 'sala_declaracion', l->>'ref_idx') then
        raise exception 'not_owned' using errcode = 'P0012';
      end if;
      insert into public.room_loadouts (room_id, player_id, item_id, charges_left, ref_idx)
      values (rid, (l->>'player_id')::uuid, l->>'item_id', (l->>'charges')::int, l->>'ref_idx');
    end loop;

    -- Las cargas solo pueden bajar.
    for l in select * from jsonb_array_elements(coalesce(payload->'loadout_updates', '[]'::jsonb)) loop
      update public.room_loadouts set charges_left = (l->>'charges_left')::int
       where room_id = rid and player_id = (l->>'player_id')::uuid and charges_left > (l->>'charges_left')::int;
    end loop;

    for l in select * from jsonb_array_elements(coalesce(payload->'new_audits', '[]'::jsonb)) loop
      insert into public.room_shot_audit (room_id, n, shooter_id, aimed_cell, landed_cell, charges_after, candidates)
      values (rid, (l->>'n')::int, (l->>'shooter_id')::uuid, l->>'aimed_cell', l->>'landed_cell', (l->>'charges_after')::int, (l->>'candidates')::int);
      update public.room_shots set deflected = true where room_id = rid and n = (l->>'n')::int; -- la marca pública del disparo desviado
    end loop;

    if reglas = 'artefactos' and res is not null and res <> 'null'::jsonb then
      insert into public.artifact_match_results (room_id, winner_id, loser_id, winner_shots, loser_shots, winner_hits, loser_hits, finished_at)
      values (rid, (res->>'winner_id')::uuid, (res->>'loser_id')::uuid, (res->>'winner_shots')::int, (res->>'loser_shots')::int,
              (res->>'winner_hits')::int, (res->>'loser_hits')::int, public.rooms_ts((res->>'finished_at')::bigint))
      on conflict (room_id) do nothing;
    end if;

    if r.status = 'abandoned' then
      perform public.art_devolver_sala(rid);
    end if;
    return to_jsonb(true);
  exception
    when unique_violation then
      return to_jsonb(false); -- carrera (p. ej. dos `ready` a la vez): se revierte todo y el llamador recarga
    when sqlstate 'P0012' then
      return jsonb_build_object('error', 'not_owned');
    when sqlstate 'P0013' then
      return jsonb_build_object('error', 'items_not_allowed');
    when sqlstate 'P0014' then
      return jsonb_build_object('error', 'invalid_request');
  end;
end;
$$;

-- Barrido programado: igual que el de 0005 salvo que (a) una sala «artefactos» cerrada por desconexión escribe en el historial
-- aparte y no en match_results (ranking) y (b) una sala que no empezó y caduca devuelve el artículo declarado.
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
        perform public.art_devolver_sala(r.id);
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
        if r.rules = 'artefactos' then
          insert into public.artifact_match_results (room_id, winner_id, loser_id, winner_shots, loser_shots, winner_hits, loser_hits, finished_at)
          values (r.id, ganador, perdedor, disparos_w, disparos_l, res_hits_w, res_hits_l, p_now)
          on conflict (room_id) do nothing;
        else
          insert into public.match_results (room_id, winner_id, loser_id, winner_shots, loser_shots, winner_hits, loser_hits, finished_at)
          values (r.id, ganador, perdedor, disparos_w, disparos_l, res_hits_w, res_hits_l, p_now)
          on conflict (room_id) do nothing;
        end if;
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

-- Página del historial propio de partidas «artefactos» (más reciente primero). Mismo formato que matches_page: { records, nicknames }.
create or replace function public.rooms_historial_artefactos(p_user uuid, p_before_ms bigint, p_before_room uuid, p_limit int)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with pagina as (
    select m.*
    from public.artifact_match_results m
    where p_user in (m.winner_id, m.loser_id)
      and (p_before_ms is null
           or public.rooms_ms(m.finished_at) < p_before_ms
           or (public.rooms_ms(m.finished_at) = p_before_ms and m.room_id < p_before_room))
    order by public.rooms_ms(m.finished_at) desc, m.room_id desc
    limit least(greatest(p_limit, 1), 50)
  )
  select jsonb_build_object(
    'records', coalesce((select jsonb_agg(jsonb_build_object('room_id', m.room_id, 'winner_id', m.winner_id, 'loser_id', m.loser_id,
      'winner_shots', m.winner_shots, 'loser_shots', m.loser_shots, 'winner_hits', m.winner_hits, 'loser_hits', m.loser_hits,
      'finished_at', public.rooms_ms(m.finished_at)) order by public.rooms_ms(m.finished_at) desc, m.room_id desc) from pagina m), '[]'::jsonb),
    'nicknames', coalesce((select jsonb_object_agg(p.id, p.nickname) from public.profiles p
                           where p.id in (select case when m.winner_id = p_user then m.loser_id else m.winner_id end from pagina m)), '{}'::jsonb)
  )
$$;

-- Regla pública de una sala por código (para que el invitado la vea antes de unirse). Solo regla y estado: nada del tablero.
create or replace function public.rooms_info(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select (select jsonb_build_object('code', r.code, 'rules', r.rules, 'status', r.status) from public.rooms r where r.code = upper(p_code));
$$;

-- Permisos: solo el servidor (service_role) ejecuta estas funciones.
revoke all on function public.rooms_load(text), public.rooms_insert(jsonb), public.rooms_guardar(jsonb),
  public.expire_rooms(timestamptz), public.art_devolver_sala(uuid), public.rooms_historial_artefactos(uuid, bigint, uuid, int),
  public.rooms_info(text) from public, anon, authenticated;
grant execute on function public.rooms_load(text), public.rooms_insert(jsonb), public.rooms_guardar(jsonb),
  public.expire_rooms(timestamptz), public.art_devolver_sala(uuid), public.rooms_historial_artefactos(uuid, bigint, uuid, int),
  public.rooms_info(text) to service_role;
