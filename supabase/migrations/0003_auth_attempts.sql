-- 0003_auth_attempts: contadores del límite de intentos (usuario, IP hasheada y registros por IP).
-- Solo accesible con la clave de servicio: RLS activo sin políticas y sin privilegios de cliente.
-- Idempotente.

create table if not exists public.auth_attempts (
  key text primary key,
  kind text not null,
  failed integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now(),
  constraint auth_attempts_kind check (kind in ('user', 'ip', 'register')),
  constraint auth_attempts_failed check (failed >= 0)
);

alter table public.auth_attempts enable row level security;
revoke all on table public.auth_attempts from anon, authenticated;
grant all on table public.auth_attempts to service_role;
