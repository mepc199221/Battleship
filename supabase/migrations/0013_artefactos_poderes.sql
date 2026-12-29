-- 0013_artefactos_poderes: Fase 2 del marketplace. Poderes elementales y Escudo para el modo historia. ADITIVA e idempotente.
-- (docs/artefactos/CONTRATO.md «Fase 2», docs/artefactos/BALANCE_FASE2.md)
--
--   * Solo AÑADE filas al catálogo (`on conflict (id) do nothing`: no altera filas ni precios existentes, ni los que se hayan
--     cambiado a mano en producción).
--   * Endurece `historia_iniciar` (misma firma y comportamiento para el equipo de la Fase 1): Escudo y poderes elementales
--     admiten 1 unidad por ruta, como máximo 2 de ellos distintos y 4 unidades en total. Es defensa en profundidad: el servidor ya
--     valida lo mismo antes de llamar. Los permisos se reaplican al final.
--   * Sin tablas nuevas: RLS y permisos de las existentes no cambian (ningún cliente lee ni escribe nada; solo service_role).

insert into public.item_catalog (id, kind, rarity, price, modes, permanent, max_stock, slots, sort) values
  ('poder_fuego', 'poder', 'rara', 400, '{historia}', false, 10, '{}', 10),
  ('poder_hielo', 'poder', 'rara', 400, '{historia}', false, 10, '{}', 11),
  ('poder_rayo', 'poder', 'epica', 900, '{historia}', false, 5, '{}', 12),
  ('poder_corrosion', 'poder', 'rara', 400, '{historia}', false, 10, '{}', 13),
  ('escudo', 'consumible', 'rara', 250, '{historia}', false, 5, '{}', 16)
on conflict (id) do nothing;

create or replace function public.historia_iniciar(p_run uuid, p_user uuid, p_country text, p_level int, p_seed bigint, p_started timestamptz, p_equipo jsonb, p_ref_idx text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare l jsonb; c public.item_catalog; q int; total int := 0; poderes int := 0;
begin
  for l in select * from jsonb_array_elements(coalesce(p_equipo, '[]'::jsonb)) loop
    select * into c from public.item_catalog where id = l ->> 'item_id';
    q := (l ->> 'qty')::int;
    if not found or c.kind not in ('consumible', 'poder') or not ('historia' = any (c.modes)) or q is null or q < 1 or q > 2 then
      return jsonb_build_object('error', 'loadout_invalid');
    end if;
    total := total + q;
    if c.kind = 'poder' or c.id = 'escudo' then
      poderes := poderes + 1;
      if q > 1 then return jsonb_build_object('error', 'loadout_invalid'); end if;
    end if;
  end loop;
  if total > 4 or poderes > 2 then return jsonb_build_object('error', 'loadout_invalid'); end if;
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

revoke all on function public.historia_iniciar(uuid, uuid, text, int, bigint, timestamptz, jsonb, text) from public, anon, authenticated;
grant execute on function public.historia_iniciar(uuid, uuid, text, int, bigint, timestamptz, jsonb, text) to service_role;
