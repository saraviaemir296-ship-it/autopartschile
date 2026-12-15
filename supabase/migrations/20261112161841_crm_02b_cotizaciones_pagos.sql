-- Versionado desde producción (SV-0151): mismo contenido y misma versión que supabase_migrations.schema_migrations 20261112161841.
-- Ya aplicada en producción; `supabase db push` la reconoce por la versión y no la vuelve a ejecutar.

-- ---------------------------------------------------------------------
-- 7. Cotizaciones
-- ---------------------------------------------------------------------
create or replace function public.crm_quote_items_validate() returns trigger
language plpgsql set search_path = public as $$
declare p record;
begin
  if (select status from public.crm_quotations where id = new.quotation_id) in ('enviada','vista','aceptada','convertida') then
    raise exception 'La cotización ya fue enviada: crea una versión modificada';
  end if;
  if new.product_id is not null then
    select name, oem_number, is_active, deleted_at, part_status, stock into p from public.products where id = new.product_id;
    if not found then raise exception 'Producto % no existe en inventario', new.product_id; end if;
    new.oem_code := coalesce(new.oem_code, p.oem_number);
    -- Disponibilidad SIEMPRE desde el inventario real, nunca escrita a mano.
    new.availability := case when p.is_active and p.deleted_at is null
                               and p.part_status in ('desmontada','en_vehiculo') and coalesce(p.stock, 1) > 0
                             then 'disponible' else 'sin_stock' end;
  elsif new.availability = 'disponible' then
    new.availability := 'por_confirmar';   -- sin producto de inventario no se puede afirmar stock
  end if;
  return new;
end $$;
drop trigger if exists crm_quote_items_validate on public.crm_quotation_items;
create trigger crm_quote_items_validate before insert or update on public.crm_quotation_items
  for each row execute function public.crm_quote_items_validate();

create or replace function public.crm_quote_recalc(p_quotation_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.crm_quotations q set
    items_discount = coalesce(s.disc, 0),
    subtotal = coalesce(s.sub, 0)
  from (select sum(discount) disc, sum(line_total) sub from public.crm_quotation_items where quotation_id = p_quotation_id) s
  where q.id = p_quotation_id;
end $$;

create or replace function public.crm_quote_items_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.crm_quote_recalc(case when tg_op = 'DELETE' then old.quotation_id else new.quotation_id end);
  return null;
end $$;
drop trigger if exists crm_quote_items_after on public.crm_quotation_items;
create trigger crm_quote_items_after after insert or update or delete on public.crm_quotation_items
  for each row execute function public.crm_quote_items_after();

create or replace function public.crm_quotations_validate() returns trigger
language plpgsql set search_path = public as $$
declare v_net numeric;
begin
  if tg_op = 'INSERT' then
    new.seller_id := coalesce(new.seller_id, (select user_id from public.crm_staff where user_id = auth.uid()));
    if new.customer_id is null and new.conversation_id is not null then
      select customer_id into new.customer_id from public.crm_conversations where id = new.conversation_id;
    end if;
  end if;
  v_net := greatest(new.subtotal - new.discount_total, 0);
  new.iva := case when new.apply_iva then round(v_net * 0.19) else 0 end;
  new.total := v_net + new.iva;

  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'enviada' then
      if not exists (select 1 from public.crm_quotation_items where quotation_id = new.id) then
        raise exception 'No se puede enviar una cotización sin repuestos';
      end if;
      if exists (select 1 from public.crm_quotation_items where quotation_id = new.id and availability = 'sin_stock') then
        raise exception 'La cotización incluye repuestos sin stock según inventario';
      end if;
      if (new.discount_total > 0 or new.items_discount > 0) and new.discount_approved_by is null then
        if public.crm_has_perm('quotations.approve_discount') then
          new.discount_approved_by := auth.uid(); new.discount_approved_at := now();
        else
          raise exception 'El descuento requiere aprobación: deja la cotización en "pendiente de aprobación"';
        end if;
      end if;
      new.sent_at := coalesce(new.sent_at, now());
    elsif new.status = 'aceptada' then
      new.accepted_at := coalesce(new.accepted_at, now());
    elsif new.status = 'convertida' and not public.crm_is_service() then
      raise exception 'Usa "Convertir en pedido" para convertir la cotización';
    end if;
  end if;
  if new.valid_until < current_date and new.status in ('enviada','vista') then new.status := 'vencida'; end if;
  return new;
end $$;
drop trigger if exists crm_quotations_validate on public.crm_quotations;
create trigger crm_quotations_validate before insert or update on public.crm_quotations
  for each row execute function public.crm_quotations_validate();

-- Crea el siguiente seguimiento (si no existe uno abierto de ese tipo) y luego cierra los anteriores.
create or replace function public.crm_advance_tasks(
  p_conversation_id uuid, p_next_type text, p_next_title text, p_next_due interval,
  p_close_types text[], p_result text)
returns void language plpgsql security definer set search_path = public as $$
declare c record;
begin
  select id, customer_id, assigned_to, priority into c from public.crm_conversations where id = p_conversation_id;
  if not found then return; end if;
  if p_next_type is not null and not exists (select 1 from public.crm_follow_up_tasks
       where conversation_id = c.id and status in ('pendiente','en_curso') and task_type = p_next_type) then
    insert into public.crm_follow_up_tasks (conversation_id, customer_id, task_type, title, assigned_to, due_at, priority, is_system)
    values (c.id, c.customer_id, p_next_type, p_next_title, c.assigned_to, now() + p_next_due, c.priority, true);
  end if;
  update public.crm_follow_up_tasks set status = 'completada', result = p_result
   where conversation_id = c.id and status in ('pendiente','en_curso') and task_type = any(p_close_types)
     and task_type is distinct from p_next_type;
end $$;

create or replace function public.crm_quotations_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_stage_order int; v_target text;
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status and new.conversation_id is not null then
    if new.status = 'enviada' then
      perform public.crm_advance_tasks(new.conversation_id, 'confirmar_cotizacion', 'Confirmar cotización ' || new.number,
        interval '1 day', array['enviar_cotizacion','definir_proxima_accion','primera_respuesta'], 'Enviada ' || new.number);
    elsif new.status = 'aceptada' then
      perform public.crm_advance_tasks(new.conversation_id, 'confirmar_pago', 'Gestionar pago de ' || new.number,
        interval '1 day', array['confirmar_cotizacion','enviar_cotizacion','resolver_objecion'], 'Aceptada ' || new.number);
    elsif new.status = 'rechazada' then
      perform public.crm_advance_tasks(new.conversation_id, 'recuperar_cliente', 'Recuperar cliente (rechazó ' || new.number || ')',
        interval '1 day', array['confirmar_cotizacion'], 'Rechazada ' || new.number);
    end if;
    v_target := case new.status when 'enviada' then 'cotizacion_enviada' when 'vista' then 'cotizacion_vista'
                                when 'aceptada' then 'intencion_compra' when 'en_preparacion' then 'cotizacion_en_preparacion' end;
    if v_target is not null then
      select s.sort_order into v_stage_order from public.crm_conversations c join public.crm_sales_stages s on s.code = c.sales_stage
       where c.id = new.conversation_id;
      if v_stage_order < (select sort_order from public.crm_sales_stages where code = v_target) then
        update public.crm_conversations set sales_stage = v_target,
               potential_value = greatest(coalesce(potential_value, 0), new.total)
         where id = new.conversation_id;
      end if;
    end if;
    insert into public.crm_activities (conversation_id, customer_id, actor_id, activity_type, summary, payload)
    values (new.conversation_id, new.customer_id, auth.uid(), 'cotizacion_' || new.status,
            new.number || ' ' || new.status || ' — $' || to_char(new.total, 'FM999G999G999'),
            jsonb_build_object('quotation_id', new.id));
  end if;
  return null;
end $$;
drop trigger if exists crm_quotations_after on public.crm_quotations;
create trigger crm_quotations_after after update on public.crm_quotations
  for each row execute function public.crm_quotations_after();

-- Convierte una cotización aceptada en pedido sin reingresar datos.
create or replace function public.crm_convert_quotation_to_order(p_quotation_id uuid) returns bigint
language plpgsql security definer set search_path = public as $$
declare q record; v_channel text; v_order bigint;
begin
  if not (public.crm_has_perm('orders.write')) then
    raise exception 'No tienes permiso para crear pedidos' using errcode = '42501';
  end if;
  select * into q from public.crm_quotations where id = p_quotation_id and deleted_at is null for update;
  if not found then raise exception 'Cotización no encontrada'; end if;
  if q.status <> 'aceptada' then raise exception 'Solo una cotización aceptada se convierte en pedido (estado actual: %)', q.status; end if;
  if q.converted_order_id is not null then return q.converted_order_id; end if;   -- idempotente
  select channel_code into v_channel from public.crm_conversations where id = q.conversation_id;

  insert into public.orders (customer_id, status, source, subtotal, discount, shipping, total, currency, notes,
                             payment_method, crm_conversation_id, crm_quotation_id, fulfillment_status)
  values (q.customer_id, 'pending',
          case v_channel when 'whatsapp' then 'whatsapp' when 'instagram' then 'instagram' when 'messenger' then 'messenger'
                         when 'web' then 'web' when 'mercadolibre' then 'mercadolibre' when 'presencial' then 'presencial'
                         when 'telefono' then 'phone' when 'tiktok' then 'tiktok' else 'otro' end,
          q.subtotal, q.discount_total, 0, q.total, 'CLP', 'Desde cotización ' || q.number,
          'por_definir', q.conversation_id, q.id, 'pendiente_de_pago')
  returning id into v_order;

  insert into public.order_items (order_id, product_id, sku, name, quantity, unit_price, total_price, metadata)
  select v_order, i.product_id, p.sku, i.description, i.quantity, i.unit_price, i.line_total,
         jsonb_build_object('condition', i.condition, 'oem', i.oem_code, 'quotation_item_id', i.id, 'warranty', i.warranty)
    from public.crm_quotation_items i left join public.products p on p.id = i.product_id
   where i.quotation_id = q.id;

  update public.crm_quotations set status = 'convertida', converted_order_id = v_order where id = q.id;
  if q.conversation_id is not null then
    update public.crm_conversations set order_status = 'pendiente_de_pago', sales_stage = 'pago_pendiente',
           potential_value = greatest(coalesce(potential_value, 0), q.total)
     where id = q.conversation_id;
  end if;
  insert into public.crm_activities (conversation_id, customer_id, actor_id, activity_type, summary, payload)
  values (q.conversation_id, q.customer_id, auth.uid(), 'pedido_creado', 'Pedido #' || v_order || ' desde ' || q.number,
          jsonb_build_object('order_id', v_order, 'quotation_id', q.id));
  return v_order;
end $$;

-- ---------------------------------------------------------------------
-- 8. Pagos: solo una persona autorizada (o Webpay/MP) confirma
-- ---------------------------------------------------------------------
create or replace function public.crm_payments_validate() returns trigger
language plpgsql set search_path = public as $$
begin
  if not public.crm_is_service() then
    if tg_op = 'INSERT' then
      new.status := 'en_revision'; new.confirmed_by := null; new.confirmed_at := null; new.confirmed_source := null;
      new.created_by := auth.uid();
    elsif new.status is distinct from old.status then
      if new.status in ('confirmado','rechazado','reembolsado') and not public.crm_has_perm('payments.confirm') then
        raise exception 'Solo supervisor o administrador confirma o rechaza pagos' using errcode = '42501';
      end if;
      if new.status = 'confirmado' then
        new.confirmed_by := auth.uid(); new.confirmed_at := now(); new.confirmed_source := 'humano';
      end if;
    elsif (to_jsonb(new) - 'notes' - 'proof_url') is distinct from (to_jsonb(old) - 'notes' - 'proof_url')
          and old.status = 'confirmado' then
      raise exception 'Un pago confirmado no se puede editar';
    end if;
  end if;
  if new.customer_id is null and new.conversation_id is not null then
    select customer_id into new.customer_id from public.crm_conversations where id = new.conversation_id;
  end if;
  if new.conversation_id is null and new.order_id is not null then
    select crm_conversation_id into new.conversation_id from public.orders where id = new.order_id;
  end if;
  return new;
end $$;
drop trigger if exists crm_payments_validate on public.crm_payments;
create trigger crm_payments_validate before insert or update on public.crm_payments
  for each row execute function public.crm_payments_validate();

create or replace function public.crm_payments_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare c record; v_paid numeric; v_total numeric;
begin
  select * into c from public.crm_conversations where id = new.conversation_id;
  if tg_op = 'INSERT' and new.status = 'en_revision' then
    if c.id is not null then
      update public.crm_conversations set order_status = 'pago_en_revision' where id = c.id
        and order_status in ('sin_pedido','pedido_solicitado','pedido_creado','pendiente_de_pago');
      -- Un solo seguimiento "confirmar pago": si ya existe, se adelanta y se vuelve crítico.
      update public.crm_follow_up_tasks set title = 'Confirmar pago de $' || to_char(new.amount, 'FM999G999G999'),
             due_at = least(due_at, now() + interval '30 minutes'), priority = 'critica'
       where conversation_id = c.id and task_type = 'confirmar_pago' and status in ('pendiente','en_curso');
      if not found then
        insert into public.crm_follow_up_tasks (conversation_id, customer_id, task_type, title, assigned_to, due_at, priority, is_system)
        values (c.id, c.customer_id, 'confirmar_pago', 'Confirmar pago de $' || to_char(new.amount, 'FM999G999G999'),
                c.assigned_to, now() + interval '30 minutes', 'critica', true);
      end if;
    end if;
    insert into public.crm_activities (conversation_id, customer_id, actor_id, activity_type, summary, payload)
    values (new.conversation_id, new.customer_id, auth.uid(), 'pago_reportado',
            'Pago reportado $' || to_char(new.amount, 'FM999G999G999') || ' (' || new.method || ')', jsonb_build_object('payment_id', new.id));
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'confirmado' then
      if new.order_id is not null then
        select coalesce(sum(amount),0) into v_paid from public.crm_payments where order_id = new.order_id and status = 'confirmado';
        select total into v_total from public.orders where id = new.order_id;
        if v_paid >= coalesce(v_total, 0) then
          update public.orders set fulfillment_status = 'pagado' where id = new.order_id;
        end if;
      end if;
      if c.id is not null then
        -- Siguiente paso natural: coordinar retiro o despacho (antes de cerrar "confirmar pago").
        if not exists (select 1 from public.crm_follow_up_tasks where conversation_id = c.id
                         and status in ('pendiente','en_curso') and task_type = 'coordinar_despacho') then
          insert into public.crm_follow_up_tasks (conversation_id, customer_id, task_type, title, assigned_to, due_at, priority, is_system)
          values (c.id, c.customer_id, 'coordinar_despacho', 'Coordinar retiro o despacho', c.assigned_to,
                  now() + interval '4 hours', 'alta', true);
        end if;
        update public.crm_follow_up_tasks set status = 'completada', result = 'Pago confirmado', completed_by = new.confirmed_by
         where conversation_id = c.id and task_type = 'confirmar_pago' and status in ('pendiente','en_curso');
        update public.crm_conversations set order_status = 'pagado',
               sales_stage = case when (select sort_order from public.crm_sales_stages where code = sales_stage)
                                       < (select sort_order from public.crm_sales_stages where code = 'pago_confirmado')
                                  then 'pago_confirmado' else sales_stage end
         where id = c.id;
      end if;
    end if;
    insert into public.crm_activities (conversation_id, customer_id, actor_id, activity_type, summary, payload)
    values (new.conversation_id, new.customer_id, auth.uid(), 'pago_' || new.status,
            'Pago $' || to_char(new.amount, 'FM999G999G999') || ' ' || new.status, jsonb_build_object('payment_id', new.id));
  end if;
  return null;
end $$;
drop trigger if exists crm_payments_after on public.crm_payments;
create trigger crm_payments_after after insert or update on public.crm_payments
  for each row execute function public.crm_payments_after();

-- ---------------------------------------------------------------------
-- 9. Pedidos existentes: el equipo solo cambia campos operativos
--    (los montos y datos de Webpay/MP siguen siendo exclusivos del servidor)
-- ---------------------------------------------------------------------
create or replace function public.crm_orders_guard() returns trigger
language plpgsql set search_path = public as $$
declare v_allowed text[] := array['fulfillment_status','notes','delivery_method','shipping_status','updated_at'];
begin
  if public.crm_is_service() then return new; end if;
  if not public.crm_has_perm('orders.write') then
    raise exception 'No tienes permiso para modificar pedidos' using errcode = '42501';
  end if;
  if (to_jsonb(new) - v_allowed) is distinct from (to_jsonb(old) - v_allowed) then
    raise exception 'Solo se pueden cambiar estado de despacho, entrega y notas del pedido' using errcode = '42501';
  end if;
  if new.fulfillment_status = 'entregado' and old.fulfillment_status is distinct from 'entregado'
     and old.fulfillment_status not in ('enviado','en_transito','retiro_coordinado','pendiente_de_retiro','preparado') then
    raise exception 'Un pedido se marca entregado solo después de enviarlo o coordinar su retiro';
  end if;
  return new;
end $$;
drop trigger if exists crm_orders_guard on public.orders;
create trigger crm_orders_guard before update on public.orders
  for each row execute function public.crm_orders_guard();

create or replace function public.crm_orders_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.crm_conversation_id is not null and new.fulfillment_status is distinct from old.fulfillment_status
     and new.fulfillment_status is not null then
    update public.crm_conversations set order_status = new.fulfillment_status where id = new.crm_conversation_id;
  end if;
  return null;
end $$;
drop trigger if exists crm_orders_after on public.orders;
create trigger crm_orders_after after update of fulfillment_status on public.orders
  for each row execute function public.crm_orders_after();

-- ---------------------------------------------------------------------
-- 10. Postventa
-- ---------------------------------------------------------------------
create or replace function public.crm_warranties_validate() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status in ('aprobada','rechazada') and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    if not public.crm_is_service() and not public.crm_has_perm('warranties.decide') then
      raise exception 'Aprobar o rechazar garantías requiere permiso de postventa' using errcode = '42501';
    end if;
    new.decided_by := coalesce(auth.uid(), new.decided_by); new.decided_at := now();
  end if;
  return new;
end $$;
drop trigger if exists crm_warranties_validate on public.crm_warranties;
create trigger crm_warranties_validate before insert or update on public.crm_warranties
  for each row execute function public.crm_warranties_validate();

create or replace function public.crm_complaints_validate() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'resuelto' and (tg_op = 'INSERT' or old.status <> 'resuelto') then
    new.resolved_by := coalesce(auth.uid(), new.resolved_by); new.resolved_at := now();
  end if;
  return new;
end $$;
drop trigger if exists crm_complaints_validate on public.crm_complaints;
create trigger crm_complaints_validate before insert or update on public.crm_complaints
  for each row execute function public.crm_complaints_validate();

-- Sugerencias IA: decidir siempre es humano.
create or replace function public.crm_ai_suggestions_validate() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status and not public.crm_is_service() then
    new.decided_by := auth.uid(); new.decided_at := now();
  end if;
  if tg_op = 'INSERT' and not public.crm_is_service() then
    raise exception 'Solo el servicio de IA crea sugerencias';
  end if;
  return new;
end $$;
drop trigger if exists crm_ai_suggestions_validate on public.crm_ai_suggestions;
create trigger crm_ai_suggestions_validate before insert or update on public.crm_ai_suggestions
  for each row execute function public.crm_ai_suggestions_validate();

-- ---------------------------------------------------------------------
-- 11. Clientes: identificar / crear sin duplicar, y fusionar
-- ---------------------------------------------------------------------
create or replace function public.crm_resolve_customer(
  p_channel text, p_external_id text, p_phone text, p_name text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_phone text := public.crm_normalize_phone(p_phone); v_first text; v_last text;
begin
  if p_external_id is not null then
    select customer_id into v_id from public.crm_customer_identities where channel_code = p_channel and external_id = p_external_id;
  end if;
  if v_id is null and v_phone is not null then
    select id into v_id from public.customers
     where phone_e164 = v_phone and not is_test and deleted_at is null and merged_into_id is null
     order by id limit 1;
  end if;
  if v_id is null then
    v_first := nullif(split_part(btrim(coalesce(p_name, '')), ' ', 1), '');
    v_last := nullif(btrim(substr(btrim(coalesce(p_name, '')), length(coalesce(v_first, '')) + 1)), '');
    insert into public.customers (first_name, last_name, phone, source_channel, classification)
    values (v_first, v_last, coalesce(v_phone, p_phone), p_channel, 'nuevo')
    returning id into v_id;
  end if;
  if p_external_id is not null then
    insert into public.crm_customer_identities (customer_id, channel_code, external_id, display_name)
    values (v_id, p_channel, p_external_id, p_name)
    on conflict (channel_code, external_id) do nothing;
  end if;
  return v_id;
end $$;

create or replace function public.crm_merge_customers(p_keep bigint, p_duplicate bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.crm_is_service() and not public.crm_has_perm('customers.merge') then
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
end $$;

-- Asignación automática: vendedor activo con menos conversaciones abiertas.
create or replace function public.crm_pick_assignee(p_branch bigint default null) returns uuid
language sql stable security definer set search_path = public as $$
  select s.user_id from public.crm_staff s
   where s.active and s.accepts_auto_assign and s.role_code = 'vendedor'
     and (p_branch is null or s.branch_id is null or s.branch_id = p_branch)
   order by (select count(*) from public.crm_conversations c
              join public.crm_chat_statuses cs on cs.code = c.chat_status
             where c.assigned_to = s.user_id and not cs.is_closed and c.deleted_at is null), random()
   limit 1
$$;

-- ---------------------------------------------------------------------
-- 12. Auditoría genérica
-- ---------------------------------------------------------------------
create or replace function public.crm_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
        v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
begin
  insert into public.crm_audit_logs (table_name, record_id, action, actor_id, actor_role, old_data, new_data)
  values (tg_table_name, coalesce(v_new, v_old) ->> coalesce(tg_argv[0], 'id'), tg_op, auth.uid(),
          coalesce(public.crm_current_role(), 'servicio'), v_old, v_new);
  return null;
end $$;

do $$ declare t text; k text; begin
  for t, k in select * from (values
    ('crm_conversations','id'),('crm_quotations','id'),('crm_payments','id'),('crm_warranties','id'),
    ('crm_complaints','id'),('crm_staff','user_id'),('crm_role_permissions','role_code'),
    ('crm_follow_up_tasks','id'),('customers','id'),('crm_priority_rules','id')) v(a,b)
  loop
    execute format('drop trigger if exists crm_audit on public.%I', t);
    execute format('create trigger crm_audit after insert or update or delete on public.%I for each row execute function public.crm_audit(%L)', t, k);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 13. Vistas (respetan RLS del usuario)
-- ---------------------------------------------------------------------
create or replace view public.crm_v_inbox with (security_invoker = true) as
select c.*,
       coalesce(nullif(btrim(concat_ws(' ', cu.first_name, cu.last_name)), ''), c.contact_name, c.contact_phone) as display_name,
       s.full_name as assigned_name,
       (c.last_inbound_at is not null and (c.last_outbound_at is null or c.last_inbound_at > c.last_outbound_at)) as waiting_reply,
       case when c.last_inbound_at is not null and (c.last_outbound_at is null or c.last_inbound_at > c.last_outbound_at)
            then floor(extract(epoch from now() - c.last_inbound_at) / 60)::int end as waiting_minutes,
       (c.next_action_at is not null and c.next_action_at < now()) as next_action_overdue,
       cs.is_closed, st.pipeline_column
  from public.crm_conversations c
  left join public.customers cu on cu.id = c.customer_id
  left join public.crm_staff s on s.user_id = c.assigned_to
  join public.crm_chat_statuses cs on cs.code = c.chat_status
  join public.crm_sales_stages st on st.code = c.sales_stage
 where c.deleted_at is null;

create or replace view public.crm_v_possible_duplicates with (security_invoker = true) as
select cu.phone_e164, count(*) as clientes, array_agg(cu.id order by cu.id) as ids,
       array_agg(coalesce(nullif(btrim(concat_ws(' ', cu.first_name, cu.last_name)), ''), cu.email, '#' || cu.id) order by cu.id) as nombres
  from public.customers cu
 where cu.phone_e164 is not null and not cu.is_test and cu.deleted_at is null and cu.merged_into_id is null
 group by cu.phone_e164 having count(*) > 1;

create or replace view public.crm_v_open_tasks with (security_invoker = true) as
select t.*, (t.due_at < now()) as overdue, c.contact_name, c.channel_code, s.full_name as assigned_name
  from public.crm_follow_up_tasks t
  left join public.crm_conversations c on c.id = t.conversation_id
  left join public.crm_staff s on s.user_id = t.assigned_to
 where t.status in ('pendiente','en_curso');
