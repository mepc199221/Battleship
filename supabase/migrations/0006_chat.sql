-- 0006_chat: mensajes de sala y reportes (online-chat-sala). Idempotente.
--
-- Seguridad (openspec online-chat-sala):
--   * room_messages: SELECT solo para anfitrión e invitado de la sala. Sin INSERT/UPDATE/DELETE para
--     clientes (no hay política Y se revocan los privilegios): escribe solo el servidor, que antes
--     valida participación, longitud, frecuencia y filtro de insultos.
--   * chat_reports: ningún acceso de cliente (ni lectura). El reportado jamás se entera.
--   * El límite de frecuencia y el filtro viven en el servidor (api/_lib/chat); aquí la función
--     chat_send solo garantiza atomicidad (bloqueo por jugador y sala + versión optimista).
-- Realtime: estas tablas NO se publican; el evento `chat` sale por Broadcast del servidor.
-- Depende de 0005 (rooms, rooms_ms, rooms_ts).

create table if not exists public.room_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  constraint room_messages_body_largo check (char_length(body) between 1 and 280)
);

create index if not exists room_messages_sala_idx on public.room_messages (room_id, created_at desc);
create index if not exists room_messages_autor_idx on public.room_messages (room_id, sender_id, created_at desc);

create table if not exists public.chat_reports (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.room_messages (id) on delete cascade,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reason text not null,
  created_at timestamptz not null default now(),
  constraint chat_reports_unico unique (message_id, reporter_id),
  constraint chat_reports_motivo_largo check (char_length(reason) between 1 and 200)
);

alter table public.room_messages enable row level security;
alter table public.chat_reports enable row level security;

drop policy if exists room_messages_select_participantes on public.room_messages;
create policy room_messages_select_participantes on public.room_messages
  for select to authenticated
  using (exists (
    select 1 from public.rooms r
    where r.id = room_messages.room_id and (select auth.uid()) in (r.host_id, r.guest_id)
  ));

-- chat_reports: sin políticas = ningún acceso de cliente.
revoke all on public.room_messages, public.chat_reports from anon;
revoke insert, update, delete, truncate on public.room_messages from authenticated;
revoke all on public.chat_reports from authenticated;
grant select on public.room_messages to authenticated;

/* ───────────────────────── Funciones del servidor (solo service_role) ───────────────────────── */

-- Sala y participantes por código: { id, host_id, guest_id } o null.
create or replace function public.chat_room(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('id', r.id, 'host_id', r.host_id, 'guest_id', r.guest_id)
  from public.rooms r where r.code = upper(p_code)
$$;

-- Marcas de tiempo (ms) de los mensajes del jugador en la sala durante los últimos 60 s.
create or replace function public.chat_recent(p_room uuid, p_sender uuid, p_now_ms bigint)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.rooms_ms(m.created_at) order by m.created_at), '[]'::jsonb)
  from public.room_messages m
  where m.room_id = p_room and m.sender_id = p_sender
    and m.created_at > public.rooms_ts(p_now_ms - 60000)
$$;

-- Guarda un mensaje ya validado y filtrado. Atómico: bloquea por (sala, jugador) y solo inserta si el
-- número de mensajes de la última ventana sigue siendo el que vio el servidor al aplicar el límite
-- (si dos peticiones compiten, la segunda devuelve null y el servidor reevalúa). Devuelve { id, created_at }.
create or replace function public.chat_send(p_room uuid, p_sender uuid, p_body text, p_now_ms bigint, p_expected_recent int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  vistos int;
  nuevo public.room_messages;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_room::text || ':' || p_sender::text, 0));
  select count(*) into vistos from public.room_messages m
    where m.room_id = p_room and m.sender_id = p_sender and m.created_at > public.rooms_ts(p_now_ms - 60000);
  if vistos <> p_expected_recent then
    return null;
  end if;
  insert into public.room_messages (room_id, sender_id, body, created_at)
  values (p_room, p_sender, p_body, public.rooms_ts(p_now_ms))
  returning * into nuevo;
  return jsonb_build_object('id', nuevo.id, 'created_at', public.rooms_ms(nuevo.created_at));
end;
$$;

-- Últimos p_limit mensajes de la sala en orden cronológico.
create or replace function public.chat_history(p_room uuid, p_limit int default 50)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'sender_id', t.sender_id, 'body', t.body,
                                               'created_at', public.rooms_ms(t.created_at)) order by t.created_at, t.id), '[]'::jsonb)
  from (
    select * from public.room_messages m where m.room_id = p_room order by m.created_at desc, m.id desc limit p_limit
  ) t
$$;

-- Mensaje de ESTA sala (null si no existe en ella) y si el reportante ya lo reportó.
create or replace function public.chat_report_context(p_room uuid, p_message uuid, p_reporter uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'message', (select jsonb_build_object('id', m.id, 'sender_id', m.sender_id)
                from public.room_messages m where m.id = p_message and m.room_id = p_room),
    'already_reported', exists (select 1 from public.chat_reports c where c.message_id = p_message and c.reporter_id = p_reporter)
  )
$$;

-- Guarda el reporte; el duplicado se ignora. Devuelve true si se insertó una fila nueva.
create or replace function public.chat_report_save(p_message uuid, p_reporter uuid, p_reason text, p_now_ms bigint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  filas int;
begin
  insert into public.chat_reports (message_id, reporter_id, reason, created_at)
  values (p_message, p_reporter, p_reason, public.rooms_ts(p_now_ms))
  on conflict (message_id, reporter_id) do nothing;
  get diagnostics filas = row_count;
  return filas > 0;
end;
$$;

revoke all on function public.chat_room(text), public.chat_recent(uuid, uuid, bigint),
  public.chat_send(uuid, uuid, text, bigint, int), public.chat_history(uuid, int),
  public.chat_report_context(uuid, uuid, uuid), public.chat_report_save(uuid, uuid, text, bigint)
  from public, anon, authenticated;
grant execute on function public.chat_room(text), public.chat_recent(uuid, uuid, bigint),
  public.chat_send(uuid, uuid, text, bigint, int), public.chat_history(uuid, int),
  public.chat_report_context(uuid, uuid, uuid), public.chat_report_save(uuid, uuid, text, bigint)
  to service_role;
