-- Falla (y devuelve error al cliente psql) si alguna tabla de `public` no tiene RLS activo.
-- Uso: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_activo.sql
do $$
declare
  sin_rls text;
begin
  select string_agg(c.relname, ', ' order by c.relname)
    into sin_rls
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p')
    and not c.relrowsecurity;

  if sin_rls is not null then
    raise exception 'Tablas de public sin RLS activo: %', sin_rls;
  end if;
  raise notice 'RLS activo en todas las tablas de public (0 sin RLS).';
end;
$$;
