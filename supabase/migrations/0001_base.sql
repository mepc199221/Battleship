-- 0001_base: extensiones, utilidades y RLS por defecto.
-- Idempotente: se puede volver a ejecutar sin cambios ni errores.

-- Extensiones (en el esquema `extensions`, como en Supabase)
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- Utilidad: mantiene `updated_at` al actualizar una fila.
-- Uso: create trigger ... before update on t for each row execute function public.set_updated_at();
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- RLS por defecto: toda tabla nueva de `public` nace con RLS activo (y por tanto sin acceso
-- para anon/authenticated hasta que una política lo permita). La service role lo salta.
create or replace function public.rls_auto_enable()
returns event_trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  comando record;
begin
  for comando in
    select *
    from pg_event_trigger_ddl_commands()
    where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      and object_type in ('table', 'partitioned table')
  loop
    if comando.schema_name = 'public' then
      execute format('alter table if exists %s enable row level security', comando.object_identity);
    end if;
  end loop;
end;
$$;

drop event trigger if exists rls_auto_enable;
create event trigger rls_auto_enable
  on ddl_command_end
  when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  execute function public.rls_auto_enable();
