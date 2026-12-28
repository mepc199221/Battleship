-- 0015_recargas: recargas de Anclas con dinero real (Stripe, PayPal) y en bolívares (pago móvil, transferencia). ADITIVA e idempotente.
-- (docs/artefactos/RECARGAS.md, openspec/changes/artefactos-marketplace/specs/artifact-recharge/spec.md; regla de datos sensibles:
--  docs/seguridad/REGLAS_DATOS_SENSIBLES.md). Depende de 0012_artefactos (libro, saldo cifrado con compare-and-swap).
--
-- Seguridad:
--   * TODAS las tablas tienen RLS activo y NINGUNA política ni privilegio para anon/authenticated: ningún cliente lee ni escribe nada,
--     ni siquiera lo suyo. Solo el servidor (service_role) mediante estas funciones; la API descifra y entrega al dueño lo que le toca.
--   * Lo sensible va CIFRADO por usuario en `detalle_cifrado` (paquete, importes reales en USD y VES, tasa usada, referencias de la
--     pasarela, referencia bancaria, fecha del pago, enlace de pago). La base solo ve estados, fechas y ÍNDICES CIEGOS (HMAC):
--     `ref_pasarela_idx`, `pago_idx`, `idem_idx`, `evento_idx` por usuario; `ref_banco_idx` es global (impide reutilizar una referencia
--     bancaria en dos pedidos aunque sean de usuarios distintos).
--   * La acreditación y las reversiones son UNA transacción (pedido bloqueado + monedero con compare-and-swap + asiento del libro):
--     no hay doble abono aunque el aviso llegue dos veces o en paralelo. El saldo puede quedar NEGATIVO tras un reembolso o contracargo
--     de Anclas ya gastadas (deuda): bloquea compras y recargas hasta que las Anclas ganadas la cubran (ver RECARGAS.md).
--   * Funciones SECURITY DEFINER con search_path vacío; execute solo para service_role.

create table if not exists public.recarga_paquetes (
  id text primary key check (id ~ '^[a-z0-9_]{1,40}$'),
  anclas_base int not null check (anclas_base > 0),
  bonus_pct int not null default 0 check (bonus_pct between 0 and 200),
  usd_cents int not null check (usd_cents between 1 and 100000),
  activo boolean not null default true,
  sort int not null default 0
);

create table if not exists public.recarga_pedidos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  metodo text not null check (metodo in ('stripe', 'paypal', 'pago_movil', 'transferencia', 'simulada')),
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'por_verificar', 'pagado', 'fallido', 'reembolsado', 'contracargo', 'expirado', 'rechazado')),
  revision boolean not null default false,
  idem_idx text not null check (char_length(idem_idx) between 16 and 128),
  ref_pasarela_idx text check (ref_pasarela_idx is null or char_length(ref_pasarela_idx) between 16 and 128),
  pago_idx text check (pago_idx is null or char_length(pago_idx) between 16 and 128),
  ref_banco_idx text check (ref_banco_idx is null or char_length(ref_banco_idx) between 16 and 128),
  detalle_cifrado text not null check (char_length(detalle_cifrado) between 20 and 4000),
  creado_at timestamptz not null default now(),
  actualizado_at timestamptz not null default now(),
  expira_at timestamptz not null,
  unique (user_id, idem_idx)
);
create index if not exists recarga_pedidos_user_idx on public.recarga_pedidos (user_id, creado_at desc);
create index if not exists recarga_pedidos_estado_idx on public.recarga_pedidos (estado, expira_at);
create unique index if not exists recarga_pedidos_ref_pasarela_uq on public.recarga_pedidos (user_id, ref_pasarela_idx) where ref_pasarela_idx is not null;
create unique index if not exists recarga_pedidos_pago_uq on public.recarga_pedidos (user_id, pago_idx) where pago_idx is not null;
-- Una referencia bancaria solo puede estar viva en un pedido; si el dueño rechaza o caduca, queda libre para corregir un error de tecleo.
create unique index if not exists recarga_pedidos_ref_banco_uq on public.recarga_pedidos (ref_banco_idx)
  where ref_banco_idx is not null and estado in ('por_verificar', 'pagado', 'reembolsado', 'contracargo');

create table if not exists public.recarga_eventos (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  pedido_id uuid not null references public.recarga_pedidos (id) on delete cascade,
  tipo text not null check (tipo ~ '^[A-Za-z0-9_.:-]{1,60}$'),
  evento_idx text not null check (char_length(evento_idx) between 16 and 128),
  creado_at timestamptz not null default now(),
  unique (user_id, evento_idx)
);

create table if not exists public.terminos_aceptados (
  user_id uuid not null references auth.users (id) on delete cascade,
  version text not null check (version ~ '^[A-Za-z0-9_.-]{1,40}$'),
  aceptado_at timestamptz not null default now(),
  primary key (user_id, version)
);

-- Historial de la tasa USD→VES aceptada (dato público del mercado, sin usuarios): sirve para la comprobación de saltos y de auditoría.
create table if not exists public.recarga_tasa (
  id bigint generated always as identity primary key,
  tasa_micro bigint not null check (tasa_micro > 0),
  fuente text not null check (fuente in ('proveedor', 'manual')),
  creada_at timestamptz not null default now()
);

-- Alertas sin datos personales (solo tipo y referencia opaca del pedido).
create table if not exists public.recarga_alertas (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo ~ '^[a-z0-9_]{1,60}$'),
  pedido_id uuid references public.recarga_pedidos (id) on delete set null,
  creada_at timestamptz not null default now()
);

alter table public.recarga_paquetes enable row level security;
alter table public.recarga_pedidos enable row level security;
alter table public.recarga_eventos enable row level security;
alter table public.terminos_aceptados enable row level security;
alter table public.recarga_tasa enable row level security;
alter table public.recarga_alertas enable row level security;
revoke all on public.recarga_paquetes, public.recarga_pedidos, public.recarga_eventos, public.terminos_aceptados,
  public.recarga_tasa, public.recarga_alertas from public, anon, authenticated;
revoke all on sequence public.recarga_eventos_id_seq, public.recarga_tasa_id_seq, public.recarga_alertas_id_seq from public, anon, authenticated;

-- Paquetes iniciales (USD, impuestos incluidos, sin cajas aleatorias). El total entregado = base + base * bonus_pct / 100.
-- `do nothing`: una nueva ejecución NO pisa los precios que el dueño haya cambiado.
insert into public.recarga_paquetes (id, anclas_base, bonus_pct, usd_cents, sort) values
  ('marinero', 500, 0, 99, 1),
  ('contramaestre', 1250, 8, 249, 2),
  ('capitan', 2500, 20, 499, 3),
  ('almirante', 5000, 30, 999, 4)
on conflict (id) do nothing;

-- ── Lecturas ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

create or replace function public.rec_leer_paquetes() returns jsonb
language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'anclas', anclas_base + (anclas_base * bonus_pct) / 100, 'bonus_pct', bonus_pct,
    'usd_cents', usd_cents) order by sort, id), '[]'::jsonb)
  from public.recarga_paquetes where activo;
$$;

create or replace function public.rec_leer_pedido(p_pedido uuid) returns jsonb
language sql security definer set search_path = '' as $$
  select (select jsonb_build_object('id', id, 'user_id', user_id, 'metodo', metodo, 'estado', estado, 'revision', revision,
            'ref_pasarela_idx', ref_pasarela_idx, 'detalle_cifrado', detalle_cifrado, 'creado_at', creado_at, 'expira_at', expira_at,
            'actualizado_at', actualizado_at)
          from public.recarga_pedidos where id = p_pedido);
$$;

create or replace function public.rec_leer_recientes(p_user uuid, p_desde timestamptz, p_limit int) returns jsonb
language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'metodo', metodo, 'estado', estado, 'creado_at', creado_at, 'expira_at', expira_at,
    'idem_idx', idem_idx, 'detalle_cifrado', detalle_cifrado) order by creado_at desc), '[]'::jsonb)
  from (select * from public.recarga_pedidos where user_id = p_user and creado_at >= p_desde
        order by creado_at desc limit least(greatest(p_limit, 1), 300)) t;
$$;

create or replace function public.rec_pedidos_por_estado(p_estado text, p_limit int) returns jsonb
language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'user_id', user_id, 'metodo', metodo, 'estado', estado, 'creado_at', creado_at,
    'expira_at', expira_at, 'detalle_cifrado', detalle_cifrado) order by creado_at), '[]'::jsonb)
  from (select * from public.recarga_pedidos where estado = p_estado order by creado_at limit least(greatest(p_limit, 1), 200)) t;
$$;

/* Pedidos que la conciliación debe revisar: de pasarela pendientes/expirados/fallidos (pago perdido) y pagados recientes de cualquier
   método (reembolso o contracargo no avisado, asiento ausente). Primero los pendientes. */
create or replace function public.rec_pedidos_para_conciliar(p_desde timestamptz, p_desde_pagados timestamptz, p_limit int) returns jsonb
language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'user_id', user_id, 'metodo', metodo, 'estado', estado, 'detalle_cifrado', detalle_cifrado)
    order by (estado = 'pagado'), creado_at desc), '[]'::jsonb)
  from (select * from public.recarga_pedidos
         where (metodo in ('stripe', 'paypal', 'simulada') and estado in ('pendiente', 'expirado', 'fallido') and creado_at >= p_desde)
            or (estado = 'pagado' and creado_at >= p_desde_pagados)
         order by (estado = 'pagado'), creado_at desc limit least(greatest(p_limit, 1), 500)) t;
$$;

create or replace function public.rec_asiento_existe(p_user uuid, p_reason text, p_ref_idx text) returns boolean
language sql security definer set search_path = '' as $$
  select exists (select 1 from public.wallet_ledger where user_id = p_user and reason = p_reason and ref_idx = p_ref_idx);
$$;

create or replace function public.rec_tiene_terminos(p_user uuid, p_terminos text) returns boolean
language sql security definer set search_path = '' as $$
  select exists (select 1 from public.terminos_aceptados where user_id = p_user and version = p_terminos);
$$;

/* Horas desde el alta de la cuenta (plpgsql: no valida `auth.users.created_at` al crearla). */
create or replace function public.rec_antiguedad_h(p_user uuid) returns numeric
language plpgsql security definer set search_path = '' as $$
declare h numeric;
begin
  select extract(epoch from (now() - created_at)) / 3600 into h from auth.users where id = p_user;
  return coalesce(h, 0);
end $$;

create or replace function public.rec_evento_existe(p_user uuid, p_evento_idx text) returns boolean
language sql security definer set search_path = '' as $$
  select exists (select 1 from public.recarga_eventos where user_id = p_user and evento_idx = p_evento_idx);
$$;

create or replace function public.rec_tasa_ultima() returns jsonb
language sql security definer set search_path = '' as $$
  select (select jsonb_build_object('tasa_micro', tasa_micro, 'fuente', fuente, 'creada_at', creada_at)
            from public.recarga_tasa order by id desc limit 1);
$$;

-- ── Escrituras ───────────────────────────────────────────────────────────────────────────────────────────────────────────

create or replace function public.rec_aceptar_terminos(p_user uuid, p_terminos text) returns void
language sql security definer set search_path = '' as $$
  insert into public.terminos_aceptados (user_id, version) values (p_user, p_terminos) on conflict do nothing;
$$;

create or replace function public.rec_tasa_guardar(p_tasa_micro bigint, p_fuente text) returns void
language sql security definer set search_path = '' as $$
  insert into public.recarga_tasa (tasa_micro, fuente) values (p_tasa_micro, p_fuente);
$$;

create or replace function public.rec_alerta(p_tipo text, p_pedido uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.recarga_alertas (tipo, pedido_id) values (p_tipo, (select id from public.recarga_pedidos where id = p_pedido));
end $$;

/* Crea el pedido (pendiente). La misma clave de idempotencia devuelve el pedido existente. */
create or replace function public.rec_crear_pedido(p_id uuid, p_user uuid, p_metodo text, p_idem_idx text, p_expira timestamptz, p_detalle_cif text, p_creado timestamptz default now())
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n int; v uuid;
begin
  insert into public.recarga_pedidos (id, user_id, metodo, idem_idx, expira_at, detalle_cifrado, creado_at)
  values (p_id, p_user, p_metodo, p_idem_idx, p_expira, p_detalle_cif, coalesce(p_creado, now())) on conflict (user_id, idem_idx) do nothing;
  get diagnostics n = row_count;
  if n = 1 then return jsonb_build_object('ok', true, 'id', p_id); end if;
  select id into v from public.recarga_pedidos where user_id = p_user and idem_idx = p_idem_idx;
  return jsonb_build_object('replay', true, 'id', v);
end $$;

/* Adjunta al pedido pendiente el enlace de pago y la referencia de la pasarela (todo cifrado; la referencia solo como índice ciego). */
create or replace function public.rec_actualizar_detalle(p_pedido uuid, p_user uuid, p_detalle_cif text, p_ref_idx text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update public.recarga_pedidos set detalle_cifrado = p_detalle_cif, ref_pasarela_idx = coalesce(p_ref_idx, ref_pasarela_idx), actualizado_at = now()
   where id = p_pedido and user_id = p_user and estado = 'pendiente';
  get diagnostics n = row_count;
  return n = 1;
end $$;

/* Cambio de estado sin movimiento de Anclas (expira, falla, rechaza, reembolso/contracargo de un pedido que nunca se acreditó). */
create or replace function public.rec_cambiar_estado(p_pedido uuid, p_a text, p_estados jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update public.recarga_pedidos set estado = p_a, actualizado_at = now()
   where id = p_pedido and estado in (select jsonb_array_elements_text(p_estados));
  get diagnostics n = row_count;
  return n = 1;
end $$;

create or replace function public.rec_marcar_revision(p_pedido uuid, p_tipo text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.recarga_pedidos set revision = true, actualizado_at = now() where id = p_pedido;
  perform public.rec_alerta(p_tipo, p_pedido);
end $$;

/* Caduca los pedidos pendientes o por verificar cuya vigencia terminó. */
create or replace function public.rec_expirar(p_ahora timestamptz) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update public.recarga_pedidos set estado = 'expirado', actualizado_at = now()
   where estado in ('pendiente', 'por_verificar') and expira_at <= p_ahora;
  get diagnostics n = row_count;
  return n;
end $$;

/* El usuario envía la referencia bancaria (pedido en bolívares): pasa a por_verificar. La referencia es única en toda la base
   mientras el pedido esté vivo. {"ok":true} | {"error":"estado_invalido"|"referencia_duplicada"|"not_found"} */
create or replace function public.rec_ves_enviar_ref(p_pedido uuid, p_user uuid, p_ref_idx text, p_detalle_cif text, p_expira timestamptz, p_estados jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ped public.recarga_pedidos;
begin
  select * into ped from public.recarga_pedidos where id = p_pedido and user_id = p_user for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if ped.metodo not in ('pago_movil', 'transferencia') or not (ped.estado = any (array(select jsonb_array_elements_text(p_estados)))) then
    return jsonb_build_object('error', 'estado_invalido', 'estado', ped.estado);
  end if;
  begin
    update public.recarga_pedidos set estado = 'por_verificar', ref_banco_idx = p_ref_idx, detalle_cifrado = p_detalle_cif,
      expira_at = p_expira, actualizado_at = now() where id = p_pedido;
  exception when unique_violation then
    return jsonb_build_object('error', 'referencia_duplicada');
  end;
  return jsonb_build_object('ok', true);
end $$;

/* ACREDITA un pedido (una sola vez): bloquea el pedido y el monedero, comprueba la versión esperada (compare-and-swap), inserta el
   asiento del libro (origen 'compra') y pasa el pedido a pagado, todo en una transacción. p_estados = estados desde los que se acepta.
   {"ok":true} | {"ya":true} | {"conflicto":true} | {"estado_invalido":"<estado>"} | {"error":"not_found"|"asiento_repetido"} */
create or replace function public.rec_pagar(p_pedido uuid, p_estados jsonb, p_version int, p_saldo_cif text, p_asiento jsonb, p_pago_idx text, p_detalle_cif text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ped public.recarga_pedidos;
begin
  select * into ped from public.recarga_pedidos where id = p_pedido for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if ped.estado = 'pagado' then return jsonb_build_object('ya', true); end if;
  if not (ped.estado = any (array(select jsonb_array_elements_text(p_estados)))) then
    return jsonb_build_object('estado_invalido', ped.estado);
  end if;
  if not public.art_bloquear(ped.user_id, p_version) then return jsonb_build_object('conflicto', true); end if;
  if public.art_asientos_repetidos(ped.user_id, jsonb_build_array(p_asiento)) then return jsonb_build_object('error', 'asiento_repetido'); end if;
  if not public.art_cas(ped.user_id, p_version, p_saldo_cif) then raise exception 'conflicto de versión' using errcode = '40001'; end if;
  perform public.art_insertar_asientos(ped.user_id, jsonb_build_array(p_asiento));
  update public.recarga_pedidos set estado = 'pagado', pago_idx = coalesce(p_pago_idx, pago_idx), detalle_cifrado = p_detalle_cif, actualizado_at = now()
   where id = p_pedido;
  return jsonb_build_object('ok', true);
end $$;

/* REVIERTE un pedido pagado (reembolso o contracargo): asiento negativo (el saldo puede quedar negativo = deuda), estado nuevo.
   {"ok":true} | {"ya":true} | {"conflicto":true} | {"estado_invalido":"<estado>"} | {"error":"not_found"|"asiento_repetido"} */
create or replace function public.rec_revertir(p_pedido uuid, p_nuevo_estado text, p_version int, p_saldo_cif text, p_asiento jsonb, p_detalle_cif text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ped public.recarga_pedidos;
begin
  if p_nuevo_estado not in ('reembolsado', 'contracargo') then return jsonb_build_object('error', 'invalid_request'); end if;
  select * into ped from public.recarga_pedidos where id = p_pedido for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if ped.estado = p_nuevo_estado then return jsonb_build_object('ya', true); end if;
  if ped.estado <> 'pagado' then return jsonb_build_object('estado_invalido', ped.estado); end if;
  if not public.art_bloquear(ped.user_id, p_version) then return jsonb_build_object('conflicto', true); end if;
  if public.art_asientos_repetidos(ped.user_id, jsonb_build_array(p_asiento)) then return jsonb_build_object('error', 'asiento_repetido'); end if;
  if not public.art_cas(ped.user_id, p_version, p_saldo_cif) then raise exception 'conflicto de versión' using errcode = '40001'; end if;
  perform public.art_insertar_asientos(ped.user_id, jsonb_build_array(p_asiento));
  update public.recarga_pedidos set estado = p_nuevo_estado, detalle_cifrado = p_detalle_cif, actualizado_at = now() where id = p_pedido;
  return jsonb_build_object('ok', true);
end $$;

/* Registra un evento de la pasarela ya procesado (deduplicación). false = ya estaba. */
create or replace function public.rec_registrar_evento(p_pedido uuid, p_user uuid, p_tipo text, p_evento_idx text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.recarga_eventos (user_id, pedido_id, tipo, evento_idx) values (p_user, p_pedido, p_tipo, p_evento_idx)
  on conflict (user_id, evento_idx) do nothing;
  get diagnostics n = row_count;
  return n = 1;
end $$;

-- Permisos: solo service_role ejecuta.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as firma from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'rec\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.firma);
    execute format('grant execute on function %s to service_role', f.firma);
  end loop;
end $$;
