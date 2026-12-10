-- Seguridad (10-12-2026): crm_merge_customers aceptaba a cualquier usuario con sesión.
--
-- Causa: verificaba "crm_is_service() OR crm_has_perm(...)". crm_is_service() mira current_user,
-- pero dentro de una función SECURITY DEFINER current_user es el dueño (postgres), así que siempre
-- devolvía true. Como /cuenta permite registrarse a cualquiera, un visitante podía fusionar clientes:
-- marcar uno como eliminado y mover sus pedidos, pagos y conversaciones a otro.
--
-- Arreglo: el "modo servicio" se decide con el rol del JWT (service_role), nunca con current_user.
-- Desde la consola SQL se debe fijar request.jwt.claims o usar un usuario con el permiso customers.merge.
-- Solo se toca esta función; crm_is_service() y los triggers que la usan quedan igual (ver informe).
-- Rollback: volver a la definición anterior (guardada abajo, comentada).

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
