-- 0012_artefactos: Anclas (moneda virtual), libro, catálogo, inventario, equipo y equipo de historia. Aditiva e idempotente.
-- (docs/artefactos/PROPUESTA.md, openspec/changes/artefactos-marketplace/; regla de datos sensibles: docs/seguridad/REGLAS_DATOS_SENSIBLES.md)
--
-- Seguridad:
--   * TODAS las tablas tienen RLS activo y NO tienen ninguna política ni privilegio para anon/authenticated: ningún cliente lee ni
--     escribe directamente (ni siquiera lo suyo). Solo el servidor (service_role) mediante estas funciones; la API descifra y
--     entrega al dueño lo que le toca.
--   * El saldo NO está en claro: `wallets.saldo_cifrado` es un paquete AES-256-GCM por usuario (lo cifra el servidor; la base no
--     tiene claves). Contiene el saldo y los contadores diarios (ganado hoy, racha...). `wallets.version` (entero en claro) es el
--     control optimista: toda escritura es `UPDATE ... WHERE user_id = p_user AND version = p_esperada` (compare-and-swap) dentro
--     de la misma transacción que el asiento del libro y el inventario; 0 filas = el servidor relee y reintenta. Así no hay doble
--     gasto sin que la base conozca ningún saldo.
--   * El libro (`wallet_ledger`) guarda importe y saldo posterior CIFRADOS y la referencia solo como índice ciego (HMAC) único por
--     (usuario, motivo, referencia): idempotencia sin ids en claro. Es inmutable (trigger), salvo la cascada por borrado de cuenta.
--   * `origen` del asiento previsto para la Fase 4 (compra con dinero real): 'ganada','compra','regalo','reembolso','ajuste','gasto'.
--   * Funciones SECURITY DEFINER con search_path vacío; execute solo para service_role.

create table if not exists public.item_catalog (
  id text primary key check (id ~ '^[a-z0-9_]{1,40}$'),
  kind text not null check (kind in ('cosmetico', 'poder', 'consumible', 'defensivo')),
  rarity text not null check (rarity in ('comun', 'rara', 'epica', 'legendaria')),
  price int not null check (price > 0),
  modes text[] not null,
  permanent boolean not null,
  max_stock int not null check (max_stock >= 1),
  slots text[] not null default '{}',
  active boolean not null default true,
  available_from timestamptz,
  available_until timestamptz,
  sort int not null default 0,
  check (not permanent or max_stock = 1)
);

create table if not exists public.wallets (
  user_id uuid primary key references auth.users (id) on delete cascade,
  version int not null default 1 check (version >= 1),
  saldo_cifrado text not null check (char_length(saldo_cifrado) between 20 and 2000),
  updated_at timestamptz not null default now()
);

create table if not exists public.wallet_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  origen text not null check (origen in ('ganada', 'compra', 'regalo', 'reembolso', 'ajuste', 'gasto')),
  reason text not null check (reason ~ '^[a-z_]{1,40}$'),
  ref_idx text not null check (char_length(ref_idx) between 16 and 128),
  importe_cifrado text not null check (char_length(importe_cifrado) between 20 and 2000),
  saldo_cifrado text not null check (char_length(saldo_cifrado) between 20 and 2000),
  created_at timestamptz not null default now(),
  unique (user_id, reason, ref_idx)
);
create index if not exists wallet_ledger_user_idx on public.wallet_ledger (user_id, id desc);

create table if not exists public.inventory (
  user_id uuid not null references auth.users (id) on delete cascade,
  item_id text not null references public.item_catalog (id),
  qty int not null check (qty >= 0),
  acquired_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

create table if not exists public.inventory_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  item_id text not null references public.item_catalog (id),
  delta int not null check (delta <> 0),
  reason text not null check (reason in ('compra', 'historia_inicio', 'historia_devolucion')),
  ref_idx text not null check (char_length(ref_idx) between 16 and 128),
  created_at timestamptz not null default now(),
  unique (user_id, item_id, reason, ref_idx)
);

create table if not exists public.equipment (
  user_id uuid not null references auth.users (id) on delete cascade,
  slot text not null check (slot in ('casco', 'estela', 'hundimiento')),
  item_id text not null references public.item_catalog (id),
  primary key (user_id, slot)
);

create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  item_id text not null references public.item_catalog (id),
  qty int not null check (qty between 1 and 99),
  idem_idx text not null check (char_length(idem_idx) between 16 and 128),
  detalle_cifrado text not null check (char_length(detalle_cifrado) between 20 and 2000),
  created_at timestamptz not null default now(),
  unique (user_id, idem_idx)
);
create index if not exists purchases_user_idx on public.purchases (user_id, created_at desc);

create table if not exists public.daily_claims (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);

create table if not exists public.story_run_items (
  run_id uuid not null references public.story_runs (id) on delete cascade,
  item_id text not null references public.item_catalog (id),
  user_id uuid not null references auth.users (id) on delete cascade,
  qty_declared int not null check (qty_declared between 1 and 2),
  qty_used int not null default 0 check (qty_used >= 0),
  ref_idx text not null check (char_length(ref_idx) between 16 and 128),
  devuelto boolean not null default false,
  primary key (run_id, item_id)
);

alter table public.item_catalog enable row level security;
alter table public.wallets enable row level security;
alter table public.wallet_ledger enable row level security;
alter table public.inventory enable row level security;
alter table public.inventory_log enable row level security;
alter table public.equipment enable row level security;
alter table public.purchases enable row level security;
alter table public.daily_claims enable row level security;
alter table public.story_run_items enable row level security;

revoke all on public.item_catalog, public.wallets, public.wallet_ledger, public.inventory, public.inventory_log,
  public.equipment, public.purchases, public.daily_claims, public.story_run_items from public, anon, authenticated;
revoke all on sequence public.wallet_ledger_id_seq, public.inventory_log_id_seq from public, anon, authenticated;

-- Libro inmutable: ni update ni delete, también para service_role. Única excepción: la cascada por borrado de la cuenta
-- (en ese momento el usuario ya no existe en auth.users).
create or replace function public.art_libro_inmutable() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from auth.users where id = old.user_id) then
    return old;
  end if;
  raise exception 'el libro de Anclas es inmutable' using errcode = '42501';
end $$;
revoke all on function public.art_libro_inmutable() from public, anon, authenticated;
drop trigger if exists wallet_ledger_inmutable on public.wallet_ledger;
create trigger wallet_ledger_inmutable before update or delete on public.wallet_ledger
  for each row execute function public.art_libro_inmutable();
-- Tampoco se puede vaciar de golpe (TRUNCATE no dispara los triggers por fila).
create or replace function public.art_libro_sin_truncate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'el libro de Anclas es inmutable' using errcode = '42501';
end $$;
revoke all on function public.art_libro_sin_truncate() from public, anon, authenticated;
drop trigger if exists wallet_ledger_sin_truncate on public.wallet_ledger;
create trigger wallet_ledger_sin_truncate before truncate on public.wallet_ledger
  for each statement execute function public.art_libro_sin_truncate();

-- Semilla del catálogo de la Fase 1 (cosméticos y consumibles Reparación y Radio). Los precios son datos: se cambian aquí.
insert into public.item_catalog (id, kind, rarity, price, modes, permanent, max_stock, slots, sort) values
  ('pint_carbon', 'cosmetico', 'comun', 150, '{historia,cpu,online}', true, 1, '{casco}', 1),
  ('pint_coral', 'cosmetico', 'comun', 150, '{historia,cpu,online}', true, 1, '{casco}', 2),
  ('camu_niebla', 'cosmetico', 'rara', 600, '{historia,cpu,online}', true, 1, '{casco}', 3),
  ('camu_arrecife', 'cosmetico', 'rara', 600, '{historia,cpu,online}', true, 1, '{casco}', 4),
  ('estela_dorada', 'cosmetico', 'rara', 500, '{historia,cpu}', true, 1, '{estela}', 5),
  ('estela_aurora', 'cosmetico', 'epica', 1500, '{historia,cpu}', true, 1, '{estela}', 6),
  ('hund_geiser', 'cosmetico', 'rara', 600, '{historia,cpu,online}', true, 1, '{hundimiento}', 7),
  ('hund_fuegos', 'cosmetico', 'epica', 1500, '{historia,cpu,online}', true, 1, '{hundimiento}', 8),
  ('estilo_fantasma', 'cosmetico', 'legendaria', 4000, '{historia,cpu,online}', true, 1, '{casco,estela,hundimiento}', 9),
  ('reparacion', 'consumible', 'comun', 120, '{historia}', false, 10, '{}', 14),
  ('radio', 'consumible', 'comun', 200, '{historia}', false, 10, '{}', 15)
on conflict (id) do update set kind = excluded.kind, rarity = excluded.rarity, price = excluded.price, modes = excluded.modes,
  permanent = excluded.permanent, max_stock = excluded.max_stock, slots = excluded.slots, sort = excluded.sort;

-- ── Lecturas (el servidor descifra) ──────────────────────────────────────────────────────────────────────────────────────

create or replace function public.art_leer_monedero(p_user uuid) returns jsonb
language sql security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('version', version, 'saldo_cifrado', saldo_cifrado) from public.wallets where user_id = p_user),
                  jsonb_build_object('version', 0, 'saldo_cifrado', null));
$$;

create or replace function public.art_leer_catalogo() returns jsonb
language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'kind', kind, 'rarity', rarity, 'price', price, 'modes', to_jsonb(modes), 'permanent', permanent,
    'max_stock', max_stock, 'slots', to_jsonb(slots), 'active', active and (available_from is null or available_from <= now())
      and (available_until is null or available_until > now())) order by sort, id), '[]'::jsonb)
  from public.item_catalog;
$$;

create or replace function public.art_leer_inventario(p_user uuid) returns jsonb
language sql security definer set search_path = '' as $$
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('item_id', item_id, 'qty', qty) order by item_id) from public.inventory where user_id = p_user and qty > 0), '[]'::jsonb),
    'equipment', coalesce((select jsonb_object_agg(slot, item_id) from public.equipment where user_id = p_user), '{}'::jsonb));
$$;

create or replace function public.art_leer_historial(p_user uuid, p_antes bigint, p_limit int) returns jsonb
language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'origen', origen, 'reason', reason, 'importe_cifrado', importe_cifrado,
    'saldo_cifrado', saldo_cifrado, 'created_at', created_at) order by id desc), '[]'::jsonb)
  from (select * from public.wallet_ledger where user_id = p_user and (p_antes is null or id < p_antes)
        order by id desc limit least(greatest(p_limit, 1), 50)) t;
$$;

create or replace function public.art_leer_compra(p_user uuid, p_idem_idx text) returns jsonb
language sql security definer set search_path = '' as $$
  select (select jsonb_build_object('item_id', item_id, 'qty', qty, 'detalle_cifrado', detalle_cifrado)
            from public.purchases where user_id = p_user and idem_idx = p_idem_idx);
$$;

create or replace function public.art_contar_compras(p_user uuid, p_desde timestamptz) returns int
language sql security definer set search_path = '' as $$
  select count(*)::int from public.purchases where user_id = p_user and created_at >= p_desde;
$$;

-- ── Escrituras atómicas con control optimista ────────────────────────────────────────────────────────────────────────────

/* Bloquea la fila del monedero y comprueba la versión esperada (0 = aún no existe: se reserva con un insert que el CAS completa).
   Devuelve false si otra operación cambió el monedero (el servidor relee y reintenta). */
create or replace function public.art_bloquear(p_user uuid, p_version int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  if p_version = 0 then
    -- Aún sin monedero: el primer asiento lo crea. Si otro lo creó antes, el insert falla en `art_cas` (conflicto).
    return not exists (select 1 from public.wallets where user_id = p_user);
  end if;
  select version into v from public.wallets where user_id = p_user for update;
  return v is not null and v = p_version;
end $$;

/* Compare-and-swap: UPDATE ... WHERE user_id = p AND version = esperada. Con p_version = 0 crea la fila (conflicto si ya existe). */
create or replace function public.art_cas(p_user uuid, p_version int, p_saldo_cif text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if p_version = 0 then
    insert into public.wallets (user_id, version, saldo_cifrado) values (p_user, 1, p_saldo_cif) on conflict (user_id) do nothing;
    get diagnostics n = row_count;
  else
    update public.wallets set saldo_cifrado = p_saldo_cif, version = version + 1, updated_at = now()
     where user_id = p_user and version = p_version;
    get diagnostics n = row_count;
  end if;
  return n = 1;
end $$;

/* ¿Alguno de los asientos ya existe? (idempotencia por referencia ciega) */
create or replace function public.art_asientos_repetidos(p_user uuid, p_asientos jsonb) returns boolean
language sql security definer set search_path = '' as $$
  select exists (select 1 from jsonb_array_elements(coalesce(p_asientos, '[]'::jsonb)) a
                 join public.wallet_ledger l on l.user_id = p_user and l.reason = a ->> 'reason' and l.ref_idx = a ->> 'ref_idx');
$$;

create or replace function public.art_insertar_asientos(p_user uuid, p_asientos jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare a jsonb;
begin
  for a in select * from jsonb_array_elements(coalesce(p_asientos, '[]'::jsonb)) loop
    insert into public.wallet_ledger (user_id, origen, reason, ref_idx, importe_cifrado, saldo_cifrado)
    values (p_user, a ->> 'origen', a ->> 'reason', a ->> 'ref_idx', a ->> 'importe_cifrado', a ->> 'saldo_cifrado');
  end loop;
end $$;

/* Mueve inventario con registro idempotente: un mismo (usuario, artículo, motivo, referencia) solo se aplica una vez.
   Devuelve false si ya estaba aplicado o si un descuento no alcanza (sin cambios). */
create or replace function public.art_mover_inventario(p_user uuid, p_item text, p_delta int, p_reason text, p_ref text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare n int; q int;
begin
  if p_delta = 0 then return false; end if;
  if exists (select 1 from public.inventory_log where user_id = p_user and item_id = p_item and reason = p_reason and ref_idx = p_ref) then
    return false;
  end if;
  if p_delta < 0 then
    select qty into q from public.inventory where user_id = p_user and item_id = p_item for update;
    if q is null or q < -p_delta then return false; end if;
  end if;
  insert into public.inventory (user_id, item_id, qty) values (p_user, p_item, greatest(p_delta, 0))
  on conflict (user_id, item_id) do update set qty = public.inventory.qty + p_delta;
  insert into public.inventory_log (user_id, item_id, delta, reason, ref_idx) values (p_user, p_item, p_delta, p_reason, p_ref);
  return true;
end $$;

/* Compra. Devuelve {"ok":true,...} | {"replay":true,...} | {"conflicto":true} | {"error":"<código estable>"}. El precio y el total los
   calcula el servidor desde este mismo catálogo; aquí se comprueban existencias, límites y la versión del monedero. */
create or replace function public.art_comprar(
  p_user uuid, p_item text, p_qty int, p_version int, p_saldo_cif text, p_asiento jsonb, p_idem_idx text, p_detalle_cif text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.item_catalog;
  tengo int;
  previa public.purchases;
begin
  select * into previa from public.purchases where user_id = p_user and idem_idx = p_idem_idx;
  if found then
    return jsonb_build_object('replay', true, 'item_id', previa.item_id, 'qty', previa.qty);
  end if;
  if p_qty is null or p_qty < 1 or p_qty > 99 then return jsonb_build_object('error', 'invalid_request'); end if;
  select * into c from public.item_catalog where id = p_item;
  if not found then return jsonb_build_object('error', 'item_not_found'); end if;
  if not c.active or (c.available_from is not null and c.available_from > now()) or (c.available_until is not null and c.available_until <= now()) then
    return jsonb_build_object('error', 'item_unavailable');
  end if;
  if not public.art_bloquear(p_user, p_version) then return jsonb_build_object('conflicto', true); end if;
  select qty into tengo from public.inventory where user_id = p_user and item_id = p_item for update;
  tengo := coalesce(tengo, 0);
  if c.permanent and p_qty <> 1 then return jsonb_build_object('error', 'invalid_request'); end if;
  if c.permanent and tengo >= 1 then return jsonb_build_object('error', 'already_owned'); end if;
  if tengo + p_qty > c.max_stock then return jsonb_build_object('error', 'max_stock_reached'); end if;
  if not public.art_cas(p_user, p_version, p_saldo_cif) then return jsonb_build_object('conflicto', true); end if;
  perform public.art_insertar_asientos(p_user, jsonb_build_array(p_asiento));
  perform public.art_mover_inventario(p_user, p_item, p_qty, 'compra', p_idem_idx);
  insert into public.purchases (user_id, item_id, qty, idem_idx, detalle_cifrado) values (p_user, p_item, p_qty, p_idem_idx, p_detalle_cif);
  return jsonb_build_object('ok', true, 'item_id', p_item, 'qty', p_qty, 'owned', tengo + p_qty);
end $$;

/* Acredita (o debita) asientos con un solo CAS. `p_dia` (opcional) marca la bonificación diaria: una vez por día.
   {"ok":true} | {"conflicto":true} | {"duplicado":true} */
create or replace function public.art_acreditar(p_user uuid, p_version int, p_saldo_cif text, p_asientos jsonb, p_dia date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.art_bloquear(p_user, p_version) then return jsonb_build_object('conflicto', true); end if;
  if public.art_asientos_repetidos(p_user, p_asientos) then return jsonb_build_object('duplicado', true); end if;
  if p_dia is not null then
    insert into public.daily_claims (user_id, day) values (p_user, p_dia) on conflict do nothing;
    get diagnostics n = row_count;
    if n = 0 then return jsonb_build_object('duplicado', true); end if;
  end if;
  if not public.art_cas(p_user, p_version, p_saldo_cif) then raise exception 'conflicto de versión' using errcode = '40001'; end if;
  perform public.art_insertar_asientos(p_user, p_asientos);
  return jsonb_build_object('ok', true);
end $$;

/* Equipa (o desequipa con p_item null) una ranura. Un cosmético multirranura ocupa todas las suyas.
   {"ok":true} | {"error":"item_not_found"|"not_owned"|"slot_mismatch"} */
create or replace function public.art_equipar(p_user uuid, p_slot text, p_item text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.item_catalog; s text; tengo int;
begin
  if p_slot not in ('casco', 'estela', 'hundimiento') then return jsonb_build_object('error', 'invalid_request'); end if;
  if p_item is null then
    delete from public.equipment where user_id = p_user and slot = p_slot;
    return jsonb_build_object('ok', true);
  end if;
  select * into c from public.item_catalog where id = p_item;
  if not found then return jsonb_build_object('error', 'item_not_found'); end if;
  select qty into tengo from public.inventory where user_id = p_user and item_id = p_item;
  if coalesce(tengo, 0) < 1 then return jsonb_build_object('error', 'not_owned'); end if;
  if c.kind <> 'cosmetico' or not (p_slot = any (c.slots)) then return jsonb_build_object('error', 'slot_mismatch'); end if;
  foreach s in array c.slots loop
    insert into public.equipment (user_id, slot, item_id) values (p_user, s, p_item)
    on conflict (user_id, slot) do update set item_id = excluded.item_id;
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- ── Historia: equipo al iniciar, cierre con premio y devolución ──────────────────────────────────────────────────────────

/* Crea la partida y descuenta el equipo declarado en UNA transacción (si el índice único de partida en curso choca, se revierte
   todo: 23505). p_equipo = [{"item_id","qty"}]; p_ref_idx = índice ciego de la partida (el servidor lo calcula).
   {"ok":true} | {"error":"not_owned"|"loadout_invalid"} */
create or replace function public.historia_iniciar(p_run uuid, p_user uuid, p_country text, p_level int, p_seed bigint, p_started timestamptz, p_equipo jsonb, p_ref_idx text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare l jsonb; c public.item_catalog; q int;
begin
  for l in select * from jsonb_array_elements(coalesce(p_equipo, '[]'::jsonb)) loop
    select * into c from public.item_catalog where id = l ->> 'item_id';
    q := (l ->> 'qty')::int;
    if not found or c.kind not in ('consumible', 'poder') or not ('historia' = any (c.modes)) or q is null or q < 1 or q > 2 then
      return jsonb_build_object('error', 'loadout_invalid');
    end if;
  end loop;
  insert into public.story_runs (id, user_id, country, level, seed, started_at) values (p_run, p_user, p_country, p_level, p_seed, p_started);
  for l in select * from jsonb_array_elements(coalesce(p_equipo, '[]'::jsonb)) loop
    q := (l ->> 'qty')::int;
    if not public.art_mover_inventario(p_user, l ->> 'item_id', -q, 'historia_inicio', p_ref_idx) then
      raise exception 'equipo no disponible' using errcode = 'P0002'; -- revierte la partida
    end if;
    insert into public.story_run_items (run_id, item_id, user_id, qty_declared, ref_idx) values (p_run, l ->> 'item_id', p_user, q, p_ref_idx);
  end loop;
  return jsonb_build_object('ok', true);
exception when sqlstate 'P0002' then
  return jsonb_build_object('error', 'not_owned');
end $$;

/* Devuelve (una sola vez) lo declarado y no usado de una partida. Devuelve {item: cantidad}. */
create or replace function public.art_devolver_run(p_run uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare f public.story_run_items; r jsonb := '{}'::jsonb; n int;
begin
  for f in select * from public.story_run_items where run_id = p_run and not devuelto for update loop
    n := f.qty_declared - f.qty_used;
    if n > 0 and public.art_mover_inventario(f.user_id, f.item_id, n, 'historia_devolucion', f.ref_idx) then
      r := r || jsonb_build_object(f.item_id, n);
    end if;
    update public.story_run_items set devuelto = true where run_id = f.run_id and item_id = f.item_id;
  end loop;
  return r;
end $$;

/* Cierra la partida con premio y devolución atómicos. Con p_asientos no vacío se aplica el CAS del monedero ANTES de cerrar: si la
   versión cambió devuelve {"conflicto":true} y la partida sigue en curso (el servidor relee y reintenta).
   p_usados = {"radio": n, "reparacion": n} según la reejecución del servidor; p_devolver=false (trampa) no devuelve nada.
   null = partida inexistente/ajena/cerrada; si no, {"progreso":..., "devueltos": {...}}. */
create or replace function public.historia_registrar_fin_v2(
  p_run uuid, p_user uuid, p_status text, p_score int, p_hull int, p_shots int, p_hits int, p_duration_ms int, p_stars int,
  p_usados jsonb, p_devolver boolean, p_version int, p_saldo_cif text, p_asientos jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; cierre jsonb; f public.story_run_items; u int;
begin
  perform 1 from public.story_runs where id = p_run and user_id = p_user and status = 'en_curso' for update;
  if not found then return null; end if;
  if jsonb_array_length(coalesce(p_asientos, '[]'::jsonb)) > 0 then
    if not public.art_bloquear(p_user, p_version) then return jsonb_build_object('conflicto', true); end if;
    if public.art_asientos_repetidos(p_user, p_asientos) then return jsonb_build_object('conflicto', true); end if;
    if not public.art_cas(p_user, p_version, p_saldo_cif) then raise exception 'conflicto de versión' using errcode = '40001'; end if;
    perform public.art_insertar_asientos(p_user, p_asientos);
  end if;
  cierre := public.historia_registrar_fin(p_run, p_user, p_status, p_score, p_hull, p_shots, p_hits, p_duration_ms, p_stars);
  if cierre is null then raise exception 'partida no abierta' using errcode = '40001'; end if;
  for f in select * from public.story_run_items where run_id = p_run for update loop
    u := least(f.qty_declared, greatest(coalesce((p_usados ->> f.item_id)::int, 0), 0));
    if not p_devolver then u := f.qty_declared; end if;
    update public.story_run_items set qty_used = u where run_id = f.run_id and item_id = f.item_id;
  end loop;
  r := case when p_devolver then public.art_devolver_run(p_run) else '{}'::jsonb end;
  if not p_devolver then update public.story_run_items set devuelto = true where run_id = p_run; end if;
  return cierre || jsonb_build_object('devueltos', r);
end $$;

/* Pasa a `invalida` la partida en curso del usuario (si hay) y devuelve lo declarado: no hay usos verificados, se devuelve todo. */
create or replace function public.historia_invalidar_devolviendo(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare rid uuid; r jsonb := '{}'::jsonb;
begin
  select id into rid from public.story_runs where user_id = p_user and status = 'en_curso' for update;
  if rid is null then return r; end if;
  update public.story_runs set status = 'invalida', finished_at = now() where id = rid;
  return public.art_devolver_run(rid);
end $$;

create or replace function public.historia_equipo_run(p_run uuid) returns jsonb
language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('item_id', item_id, 'qty', qty_declared) order by item_id), '[]'::jsonb)
    from public.story_run_items where run_id = p_run;
$$;

-- Permisos: solo service_role ejecuta.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as firma from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'art\_%' or p.proname in ('historia_iniciar', 'historia_registrar_fin_v2', 'historia_invalidar_devolviendo', 'historia_equipo_run'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.firma);
    execute format('grant execute on function %s to service_role', f.firma);
  end loop;
end $$;
