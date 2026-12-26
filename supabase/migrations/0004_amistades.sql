-- 0004_amistades: amistades, bloqueos y autorización de presencia.
-- Requiere `public.profiles` (migración 0002 de online-auth-perfil): columnas id, nickname, friend_code, general_seed.
-- Idempotente. Las escrituras SOLO ocurren por las RPC (security definer); el cliente solo lee.

create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users (id) on delete cascade,
  addressee_id uuid not null references auth.users (id) on delete cascade,
  status text not null check (status in ('pending', 'accepted', 'blocked')),
  created_at timestamptz not null default now(),
  constraint friendships_no_auto check (requester_id <> addressee_id)
);

-- Par único sin importar el orden (A,B) = (B,A). Cast a text porque uuid no tiene least/greatest.
create unique index if not exists friendships_par_unico
  on public.friendships (least(requester_id::text, addressee_id::text), greatest(requester_id::text, addressee_id::text));
create index if not exists friendships_requester_idx on public.friendships (requester_id, status);
create index if not exists friendships_addressee_idx on public.friendships (addressee_id, status);

alter table public.friendships enable row level security;
alter table public.friendships force row level security;

-- Sin escrituras directas del cliente (ni siquiera con política): solo las RPC.
revoke all on public.friendships from anon, authenticated;
grant select on public.friendships to authenticated;

-- Lectura: solo participantes; un bloqueo lo ve únicamente quien bloqueó (el bloqueado no lo ve).
drop policy if exists friendships_select_participantes on public.friendships;
create policy friendships_select_participantes on public.friendships
  for select to authenticated
  using (
    (status <> 'blocked' and (requester_id = (select auth.uid()) or addressee_id = (select auth.uid())))
    or (status = 'blocked' and requester_id = (select auth.uid()))
  );

-- ---------------------------------------------------------------------------------------------
-- Utilidades internas (no expuestas a anon/authenticated)
-- ---------------------------------------------------------------------------------------------
create or replace function public.friendships_pair_lock(a uuid, b uuid)
returns void language sql set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended(least(a::text, b::text) || ':' || greatest(a::text, b::text), 0));
$$;

create or replace function public.are_friends(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester_id = a and f.addressee_id = b) or (f.requester_id = b and f.addressee_id = a))
  );
$$;

-- Localiza a una persona por código de amigo o apodo exacto (sin distinguir mayúsculas).
-- Devuelve null si no existe, es ambiguo o si esa persona ME bloqueó (misma respuesta que inexistente).
create or replace function public.resolve_player(yo uuid, entrada text)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  q text := btrim(coalesce(entrada, ''));
  encontrado uuid;
  n int;
begin
  if q = '' or length(q) > 64 then return null; end if;
  select count(*), min(p.id::text)::uuid into n, encontrado
    from public.profiles p where upper(p.friend_code) = upper(q);
  if n <> 1 then
    select count(*), min(p.id::text)::uuid into n, encontrado
      from public.profiles p where lower(p.nickname) = lower(q);
  end if;
  if n <> 1 then return null; end if;
  if exists (select 1 from public.friendships f where f.status = 'blocked' and f.requester_id = encontrado and f.addressee_id = yo) then
    return null;
  end if;
  return encontrado;
end;
$$;

-- Los errores son `raise exception '<codigo_estable>'`; la API los traduce a { error: { code, message } }.

-- ---------------------------------------------------------------------------------------------
-- RPC
-- ---------------------------------------------------------------------------------------------

-- Datos mínimos para la pantalla de invitación: solo apodo y código de quien se invita.
create or replace function public.lookup_invite(code_or_nickname text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  yo uuid := auth.uid();
  otro uuid;
  fila record;
begin
  if yo is null then raise exception 'unauthenticated'; end if;
  otro := public.resolve_player(yo, code_or_nickname);
  if otro is null then raise exception 'not_found'; end if;
  select p.nickname, p.friend_code, p.general_seed into fila from public.profiles p where p.id = otro;
  return jsonb_build_object('nickname', fila.nickname, 'friend_code', fila.friend_code, 'general_seed', fila.general_seed, 'is_self', otro = yo);
end;
$$;

create or replace function public.send_friend_request(code_or_nickname text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := auth.uid();
  otro uuid;
  existente public.friendships%rowtype;
  nueva uuid;
  pendientes int;
begin
  if yo is null then raise exception 'unauthenticated'; end if;
  if not exists (select 1 from public.profiles where id = yo) then raise exception 'profile_required'; end if;

  otro := public.resolve_player(yo, code_or_nickname);
  if otro is null then raise exception 'not_found'; end if;
  if otro = yo then raise exception 'self_request'; end if;

  perform public.friendships_pair_lock(yo, otro);

  select * into existente from public.friendships f
    where (f.requester_id = yo and f.addressee_id = otro) or (f.requester_id = otro and f.addressee_id = yo);
  if found then
    if existente.status = 'blocked' then
      -- resolve_player ya filtró "me bloqueó"; aquí solo puede ser que YO bloqueé.
      raise exception 'user_blocked';
    elsif existente.status = 'accepted' then
      raise exception 'already_friends';
    elsif existente.requester_id = yo then
      raise exception 'already_pending';
    else
      -- Solicitud cruzada: la otra persona ya me había invitado => se acepta.
      update public.friendships set status = 'accepted' where id = existente.id;
      return jsonb_build_object('friendship_id', existente.id, 'status', 'accepted');
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('pend:' || yo::text, 0));
  select count(*) into pendientes from public.friendships where requester_id = yo and status = 'pending';
  if pendientes >= 20 then raise exception 'too_many_pending'; end if;

  insert into public.friendships (requester_id, addressee_id, status) values (yo, otro, 'pending') returning id into nueva;
  return jsonb_build_object('friendship_id', nueva, 'status', 'pending');
end;
$$;

-- Aceptar o rechazar: solo el destinatario de una solicitud pendiente. Rechazar borra la fila sin avisar.
create or replace function public.respond_friend_request(request_id uuid, accept boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := auth.uid();
  fila public.friendships%rowtype;
begin
  if yo is null then raise exception 'unauthenticated'; end if;
  select * into fila from public.friendships
    where id = request_id and addressee_id = yo and status = 'pending' for update;
  if not found then raise exception 'request_not_found'; end if; -- no existe o no es tuya: misma respuesta
  if accept then
    update public.friendships set status = 'accepted' where id = fila.id;
    return jsonb_build_object('friendship_id', fila.id, 'status', 'accepted');
  end if;
  delete from public.friendships where id = fila.id;
  return jsonb_build_object('friendship_id', fila.id, 'status', 'rejected');
end;
$$;

create or replace function public.cancel_friend_request(request_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := auth.uid();
  borrada uuid;
begin
  if yo is null then raise exception 'unauthenticated'; end if;
  delete from public.friendships
    where id = request_id and requester_id = yo and status = 'pending' returning id into borrada;
  if borrada is null then raise exception 'request_not_found'; end if;
  return jsonb_build_object('friendship_id', borrada, 'status', 'cancelled');
end;
$$;

create or replace function public.remove_friend(user_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := auth.uid();
  borrada uuid;
begin
  if yo is null then raise exception 'unauthenticated'; end if;
  perform public.friendships_pair_lock(yo, user_id);
  delete from public.friendships
    where status = 'accepted'
      and ((requester_id = yo and addressee_id = user_id) or (requester_id = user_id and addressee_id = yo))
    returning id into borrada;
  if borrada is null then raise exception 'friendship_not_found'; end if;
  return jsonb_build_object('status', 'removed');
end;
$$;

-- Bloquear: elimina amistad o solicitud previa en cualquier sentido y deja el bloqueo (requester = quien bloquea).
-- Si la otra persona ya me bloqueó, su fila se conserva (el par es único) y la operación es un no-op silencioso.
create or replace function public.block_user(user_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := auth.uid();
begin
  if yo is null then raise exception 'unauthenticated'; end if;
  if user_id is null or user_id = yo then raise exception 'self_request'; end if;
  if not exists (select 1 from public.profiles where id = user_id) then raise exception 'not_found'; end if;
  perform public.friendships_pair_lock(yo, user_id);
  if exists (select 1 from public.friendships where status = 'blocked' and requester_id = user_id and addressee_id = yo) then
    return jsonb_build_object('status', 'blocked');
  end if;
  delete from public.friendships
    where (requester_id = yo and addressee_id = user_id) or (requester_id = user_id and addressee_id = yo);
  insert into public.friendships (requester_id, addressee_id, status) values (yo, user_id, 'blocked');
  return jsonb_build_object('status', 'blocked');
end;
$$;

create or replace function public.unblock_user(user_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := auth.uid();
begin
  if yo is null then raise exception 'unauthenticated'; end if;
  delete from public.friendships where status = 'blocked' and requester_id = yo and addressee_id = user_id;
  return jsonb_build_object('status', 'unblocked'); -- idempotente: no revela si existía
end;
$$;

-- Lista propia con los datos mínimos del otro (apodo, semilla del general). direction:
-- 'friend' | 'incoming' (recibida) | 'outgoing' (enviada) | 'blocked' (a quien yo bloqueé).
create or replace function public.list_friendships()
returns table (friendship_id uuid, status text, direction text, user_id uuid, nickname text, friend_code text, general_seed text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  yo uuid := auth.uid();
begin
  if yo is null then raise exception 'unauthenticated'; end if;
  return query
    select f.id, f.status,
           case when f.status = 'accepted' then 'friend'
                when f.status = 'blocked' then 'blocked'
                when f.requester_id = yo then 'outgoing' else 'incoming' end,
           p.id, p.nickname, p.friend_code, p.general_seed, f.created_at
    from public.friendships f
    join public.profiles p on p.id = case when f.requester_id = yo then f.addressee_id else f.requester_id end
    where (f.status <> 'blocked' and (f.requester_id = yo or f.addressee_id = yo))
       or (f.status = 'blocked' and f.requester_id = yo)
    order by f.created_at desc;
end;
$$;

-- Mi propia tarjeta (apodo y código para compartir) para la pantalla de amigos.
create or replace function public.my_friend_card()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  yo uuid := auth.uid();
  fila record;
begin
  if yo is null then raise exception 'unauthenticated'; end if;
  select p.nickname, p.friend_code into fila from public.profiles p where p.id = yo;
  if not found then raise exception 'profile_required'; end if;
  return jsonb_build_object('nickname', fila.nickname, 'friend_code', fila.friend_code);
end;
$$;

-- Permisos de ejecución: solo usuarios con sesión; las utilidades internas, nadie (las usan las RPC como definer).
revoke all on function public.friendships_pair_lock(uuid, uuid), public.are_friends(uuid, uuid), public.resolve_player(uuid, text) from public, anon, authenticated;
revoke all on function public.lookup_invite(text), public.send_friend_request(text), public.respond_friend_request(uuid, boolean),
  public.cancel_friend_request(uuid), public.remove_friend(uuid), public.block_user(uuid), public.unblock_user(uuid),
  public.list_friendships(), public.my_friend_card() from public, anon;
grant execute on function public.lookup_invite(text), public.send_friend_request(text), public.respond_friend_request(uuid, boolean),
  public.cancel_friend_request(uuid), public.remove_friend(uuid), public.block_user(uuid), public.unblock_user(uuid),
  public.list_friendships(), public.my_friend_card() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Presencia: canal PRIVADO por persona `presence:user:<uuid>` (decisión 2.1, ver design.md).
-- Solo su dueño publica; solo él y sus amigos aceptados reciben. Un bloqueo borra la amistad => corta el acceso.
-- ---------------------------------------------------------------------------------------------
create or replace function public.can_read_presence(topic text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  yo uuid := auth.uid();
  dueno uuid;
begin
  if yo is null or topic is null or topic !~* '^presence:user:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  dueno := substring(topic from 15)::uuid;
  return dueno = yo or public.are_friends(yo, dueno);
end;
$$;

create or replace function public.can_publish_presence(topic text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  return auth.uid() is not null and topic = 'presence:user:' || auth.uid()::text;
end;
$$;

revoke all on function public.can_read_presence(text), public.can_publish_presence(text) from public, anon;
grant execute on function public.can_read_presence(text), public.can_publish_presence(text) to authenticated;

-- `realtime.messages` solo existe en Supabase real (no en el arnés PGlite, que la simula en la prueba).
do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists presencia_leer_amigos on realtime.messages';
    execute $p$create policy presencia_leer_amigos on realtime.messages
      for select to authenticated
      using (extension = 'presence' and public.can_read_presence((select realtime.topic())))$p$;
    execute 'drop policy if exists presencia_publicar_propia on realtime.messages';
    execute $p$create policy presencia_publicar_propia on realtime.messages
      for insert to authenticated
      with check (extension = 'presence' and public.can_publish_presence((select realtime.topic())))$p$;
  end if;
end;
$$;
