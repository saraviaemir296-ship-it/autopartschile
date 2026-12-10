-- Seguridad (10-12-2026): endurece la validación de permisos de crm_merge_customers.
-- El "modo servicio" se decide con el rol del JWT (service_role), nunca con current_user. Detalle en el informe
-- privado de SV-0007/SV-0177 (fuera del repositorio).
-- Efecto: desde la consola SQL hay que fijar request.jwt.claims o usar un usuario con el permiso customers.merge.
-- Ninguna función, tarea programada ni pantalla llama hoy a crm_merge_customers (verificado el 10-12).
-- Solo se toca esta función; crm_is_service() y los triggers que la usan quedan igual.
-- Probada en un Postgres local (8/8); la prueba se agrega al repo cuando esté aplicada. Rollback: definición anterior, comentada al final.
-- guardian: conserva-permisos crm_merge_customers (create or replace mantiene los permisos actuales:
-- anon no ejecuta, authenticated sí; verificado en producción el 10-12).

create or replace function public.crm_merge_customers(p_keep bigint, p_duplicate bigint)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_servicio boolean := coalesce(auth.role(), '') = 'service_role';
begin
  if not v_servicio and not public.crm_has_perm('customers.merge') then
    raise exception 'No tienes permiso para fusionar clientes' using errcode = '42501';
  end if;
  if p_keep = p_duplicate then raise exception 'No se puede fusionar un cliente consigo mismo'; end if;
  update public.crm_conversations set customer_id = p_keep where customer_id = p_duplicate;
  update public.crm_customer_identities set customer_id = p_keep where customer_id = p_duplicate;
  update public.crm_customer_vehicles set customer_id = p_keep where customer_id = p_duplicate;
  update public.crm_customer_notes set customer_id = p_keep where customer_id = p_duplicate;
  update public.crm_quotations set customer_id = p_keep where customer_id = p_duplicate;
  update public.crm_follow_up_tasks set customer_id = p_keep where customer_id = p_duplicate;
  update public.crm_payments set customer_id = p_keep where customer_id = p_duplicate;
  update public.orders set customer_id = p_keep where customer_id = p_duplicate;
  update public.customers set merged_into_id = p_keep, deleted_at = now() where id = p_duplicate;
  insert into public.crm_activities (customer_id, actor_id, activity_type, summary, payload)
  values (p_keep, auth.uid(), 'clientes_fusionados', 'Cliente #' || p_duplicate || ' fusionado en #' || p_keep,
          jsonb_build_object('duplicate', p_duplicate));
end $function$;

-- Definición anterior (para rollback): idéntica, salvo la primera condición:
--   if not public.crm_is_service() and not public.crm_has_perm('customers.merge') then
