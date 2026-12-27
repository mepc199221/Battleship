-- 0002_profiles: perfil público del jugador (usuario = apodo), alta automática y RLS.
-- El correo técnico vive solo en auth.users y nunca se copia aquí. Idempotente.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null,
  friend_code text not null,
  general_seed text not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  constraint profiles_nickname_formato check (nickname ~ '^[a-z0-9_]{3,14}$'),
  constraint profiles_friend_code_formato check (friend_code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  constraint profiles_general_seed_largo check (char_length(general_seed) between 1 and 40),
  constraint profiles_friend_code_key unique (friend_code)
);

-- Usuario único sin distinguir mayúsculas (el patrón ya fuerza minúsculas; el índice lo blinda).
create unique index if not exists profiles_nickname_lower_key on public.profiles (lower(nickname));

-- Código de amigo de 8 caracteres sin ambiguos (sin 0/O/1/I).
create or replace function public.generar_friend_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alfabeto constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := extensions.gen_random_bytes(8);
  codigo text := '';
begin
  for i in 0..7 loop
    codigo := codigo || substr(alfabeto, (get_byte(bytes, i) % 32) + 1, 1);
  end loop;
  return codigo;
end;
$$;

-- Alta automática: cada usuario de auth.users recibe su perfil. El apodo sale de
-- user_metadata.usuario (o, de respaldo, de la parte local del correo técnico).
create or replace function public.crear_perfil_de_usuario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  usuario text;
  codigo text;
  intentos int := 0;
begin
  usuario := lower(coalesce(nullif(new.raw_user_meta_data ->> 'usuario', ''), split_part(coalesce(new.email, ''), '@', 1)));
  loop
    codigo := public.generar_friend_code();
    exit when not exists (select 1 from public.profiles where friend_code = codigo);
    intentos := intentos + 1;
    if intentos > 20 then
      raise exception 'No se pudo generar un código de amigo único';
    end if;
  end loop;
  insert into public.profiles (id, nickname, friend_code, general_seed)
  values (new.id, usuario, codigo, encode(extensions.gen_random_bytes(6), 'hex'));
  return new;
end;
$$;

revoke all on function public.crear_perfil_de_usuario() from public, anon, authenticated;

drop trigger if exists crear_perfil_al_crear_usuario on auth.users;
create trigger crear_perfil_al_crear_usuario
  after insert on auth.users
  for each row execute function public.crear_perfil_de_usuario();

-- RLS: el cliente solo lee las columnas públicas y solo modifica la semilla de su general.
alter table public.profiles enable row level security;

drop policy if exists profiles_leer_autenticados on public.profiles;
create policy profiles_leer_autenticados on public.profiles
  for select to authenticated using (true);

drop policy if exists profiles_editar_propio on public.profiles;
create policy profiles_editar_propio on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Privilegios (segunda barrera además de RLS): sin insert/delete de cliente, sin anon,
-- lectura solo de columnas públicas y actualización solo de general_seed.
revoke all on table public.profiles from anon, authenticated;
grant select (id, nickname, friend_code, general_seed) on table public.profiles to authenticated;
grant update (general_seed) on table public.profiles to authenticated;

-- Vista pública para consultar a otros jugadores: respeta RLS y privilegios del que consulta.
create or replace view public.public_profiles with (security_invoker = true) as
  select id, nickname, friend_code, general_seed from public.profiles;
revoke all on table public.public_profiles from anon, authenticated;
grant select on table public.public_profiles to authenticated;
