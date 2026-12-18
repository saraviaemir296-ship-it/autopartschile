-- Versionado desde producción (SV-0151): mismo contenido y misma versión que supabase_migrations.schema_migrations 20261112161658.
-- Ya aplicada en producción; `supabase db push` la reconoce por la versión y no la vuelve a ejecutar.

-- =====================================================================
-- CRM — Migración 02: catálogos iniciales y reglas de negocio
-- Convención de seguridad:
--   * Triggers de VALIDACIÓN = SECURITY INVOKER (ven el rol real del usuario).
--   * Funciones de SINCRONIZACIÓN/LOG = SECURITY DEFINER (escriben tablas
--     protegidas por RLS). Lo que ellas modifican pasa por los validadores
--     como "servicio" (current_user = postgres), por eso son confiables.
-- =====================================================================

create or replace function public.crm_is_service() returns boolean
language sql stable set search_path = public as $$
  select current_user in ('postgres', 'supabase_admin', 'service_role')
$$;

-- ---------------------------------------------------------------------
-- 1. Datos de catálogo
-- ---------------------------------------------------------------------
insert into public.crm_channels (code, label, sort_order) values
  ('whatsapp','WhatsApp',1), ('instagram','Instagram',2), ('messenger','Facebook Messenger',3),
  ('web','Sitio web',4), ('mercadolibre','Mercado Libre',5), ('tiktok','TikTok',6),
  ('telefono','Teléfono',7), ('presencial','Presencial',8), ('otro','Otro',9)
on conflict (code) do nothing;

insert into public.crm_branches (name, address) values
  ('Casa Matriz', 'Av. Lo Blanco 1072, La Pintana'),
  ('Patio de Vehículos', 'Guacolda 2050, La Pintana')
on conflict (name) do nothing;

insert into public.crm_chat_statuses (code, label, sort_order, is_closed, requires_owner) values
  ('nuevo','Nuevo',1,false,false), ('sin_leer','Sin leer',2,false,false),
  ('pendiente_primera_respuesta','Pendiente de primera respuesta',3,false,false),
  ('abierto','Abierto',4,false,false), ('en_atencion','En atención',5,false,true),
  ('en_espera_cliente','En espera del cliente',6,false,true), ('en_espera_interna','En espera interna',7,false,true),
  ('pausado','Pausado',8,false,false), ('reabierto','Reabierto',9,false,false),
  ('cerrado','Cerrado',10,true,false), ('archivado','Archivado',11,true,false),
  ('spam','Spam',12,true,false), ('duplicado','Duplicado',13,true,false)
on conflict (code) do nothing;

insert into public.crm_sales_stages (code, label, sort_order, pipeline_column, is_column_default, is_won, is_lost, needs_next_action) values
  ('nuevo_prospecto','Nuevo prospecto',1,'nuevo_prospecto',true,false,false,true),
  ('cliente_identificado','Cliente identificado',2,'nuevo_prospecto',false,false,false,true),
  ('calificacion','Calificación',3,'nuevo_prospecto',false,false,false,true),
  ('necesidad_identificada','Necesidad identificada',4,'en_atencion',false,false,false,true),
  ('consulta_disponibilidad','Consulta de disponibilidad',5,'en_atencion',true,false,false,true),
  ('cotizacion_solicitada','Cotización solicitada',6,'cotizacion_solicitada',true,false,false,true),
  ('cotizacion_en_preparacion','Cotización en preparación',7,'cotizacion_solicitada',false,false,false,true),
  ('cotizacion_enviada','Cotización enviada',8,'cotizacion_enviada',true,false,false,true),
  ('cotizacion_vista','Cotización vista',9,'cotizacion_enviada',false,false,false,true),
  ('negociacion','Negociación',10,'negociacion',true,false,false,true),
  ('objecion_precio','Objeción de precio',11,'negociacion',false,false,false,true),
  ('objecion_calidad','Objeción de calidad',12,'negociacion',false,false,false,true),
  ('objecion_compatibilidad','Objeción de compatibilidad',13,'negociacion',false,false,false,true),
  ('esperando_decision','Esperando decisión',14,'negociacion',false,false,false,true),
  ('intencion_compra','Intención de compra',15,'negociacion',false,false,false,true),
  ('pago_pendiente','Pago pendiente',16,'esperando_pago',true,false,false,true),
  ('pago_confirmado','Pago confirmado',17,'venta_concretada',false,true,false,true),
  ('venta_concretada','Venta concretada',18,'venta_concretada',true,true,false,true),
  ('venta_perdida','Venta perdida',19,'perdido',true,false,true,false),
  ('postventa','Postventa',20,'postventa',true,true,false,true),
  ('fidelizacion','Fidelización',21,'postventa',false,true,false,false)
on conflict (code) do nothing;

insert into public.crm_order_statuses (code, label, sort_order, is_terminal) values
  ('sin_pedido','Sin pedido',0,false), ('pedido_solicitado','Pedido solicitado',1,false),
  ('pedido_creado','Pedido creado',2,false), ('pendiente_de_pago','Pendiente de pago',3,false),
  ('pago_en_revision','Pago en revisión',4,false), ('pagado','Pagado',5,false),
  ('preparando','Preparando',6,false), ('preparado','Preparado',7,false),
  ('pendiente_de_retiro','Pendiente de retiro',8,false), ('retiro_coordinado','Retiro coordinado',9,false),
  ('despacho_pendiente','Despacho pendiente',10,false), ('enviado','Enviado',11,false),
  ('en_transito','En tránsito',12,false), ('entregado','Entregado',13,true),
  ('entrega_fallida','Entrega fallida',14,false), ('incidencia','Incidencia',15,false),
  ('cancelado','Cancelado',16,true), ('devuelto','Devuelto',17,true), ('reembolsado','Reembolsado',18,true)
on conflict (code) do nothing;

insert into public.crm_postsale_statuses (code, label, sort_order) values
  ('sin_postventa','Sin postventa',0), ('seguimiento_pendiente','Seguimiento pendiente',1),
  ('seguimiento_realizado','Seguimiento realizado',2), ('cliente_satisfecho','Cliente satisfecho',3),
  ('cliente_insatisfecho','Cliente insatisfecho',4), ('reclamo_recibido','Reclamo recibido',5),
  ('reclamo_en_revision','Reclamo en revisión',6), ('reclamo_resuelto','Reclamo resuelto',7),
  ('garantia_solicitada','Garantía solicitada',8), ('garantia_en_evaluacion','Garantía en evaluación',9),
  ('garantia_aprobada','Garantía aprobada',10), ('garantia_rechazada','Garantía rechazada',11),
  ('devolucion_solicitada','Devolución solicitada',12), ('cambio_solicitado','Cambio solicitado',13),
  ('reembolso_pendiente','Reembolso pendiente',14), ('reembolso_realizado','Reembolso realizado',15),
  ('resena_solicitada','Reseña solicitada',16), ('resena_recibida','Reseña recibida',17)
on conflict (code) do nothing;

insert into public.crm_loss_reasons (code, label, sort_order, requires_notes) values
  ('precio_elevado','Precio elevado',1,false), ('encontro_mas_barato','Encontró más barato',2,false),
  ('sin_disponibilidad','Sin disponibilidad',3,false), ('repuesto_incompatible','Repuesto incompatible',4,false),
  ('compro_en_otra_empresa','Compró en otra empresa',5,false), ('cliente_dejo_de_responder','Cliente dejó de responder',6,false),
  ('no_concreto_la_compra','No concretó la compra',7,false), ('problemas_de_pago','Problemas de pago',8,false),
  ('desistimiento','Desistimiento',9,false), ('error_comercial','Error comercial',10,true), ('otro','Otro',11,true)
on conflict (code) do nothing;

insert into public.crm_quotation_statuses (code, label, sort_order) values
  ('borrador','Borrador',1), ('en_preparacion','En preparación',2), ('pendiente_aprobacion','Pendiente de aprobación',3),
  ('enviada','Enviada',4), ('vista','Vista',5), ('aceptada','Aceptada',6), ('rechazada','Rechazada',7),
  ('modificada','Modificada',8), ('vencida','Vencida',9), ('convertida','Convertida en pedido',10)
on conflict (code) do nothing;

insert into public.crm_task_types (code, label, sort_order, default_due_minutes) values
  ('primera_respuesta','Primera respuesta',1,15), ('consultar_compatibilidad','Consultar compatibilidad',2,60),
  ('consultar_stock','Consultar stock',3,60), ('enviar_cotizacion','Enviar cotización',4,60),
  ('confirmar_cotizacion','Confirmar cotización',5,1440), ('recuperar_cliente','Recuperar cliente',6,1440),
  ('resolver_objecion','Resolver objeción',7,240), ('confirmar_pago','Confirmar pago',8,30),
  ('coordinar_despacho','Coordinar despacho',9,240), ('confirmar_entrega','Confirmar entrega',10,2880),
  ('solicitar_resena','Solicitar reseña',11,4320), ('seguimiento_postventa','Seguimiento postventa',12,4320),
  ('definir_proxima_accion','Definir próxima acción',13,120)
on conflict (code) do nothing;

-- SLA de primera respuesta en minutos (configurable).
insert into public.crm_priorities (code, label, sort_order, sla_first_response_minutes) values
  ('critica','Crítica',1,5), ('alta','Alta',2,10), ('media','Media',3,15), ('baja','Baja',4,60)
on conflict (code) do nothing;

insert into public.crm_priority_rules (priority_code, field, values, sort_order, description)
select * from (values
  ('critica','order_status', array['pago_en_revision','entrega_fallida','incidencia'], 1, 'Pago por resolver o problema de entrega'),
  ('critica','postsale_status', array['reclamo_recibido','reclamo_en_revision','garantia_solicitada','garantia_en_evaluacion'], 2, 'Reclamo o garantía abierta'),
  ('critica','sales_stage', array['pago_pendiente'], 3, 'Cliente esperando resolver un pago'),
  ('alta','sales_stage', array['intencion_compra','cotizacion_solicitada','cotizacion_en_preparacion','cotizacion_enviada','cotizacion_vista','negociacion','objecion_precio','objecion_calidad','objecion_compatibilidad','esperando_decision'], 4, 'Intención de compra o cotización en curso'),
  ('media','sales_stage', array['nuevo_prospecto','cliente_identificado','calificacion','necesidad_identificada','consulta_disponibilidad'], 5, 'Consulta comercial en proceso')
) v(p, f, vals, s, d)
where not exists (select 1 from public.crm_priority_rules);

insert into public.crm_roles (code, label, description) values
  ('admin','Administrador','Acceso total'),
  ('supervisor','Supervisor','Equipo, asignación, métricas, confirma pagos y descuentos'),
  ('vendedor','Vendedor','Conversaciones asignadas o sin asignar, clientes y cotizaciones'),
  ('bodega','Bodega','Pedidos, preparación, despacho y stock'),
  ('postventa','Postventa','Garantías, reclamos y devoluciones'),
  ('auditor','Auditor','Solo lectura e historial')
on conflict (code) do nothing;

insert into public.crm_permissions (code, description) values
  ('conversations.read_all','Ver todas las conversaciones'),
  ('conversations.read_own','Ver conversaciones asignadas o sin asignar'),
  ('conversations.write','Editar conversaciones'),
  ('conversations.assign','Asignar o reasignar conversaciones'),
  ('customers.read','Ver clientes'), ('customers.write','Editar clientes'),
  ('customers.merge','Fusionar clientes duplicados'),
  ('quotations.write','Crear y editar cotizaciones'),
  ('quotations.approve_discount','Autorizar descuentos'),
  ('orders.read','Ver pedidos'), ('orders.write','Crear pedidos y cambiar su estado'),
  ('payments.confirm','Confirmar pagos'),
  ('warranties.decide','Aprobar o rechazar garantías'),
  ('returns.decide','Aprobar o rechazar devoluciones'),
  ('reports.read','Ver reportes y dashboard'),
  ('audit.read','Ver auditoría'),
  ('settings.manage','Configurar catálogos, usuarios y automatizaciones')
on conflict (code) do nothing;

insert into public.crm_role_permissions (role_code, permission_code)
select 'admin', code from public.crm_permissions
union all select 'supervisor', unnest(array['conversations.read_all','conversations.write','conversations.assign',
  'customers.read','customers.write','customers.merge','quotations.write','quotations.approve_discount',
  'orders.read','orders.write','payments.confirm','warranties.decide','returns.decide','reports.read'])
union all select 'vendedor', unnest(array['conversations.read_own','conversations.write','customers.read',
  'customers.write','quotations.write','orders.read','orders.write'])
union all select 'bodega', unnest(array['orders.read','orders.write','customers.read'])
union all select 'postventa', unnest(array['orders.read','customers.read','warranties.decide','returns.decide','conversations.write'])
union all select 'auditor', unnest(array['conversations.read_all','customers.read','orders.read','reports.read','audit.read'])
on conflict do nothing;

-- ---------------------------------------------------------------------
-- 2. Prioridad por reglas
-- ---------------------------------------------------------------------
create or replace function public.crm_rule_priority(p_chat text, p_stage text, p_order text, p_post text)
returns text language sql stable set search_path = public as $$
  select coalesce((
    select r.priority_code from public.crm_priority_rules r
    where r.active and (
      (r.field = 'chat_status' and p_chat = any(r.values)) or
      (r.field = 'sales_stage' and p_stage = any(r.values)) or
      (r.field = 'order_status' and p_order = any(r.values)) or
      (r.field = 'postsale_status' and p_post = any(r.values)))
    order by r.sort_order limit 1), 'baja')
$$;

-- ---------------------------------------------------------------------
-- 3. Conversaciones: validación (INVOKER)
-- ---------------------------------------------------------------------
create or replace function public.crm_conversations_validate() returns trigger
language plpgsql set search_path = public as $$
declare
  v_role text := public.crm_current_role();
  v_service boolean := public.crm_is_service();
  v_closed boolean;
  v_needs_owner boolean;
  v_needs_next boolean;
begin
  if tg_op = 'UPDATE' and not v_service then
    -- Restricción de campos por rol
    if v_role = 'bodega' or v_role = 'postventa' then
      if (to_jsonb(new) - 'order_status' - 'postsale_status' - 'updated_at' - 'priority')
         is distinct from (to_jsonb(old) - 'order_status' - 'postsale_status' - 'updated_at' - 'priority') then
        raise exception 'El rol % solo puede cambiar el estado de pedido o de postventa', v_role using errcode = '42501';
      end if;
      if v_role = 'bodega' and new.postsale_status is distinct from old.postsale_status then
        raise exception 'Bodega no puede cambiar el estado de postventa' using errcode = '42501';
      end if;
      if v_role = 'postventa' and new.order_status is distinct from old.order_status then
        raise exception 'Postventa no puede cambiar el estado del pedido' using errcode = '42501';
      end if;
    end if;
    -- Asignación
    if new.assigned_to is distinct from old.assigned_to and not public.crm_has_perm('conversations.assign') then
      if not (old.assigned_to is null and new.assigned_to = auth.uid()) then
        raise exception 'Solo puedes tomar conversaciones sin responsable; reasignar requiere supervisor' using errcode = '42501';
      end if;
    end if;
    -- Prioridad manual: solo quien asigna (supervisor/admin)
    if new.priority is distinct from old.priority and new.priority_source = 'manual'
       and not public.crm_has_perm('conversations.assign') then
      raise exception 'Cambiar la prioridad manualmente requiere supervisor o administrador' using errcode = '42501';
    end if;
    -- Volver atrás desde una venta ganada
    if (select is_won from public.crm_sales_stages where code = old.sales_stage)
       and not (select is_won or is_lost from public.crm_sales_stages where code = new.sales_stage)
       and v_role not in ('admin','supervisor') then
      raise exception 'Solo supervisor o administrador puede retroceder una venta concretada' using errcode = '42501';
    end if;
  end if;

  -- Reglas de etapa
  if (tg_op = 'INSERT' or new.sales_stage is distinct from old.sales_stage) then
    if new.sales_stage = 'pago_confirmado' and not exists (
      select 1 from public.crm_payments p where p.conversation_id = new.id and p.status = 'confirmado') then
      raise exception 'Pago confirmado requiere un pago confirmado por una persona o por Webpay/Mercado Pago';
    end if;
    if new.sales_stage = 'venta_concretada' and not exists (
      select 1 from public.orders o where o.crm_conversation_id = new.id) then
      raise exception 'Venta concretada requiere un pedido asociado';
    end if;
  end if;
  if new.loss_reason is not null and (select requires_notes from public.crm_loss_reasons where code = new.loss_reason)
     and coalesce(btrim(new.loss_notes), '') = '' then
    raise exception 'El motivo de pérdida "%" requiere una nota', new.loss_reason;
  end if;
  if new.sales_stage <> 'venta_perdida' then new.loss_reason := null; new.loss_notes := null; end if;

  select is_closed, requires_owner into v_closed, v_needs_owner from public.crm_chat_statuses where code = new.chat_status;
  select needs_next_action into v_needs_next from public.crm_sales_stages where code = new.sales_stage;

  -- Responsable obligatorio en estados activos de atención
  if v_needs_owner and new.assigned_to is null then
    raise exception 'El estado "%" requiere un vendedor responsable', new.chat_status;
  end if;

  -- Cierre / reapertura
  if v_closed and (tg_op = 'INSERT' or old.closed_at is null) then new.closed_at := coalesce(new.closed_at, now()); end if;
  if not v_closed then new.closed_at := null; end if;

  -- Prioridad automática (respeta la manual)
  if new.priority_source = 'regla' then
    new.priority := public.crm_rule_priority(new.chat_status, new.sales_stage, new.order_status, new.postsale_status);
  end if;

  -- Próxima acción por defecto al crear
  if tg_op = 'INSERT' and not v_closed and v_needs_next
     and new.next_action_at is null and new.next_action_exception is null then
    new.next_action := 'Primera respuesta';
    new.next_action_type := 'primera_respuesta';
    new.next_action_at := now() + make_interval(mins => (select sla_first_response_minutes from public.crm_priorities where code = new.priority));
  end if;

  -- Regla: conversación comercial activa siempre con próxima acción (o excepción justificada)
  if not v_closed and v_needs_next and new.next_action_at is null and new.next_action_exception is null then
    raise exception 'Conversación activa sin próxima acción: crea un seguimiento o justifica la excepción';
  end if;

  new.contact_phone := coalesce(public.crm_normalize_phone(new.contact_phone), new.contact_phone);
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  return new;
end $$;

drop trigger if exists crm_conversations_validate on public.crm_conversations;
create trigger crm_conversations_validate before insert or update on public.crm_conversations
  for each row execute function public.crm_conversations_validate();

-- ---------------------------------------------------------------------
-- 4. Conversaciones: historial, tarea inicial (DEFINER)
-- ---------------------------------------------------------------------
create or replace function public.crm_conversations_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_by uuid := auth.uid();
  v_role text := coalesce(public.crm_current_role(), 'servicio');
  v_reason text := nullif(current_setting('crm.reason', true), '');
begin
  if tg_op = 'INSERT' then
    insert into public.crm_status_history (conversation_id, field, old_value, new_value, changed_by, changed_by_role, reason)
    values (new.id,'chat_status',null,new.chat_status,v_by,v_role,'creación'),
           (new.id,'sales_stage',null,new.sales_stage,v_by,v_role,'creación');
    if new.next_action_type = 'primera_respuesta' and new.next_action_exception is null then
      insert into public.crm_follow_up_tasks (conversation_id, customer_id, task_type, title, assigned_to, due_at, priority, is_system, created_by)
      values (new.id, new.customer_id, 'primera_respuesta', 'Primera respuesta', new.assigned_to, new.next_action_at, new.priority, true, v_by);
    end if;
    insert into public.crm_activities (conversation_id, customer_id, actor_id, activity_type, summary)
    values (new.id, new.customer_id, v_by, 'conversacion_creada', 'Conversación creada por ' || new.channel_code);
    return new;
  end if;

  insert into public.crm_status_history (conversation_id, field, old_value, new_value, changed_by, changed_by_role, reason)
  select new.id, f, o, n, v_by, v_role, v_reason from (values
    ('chat_status', old.chat_status, new.chat_status),
    ('sales_stage', old.sales_stage, new.sales_stage),
    ('order_status', old.order_status, new.order_status),
    ('postsale_status', old.postsale_status, new.postsale_status),
    ('priority', old.priority, new.priority),
    ('assigned_to', old.assigned_to::text, new.assigned_to::text),
    ('loss_reason', old.loss_reason, new.loss_reason)
  ) v(f, o, n) where o is distinct from n;

  -- Al asignar, las tareas abiertas sin dueño pasan al nuevo responsable
  if new.assigned_to is distinct from old.assigned_to and new.assigned_to is not null then
    update public.crm_follow_up_tasks set assigned_to = new.assigned_to
     where conversation_id = new.id and status in ('pendiente','en_curso') and assigned_to is null;
  end if;
  return new;
end $$;

drop trigger if exists crm_conversations_after on public.crm_conversations;
create trigger crm_conversations_after after insert or update on public.crm_conversations
  for each row execute function public.crm_conversations_after();

-- ---------------------------------------------------------------------
-- 5. Seguimientos: validación y sincronización de la próxima acción
-- ---------------------------------------------------------------------
create or replace function public.crm_tasks_validate() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'completada' and (tg_op = 'INSERT' or old.status <> 'completada') then
    new.completed_at := coalesce(new.completed_at, now());
    new.completed_by := coalesce(new.completed_by, auth.uid());
  end if;
  if new.status <> 'completada' then new.completed_at := null; end if;
  if tg_op = 'INSERT' then new.created_by := coalesce(new.created_by, auth.uid()); end if;
  if new.customer_id is null and new.conversation_id is not null then
    select customer_id into new.customer_id from public.crm_conversations where id = new.conversation_id;
  end if;
  return new;
end $$;
drop trigger if exists crm_tasks_validate on public.crm_follow_up_tasks;
create trigger crm_tasks_validate before insert or update on public.crm_follow_up_tasks
  for each row execute function public.crm_tasks_validate();

create or replace function public.crm_sync_next_action(p_conversation_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t record;
begin
  if p_conversation_id is null then return; end if;
  select title, task_type, due_at into t from public.crm_follow_up_tasks
   where conversation_id = p_conversation_id and status in ('pendiente','en_curso')
   order by due_at asc limit 1;
  update public.crm_conversations c
     set next_action = t.title, next_action_type = t.task_type, next_action_at = t.due_at
   where c.id = p_conversation_id
     and (c.next_action is distinct from t.title or c.next_action_type is distinct from t.task_type
          or c.next_action_at is distinct from t.due_at);
end $$;

create or replace function public.crm_tasks_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.crm_sync_next_action(case when tg_op = 'DELETE' then old.conversation_id else new.conversation_id end);
  if tg_op = 'UPDATE' and new.status = 'completada' and old.status <> 'completada' then
    insert into public.crm_activities (conversation_id, customer_id, actor_id, activity_type, summary, payload)
    values (new.conversation_id, new.customer_id, auth.uid(), 'tarea_completada', new.title || ': ' || coalesce(new.result, ''),
            jsonb_build_object('task_id', new.id, 'task_type', new.task_type));
  end if;
  return null;
end $$;
drop trigger if exists crm_tasks_after on public.crm_follow_up_tasks;
create trigger crm_tasks_after after insert or update or delete on public.crm_follow_up_tasks
  for each row execute function public.crm_tasks_after();

-- Completar un seguimiento y definir el siguiente en una sola operación.
create or replace function public.crm_complete_task(
  p_task_id uuid, p_result text,
  p_next_type text default null, p_next_title text default null, p_next_due timestamptz default null,
  p_exception text default null)
returns uuid language plpgsql set search_path = public as $$
declare v_task record; v_new uuid;
begin
  select * into v_task from public.crm_follow_up_tasks where id = p_task_id for update;
  if not found then raise exception 'Seguimiento no encontrado o sin acceso'; end if;
  if coalesce(btrim(p_result), '') = '' then raise exception 'Indica el resultado del seguimiento'; end if;
  if p_next_type is not null then
    insert into public.crm_follow_up_tasks (conversation_id, customer_id, task_type, title, assigned_to, due_at, priority)
    values (v_task.conversation_id, v_task.customer_id, p_next_type,
            coalesce(p_next_title, (select label from public.crm_task_types where code = p_next_type)),
            v_task.assigned_to,
            coalesce(p_next_due, now() + make_interval(mins => (select default_due_minutes from public.crm_task_types where code = p_next_type))),
            v_task.priority)
    returning id into v_new;
  elsif p_exception is not null and v_task.conversation_id is not null then
    update public.crm_conversations set next_action_exception = p_exception where id = v_task.conversation_id;
  end if;
  update public.crm_follow_up_tasks set status = 'completada', result = p_result where id = p_task_id;
  return v_new;
end $$;

-- ---------------------------------------------------------------------
-- 6. Mensajes: actualizan la conversación (DEFINER)
-- ---------------------------------------------------------------------
create or replace function public.crm_messages_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c record;
  v_closed boolean;
  v_preview text := left(coalesce(nullif(btrim(new.body), ''), '[' || new.message_type || ']'), 140);
  v_new_status text;
  v_owner uuid;
begin
  select * into c from public.crm_conversations where id = new.conversation_id for update;
  select is_closed into v_closed from public.crm_chat_statuses where code = c.chat_status;

  if new.direction = 'entrante' then
    v_new_status := case
      when c.chat_status in ('spam','duplicado') then c.chat_status
      when v_closed or c.chat_status = 'pausado' then 'reabierto'
      when c.chat_status = 'en_espera_cliente' then 'en_atencion'
      when c.chat_status in ('abierto','en_atencion','en_espera_interna') then c.chat_status
      when c.chat_status = 'nuevo' then 'nuevo'
      else 'sin_leer' end;
    -- Cliente vuelve a escribir y no hay nada pendiente: primero crear "responder" (la próxima acción),
    -- luego actualizar la conversación (así nunca queda activa sin próxima acción).
    if v_new_status not in ('spam','duplicado') and not exists (
      select 1 from public.crm_follow_up_tasks where conversation_id = c.id and status in ('pendiente','en_curso')) then
      insert into public.crm_follow_up_tasks (conversation_id, customer_id, task_type, title, assigned_to, due_at, priority, is_system)
      values (c.id, c.customer_id, 'primera_respuesta', 'Responder al cliente', c.assigned_to,
              now() + make_interval(mins => (select sla_first_response_minutes from public.crm_priorities where code = c.priority)),
              c.priority, true);
    end if;
    update public.crm_conversations set
      chat_status = v_new_status,
      first_inbound_at = coalesce(first_inbound_at, new.sent_at),
      last_inbound_at = greatest(coalesce(last_inbound_at, new.sent_at), new.sent_at),
      last_message_at = greatest(coalesce(last_message_at, new.sent_at), new.sent_at),
      last_message_preview = v_preview,
      unread_count = unread_count + 1,
      next_action_exception = case when next_action_at is not null then null else next_action_exception end,
      contact_name = coalesce(contact_name, (new.raw ->> 'contact_name'))
    where id = c.id;
  else
    v_owner := coalesce(c.assigned_to, new.staff_id);
    v_new_status := case
      when c.chat_status in ('nuevo','sin_leer','pendiente_primera_respuesta','reabierto','abierto')
        then case when v_owner is not null then 'en_atencion' else 'abierto' end
      else c.chat_status end;
    -- Primero se crea "definir próxima acción" si responder era lo único pendiente.
    if exists (select 1 from public.crm_follow_up_tasks where conversation_id = c.id
                 and status in ('pendiente','en_curso') and task_type = 'primera_respuesta')
       and not exists (select 1 from public.crm_follow_up_tasks where conversation_id = c.id
                 and status in ('pendiente','en_curso') and task_type <> 'primera_respuesta') then
      insert into public.crm_follow_up_tasks (conversation_id, customer_id, task_type, title, assigned_to, due_at, priority, is_system)
      values (c.id, c.customer_id, 'definir_proxima_accion', 'Definir próxima acción', v_owner, now() + interval '2 hours', c.priority, true);
    end if;
    update public.crm_follow_up_tasks set status = 'completada',
           result = 'Respondido ' || to_char(new.sent_at at time zone 'America/Santiago', 'DD-MM HH24:MI'),
           completed_by = new.staff_id
     where conversation_id = c.id and status in ('pendiente','en_curso') and task_type = 'primera_respuesta';
    update public.crm_conversations set
      assigned_to = v_owner,
      chat_status = v_new_status,
      first_response_at = case when first_response_at is null and first_inbound_at is not null then new.sent_at else first_response_at end,
      last_outbound_at = greatest(coalesce(last_outbound_at, new.sent_at), new.sent_at),
      last_message_at = greatest(coalesce(last_message_at, new.sent_at), new.sent_at),
      last_message_preview = v_preview,
      unread_count = 0
    where id = c.id;
  end if;
  return null;
end $$;
drop trigger if exists crm_messages_after on public.crm_messages;
create trigger crm_messages_after after insert on public.crm_messages
  for each row execute function public.crm_messages_after();

