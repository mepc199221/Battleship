-- 0008_realtime_canales: lectura de los canales privados de sala y de aviso personal.
--
-- El proyecto exige canales privados (Realtime «private only»), así que los eventos de sala (`room:<code>`: disparos,
-- turnos, chat) y los avisos de reto (`user:<id>`) también deben ser privados y tener política de lectura:
--   * room:<code>  → solo anfitrión, invitado y quien fue retado a esa sala.
--   * user:<id>    → solo esa persona.
-- Solo lee quien tiene política; el servidor emite con la service role (que no pasa por estas políticas).
-- Nadie del cliente puede publicar en estos canales: no hay política de INSERT.

create or replace function public.can_read_room_channel(topic text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  codigo text;
begin
  if auth.uid() is null or topic is null or topic !~ '^room:[A-HJ-NP-Z2-9]{6}$' then
    return false;
  end if;
  codigo := substring(topic from 6);
  return exists (
    select 1 from public.rooms r
    where r.code = codigo and auth.uid() in (r.host_id, r.guest_id, r.invited_id)
  );
end;
$$;

create or replace function public.can_read_user_channel(topic text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  return auth.uid() is not null and topic = 'user:' || auth.uid()::text;
end;
$$;

revoke all on function public.can_read_room_channel(text), public.can_read_user_channel(text) from public, anon;
grant execute on function public.can_read_room_channel(text), public.can_read_user_channel(text) to authenticated;

-- `realtime.messages` solo existe en Supabase real (no en el arnés PGlite).
do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists sala_leer_participantes on realtime.messages';
    execute $p$create policy sala_leer_participantes on realtime.messages
      for select to authenticated
      using (extension = 'broadcast' and public.can_read_room_channel((select realtime.topic())))$p$;
    execute 'drop policy if exists aviso_leer_propio on realtime.messages';
    execute $p$create policy aviso_leer_propio on realtime.messages
      for select to authenticated
      using (extension = 'broadcast' and public.can_read_user_channel((select realtime.topic())))$p$;
  end if;
end;
$$;
