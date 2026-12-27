-- Hallazgo del asesor de seguridad de Supabase: `public.rls_auto_enable()` (función SECURITY DEFINER de apoyo al activado automático
-- de RLS) era ejecutable por `anon` y `authenticated` vía /rest/v1/rpc. Nadie debe llamarla desde fuera de la base de datos.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke all on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
