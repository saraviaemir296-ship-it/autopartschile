-- 20261218e: semáforo del sistema para el Dashboard del panel (/admin/index.html). SV-0336.
-- Solo lectura y solo para administradores. Devuelve conteos y estados; ningún dato de clientes ni credenciales.
-- El Dashboard funciona sin esta función (muestra "falta aplicar 20261218e"); con ella agrega el semáforo.
-- Reversión: drop function public.dashboard_sistema();

create or replace function public.dashboard_sistema()
returns jsonb language plpgsql stable security definer set search_path = public, cron as $$
declare res jsonb;
begin
  if not public.is_admin() then raise exception 'no autorizado'; end if;

  select jsonb_build_object(
    'generado', now(),
    -- Tareas automáticas (pg_cron): nombre, si está prendida y cómo terminó su última ejecución.
    'automaticas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'nombre', j.jobname, 'activa', j.active, 'horario', j.schedule,
               'ultima', d.start_time, 'estado', d.status) order by j.active desc, j.jobname)
        from cron.job j
        left join lateral (select start_time, status from cron.job_run_details r
                            where r.jobid = j.jobid order by start_time desc limit 1) d on true), '[]'::jsonb),
    -- Último pedido web y pedidos de los últimos 30 días por estado.
    'pedidos', jsonb_build_object(
      'ultimo', (select max(created_at) from orders),
      'd30_creados', (select count(*) from orders where created_at > now() - interval '30 days'),
      'd30_completados', (select count(*) from orders where created_at > now() - interval '30 days' and status = 'completed'),
      'd30_cancelados', (select count(*) from orders where created_at > now() - interval '30 days' and status = 'cancelled'),
      'pendientes', (select count(*) from orders where status = 'pending')),
    -- Mercado Libre: si hay cuenta conectada (sin exponer el token) y el último error de búsqueda de precios.
    'mercadolibre', jsonb_build_object(
      'conectada', exists (select 1 from meli_account where id = 1 and access_token is not null),
      'token_vence', (select expires_at from meli_account where id = 1),
      'preguntas_sin_responder', (select count(*) from meli_questions where status = 'UNANSWERED'),
      'ultimo_error_precios', (select jsonb_build_object('cuando', created_at, 'error', left(error, 160))
                                 from agente_tareas where agente = 'precio_mercado' and coalesce(error, '') <> ''
                                 order by created_at desc limit 1)),
    -- Cola de aprobaciones por agente.
    'aprobaciones', coalesce((
      select jsonb_agg(jsonb_build_object('agente', agente, 'accion', accion, 'n', n) order by n desc)
        from (select agente, accion, count(*) n from agente_tareas
               where requiere_aprobacion and estado_aprobacion = 'pendiente' group by 1, 2) x), '[]'::jsonb)
  ) into res;
  return res;
end $$;

revoke execute on function public.dashboard_sistema() from public, anon;
grant execute on function public.dashboard_sistema() to authenticated, service_role;
