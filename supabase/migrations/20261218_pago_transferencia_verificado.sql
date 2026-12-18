-- Transferencias falsas: el pago por transferencia o Mercado Pago vale solo cuando Emir ve la plata abonada
-- en la cuenta, nunca por el comprobante que manda el cliente.
-- 1) venta_equipo_anotar: el texto de aprobación lo dice claro, y una venta solo se considera "ya estaba en caja"
--    si en la caja hay una venta del mismo día, mismo monto y MISMO medio de pago (antes bastaba el monto: una
--    transferencia no confirmada podía quedar ligada a un pago en efectivo de igual monto).
-- 2) ventas_equipo_lista: mientras Emir no confirma, una venta por transferencia o Mercado Pago se muestra como
--    "pago por confirmar: NO ENTREGAR".
-- Reversible con supabase/rollback/20261218_pago_transferencia_verificado_rollback.sql

create or replace function public.venta_equipo_anotar(p_product_id bigint, p_descripcion text, p_monto integer, p_metodo text, p_origen text, p_cliente_nombre text default null::text, p_cliente_telefono text default null::text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare pr products; pros prospectos; v ventas_equipo; tn text; d text; cuenta text; tid bigint; txid bigint; quien text;
  hoy date := (now() at time zone 'America/Santiago')::date;
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  if p_metodo is null or p_metodo not in ('efectivo', 'transferencia', 'mercadopago') then raise exception 'Elige cómo pagó'; end if;
  if p_product_id is not null then
    select * into pr from products where id = p_product_id and deleted_at is null;
    if pr.id is null then raise exception 'No encontré esa pieza'; end if;
    d := concat_ws(' · ', trim(concat_ws(' ', pr.sku, pr.name)), nullif(trim(p_descripcion), ''));
  else
    d := nullif(trim(p_descripcion), '');
  end if;
  d := left(d, 200);
  if d is null or char_length(d) < 3 then raise exception 'Escribe qué se vendió o elige la pieza'; end if;
  if p_monto is null or p_monto < 500 then raise exception 'Falta el monto'; end if;
  if exists (select 1 from ventas_equipo where fecha = hoy and monto = p_monto and product_id is not distinct from p_product_id
             and created_at > now() - interval '15 minutes') then
    raise exception 'Esa venta ya está anotada (misma pieza y monto hace menos de 15 minutos)';
  end if;
  tn := nullif(right(regexp_replace(coalesce(p_cliente_telefono, ''), '\D', '', 'g'), 9), '');
  if tn is not null then
    select * into pros from prospectos x where x.tel_norm = tn
      and x.created_at > now() - case when x.tipo = 'taller' then interval '90 days' else interval '30 days' end;
  end if;
  insert into ventas_equipo (creado_por, product_id, descripcion, monto, metodo, origen, cliente_nombre, cliente_telefono, prospecto_id, traido_por)
  values (auth.uid(), p_product_id, d, p_monto, p_metodo, p_origen, nullif(trim(p_cliente_nombre), ''), nullif(trim(p_cliente_telefono), ''), pros.id, pros.creado_por)
  returning * into v;

  select t.id into txid from finance.transactions t join finance.postings p on p.transaction_id = t.id join finance.accounts a on a.id = p.account_id
   where t.op_type in ('venta', 'venta_credito') and a.type = 'income' and -p.amount = p_monto and t.occurred_on = hoy
     and t.payment_method = p_metodo
     and not exists (select 1 from finance.transactions r where r.reverses_id = t.id)
     and not exists (select 1 from ventas_equipo x where x.finance_tx = t.id)
   order by t.id limit 1;
  if txid is not null then
    update ventas_equipo set estado = 'ya_estaba', finance_tx = txid where id = v.id;
    return jsonb_build_object('id', v.id, 'estado', 'ya_estaba', 'traido_por', case when pros.id is not null then public.staff_nombre(pros.creado_por) end);
  end if;

  cuenta := case p_metodo when 'efectivo' then 'DES-CAJA' when 'mercadopago' then 'DES-MP' else 'DES-BANCO' end;
  quien := public.staff_nombre(auth.uid());
  insert into agente_tareas (agente, accion, entidad_tipo, entidad_id, requiere_aprobacion, estado_aprobacion, salida, propuesta)
  values ('finanzas', 'registrar_venta_caja', 'venta_equipo', v.id::text, true, 'pendiente',
          jsonb_build_object('venta_equipo_id', v.id, 'total', p_monto, 'metodo', p_metodo, 'cuenta', cuenta, 'fecha', hoy,
                             'descripcion', left('Venta ' || d, 180), 'product_id', p_product_id, 'anotada_por', quien),
          case when p_metodo <> 'efectivo' then '⛔ PAGO POR CONFIRMAR. ' else '' end
          || quien || ' anotó una venta: "' || d || '" · ' || fmt_clp(p_monto) || ' · ' || p_metodo
          || coalesce(' · cliente ' || v.cliente_nombre, '')
          || '. Al aprobar se anota en la caja (' || cuenta || ') contra Ventas de repuestos y se propone marcar la pieza vendida.'
          || case when p_metodo = 'transferencia' then ' Apruébala SOLO si viste la plata abonada en la app del banco (movimientos de la cuenta). La foto, el PDF o el correo del comprobante que manda el cliente NO sirven: se falsifican. Mientras no apruebes, el equipo ve "NO ENTREGAR".'
                  when p_metodo = 'mercadopago' then ' Apruébala SOLO si el pago aparece aprobado en tu cuenta de Mercado Pago (no por una captura del cliente). Mientras no apruebes, el equipo ve "NO ENTREGAR".'
                  else '' end
          || ' Si ya la anotaste por Telegram, recházala.')
  returning id into tid;
  update ventas_equipo set tarea_id = tid where id = v.id;
  perform notificar(case when p_metodo <> 'efectivo' then '⛔ Pago por confirmar · ' else '🧾 Venta anotada por ' end || quien,
                    left(d, 70) || ' · ' || fmt_clp(p_monto)
                    || case when p_metodo <> 'efectivo' then '. Revisa que la plata esté en la cuenta antes de aprobar; la pieza no se entrega hasta entonces.' else '. ¿La paso a la caja?' end,
                    '/admin/equipo-ia.html#aprobaciones', 'venta_equipo:' || v.id);
  return jsonb_build_object('id', v.id, 'estado', 'propuesta', 'traido_por', case when pros.id is not null then public.staff_nombre(pros.creado_por) end);
end $function$;

create or replace function public.ventas_equipo_lista(p_dias integer default 7)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', v.id, 'fecha', v.created_at, 'descripcion', v.descripcion, 'monto', v.monto, 'metodo', v.metodo, 'origen', v.origen,
      'cliente', v.cliente_nombre, 'quien', public.staff_nombre(v.creado_por),
      'traido_por', case when v.traido_por is not null then public.staff_nombre(v.traido_por) end,
      'estado', case when v.estado = 'ya_estaba' then 'ya estaba en caja'
                     when v.finance_tx is not null then 'en caja'
                     when t.estado_aprobacion = 'rechazada' then 'rechazada'
                     when v.metodo <> 'efectivo' then 'pago por confirmar: NO ENTREGAR'
                     else 'esperando a Emir' end) order by v.created_at desc)
    from (select * from ventas_equipo where created_at > now() - make_interval(days => greatest(p_dias, 1)) order by created_at desc limit 60) v
    left join agente_tareas t on t.id = v.tarea_id), '[]'::jsonb);
end $function$;

-- Permisos iguales a los de producción: solo usuarios con sesión (y el servicio).
revoke execute on function public.venta_equipo_anotar(bigint, text, integer, text, text, text, text) from public, anon;
revoke execute on function public.ventas_equipo_lista(integer) from public, anon;
grant execute on function public.venta_equipo_anotar(bigint, text, integer, text, text, text, text) to authenticated, service_role;
grant execute on function public.ventas_equipo_lista(integer) to authenticated, service_role;

-- 3) Conocimiento de los bots: la regla de oro 3 ya no acepta el comprobante como prueba de pago.
update public.conocimiento_agentes
   set contenido = replace(contenido,
         '3. Nunca confirmar un pago sin comprobante revisado por Emir.',
         '3. Nunca confirmar un pago: vale solo cuando Emir ve el abono en la cuenta del banco (la foto, el PDF o el correo del comprobante no bastan, se falsifican). La pieza no se entrega ni se despacha antes.')
 where clave = 'reglas_de_oro'
   and contenido like '%3. Nunca confirmar un pago sin comprobante revisado por Emir.%';
