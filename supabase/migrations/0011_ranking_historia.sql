-- 0011_ranking_historia: ranking GLOBAL del modo historia (puntos totales de campaña). Aditiva e idempotente.
--
-- Una sola consulta agregada en el servidor de base de datos (no se trae todo el progreso a la función):
--   puntos_totales = suma de best_score de los países conquistados (cada fila de story_progress es un país conquistado;
--   las derrotas y rutas sin conquistar nunca llegan a story_progress). Solo aparecen jugadores con >= 1 conquista.
--   Orden: puntos desc, conquistados desc, conquista más reciente asc (quien llegó antes), nickname. `rank` = posición.
--
-- Seguridad: SECURITY DEFINER con search_path vacío; solo service_role puede ejecutarla (la API la llama con la service
-- role). Devuelve solo nickname público y agregados: nunca user_id. `is_me` y `me` se resuelven aquí con p_user.
-- story_progress mantiene su RLS (el usuario solo lee lo suyo); esta función no abre nada a clientes.

create or replace function public.historia_ranking(p_user uuid, p_limit int default 20)
returns jsonb
language sql stable security definer set search_path = '' as $$
  with agg as (
    select sp.user_id,
           sum(sp.best_score)::bigint as puntos_totales,
           sum(sp.stars)::bigint as estrellas_totales,
           count(*)::int as conquistados,
           max(sp.conquered_at) as ultima
      from public.story_progress sp
     group by sp.user_id
  ), ord as (
    select a.*, p.nickname,
           row_number() over (order by a.puntos_totales desc, a.conquistados desc, a.ultima asc, p.nickname asc)::int as rank
      from agg a
      join public.profiles p on p.id = a.user_id
  )
  select jsonb_build_object(
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
        'rank', o.rank, 'nickname', o.nickname, 'puntos_totales', o.puntos_totales,
        'estrellas_totales', o.estrellas_totales, 'conquistados', o.conquistados, 'is_me', o.user_id = p_user
      ) order by o.rank)
      from ord o where o.rank <= greatest(1, least(coalesce(p_limit, 20), 100))
    ), '[]'::jsonb),
    'me', (
      select jsonb_build_object('rank', o.rank, 'puntos_totales', o.puntos_totales,
                                'estrellas_totales', o.estrellas_totales, 'conquistados', o.conquistados)
      from ord o where o.user_id = p_user
    ),
    'total_jugadores', (select count(*)::int from ord)
  );
$$;

revoke all on function public.historia_ranking(uuid, int) from public, anon, authenticated;
grant execute on function public.historia_ranking(uuid, int) to service_role;
