-- 29-nov-2026 · "Activa todo". Aplicado directo en la base (execute_sql); este archivo documenta.

-- 1) Interruptor del agente de clientes en grupos (solo administrador cambia; staff lee).
create or replace function public.grupos_config(p_auto boolean default null, p_max int default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_auto boolean; v_max int;
begin
  if not is_staff() then raise exception 'sin permiso'; end if;
  if (p_auto is not null or p_max is not null) and not is_admin() then raise exception 'solo el administrador cambia el modo'; end if;
  if p_auto is not null then
    insert into crm_settings(key, value, updated_at) values ('grupos_pedidos_auto', to_jsonb(p_auto), now())
    on conflict (key) do update set value = excluded.value, updated_at = now();
  end if;
  if p_max is not null then
    if p_max < 1 or p_max > 40 then raise exception 'el máximo diario va de 1 a 40'; end if;
    insert into crm_settings(key, value, updated_at) values ('grupos_comentarios_max_dia', to_jsonb(p_max), now())
    on conflict (key) do update set value = excluded.value, updated_at = now();
  end if;
  select coalesce((value #>> '{}')::boolean, false) into v_auto from crm_settings where key = 'grupos_pedidos_auto';
  select coalesce((value #>> '{}')::int, 20) into v_max from crm_settings where key = 'grupos_comentarios_max_dia';
  return jsonb_build_object('auto', coalesce(v_auto, false), 'max_dia', coalesce(v_max, 20));
end $$;
revoke all on function public.grupos_config(boolean, int) from public, anon;
grant execute on function public.grupos_config(boolean, int) to authenticated;
-- Estado aplicado: grupos_pedidos_auto = true, grupos_comentarios_max_dia = 10.

-- 2) agente_tareas_ejecutar, rama marcar_vendida: descontar 1 en vez de dejar stock 0.
--    Antes:  update products set part_status = 'vendida', stock = 0, ...
--    Ahora:  update products set stock = greatest(coalesce(stock, 1) - 1, 0),
--                   part_status = case when coalesce(stock, 1) <= 1 then 'vendida' else part_status end, ...
--    (aplicado con replace() sobre pg_get_functiondef para no reescribir la función completa)

-- 3) Garantía en fichas públicas de vehículos (SX40515, SWIFT-K12M-GRIS-MT-PIOLAS):
--    "sin garantía" → "Garantía: 7 días en todos los repuestos, salvo las piezas eléctricas, que se prueban antes de entregarlas."
