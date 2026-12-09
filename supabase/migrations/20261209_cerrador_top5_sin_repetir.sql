-- 09-12 · Cerrador: 5 mejores propuestas por corrida, sin repetir, con el dominio vigente.
-- PREPARADA, NO APLICADA. La aplica el orquestador después de revisarla.
--
-- Qué se confirmó con datos antes de tocar (agente_tareas, agente = 'cerrador', 09-12 13:48 UTC):
--   · 195 borradores de mensaje desde el 27-11: 88 vencidos, 46 rechazados, 61 pendientes, 0 aprobados o enviados.
--   · Repetición: 61 de 70 conversaciones recibieron 2 o más propuestas; 53 de esas 61 siempre con el mismo texto.
--     Causa: la regla R3 vence el borrador a las 72 h y la corrida siguiente lo vuelve a crear (los 27 de hoy son
--     las mismas 27 conversaciones del 05-12).
--   · Volumen: 4 a 30 borradores por corrida. El tope real era el "limit 30" de cerrador_revisar_h.
--     El 20 de cerrador_revisar() son HORAS de silencio (p_horas), no cantidad: por eso cerrador_revisar() NO cambia.
--   · Filtros: hoy pasan el filtro 5 conversaciones perdidas o archivadas (venta_perdida sin closed_at, que entran
--     por categoria_wa) y 3 de grúas; ocupaban cupos aunque cerrador_mensaje descartara después una parte.
--   · Textos: 3 enlaces fijos a autopartschile.cl en cerrador_mensaje (2 de los borradores los traen, 1 pendiente).
--
-- Qué cambia:
--   1) cerrador_revisar_h(p_horas): tope de 5 propuestas por corrida (mensajes + cierres). Orden: intención de
--      compra (pago pendiente > quiere comprar > negociación u objeción > cotización vista > cotización enviada),
--      después valor (precio cotizado, precio fijado de la pieza o valor potencial) y después actividad más reciente.
--      Las que cerrador_mensaje descarta ("esperar") no gastan cupo.
--   2) No repite: se mantiene "nada pendiente para la conversación" y "46 h entre propuestas"; se agrega que no
--      vuelve a proponer si la última propuesta de mensaje (del cerrador o del seguimiento) venció o fue rechazada
--      hace menos de 7 días, salvo que el cliente haya escrito después de esa propuesta.
--   3) Fuera de la selección: etapas ganadas o perdidas (crm_sales_stages.is_won / is_lost), chats cerrados
--      (crm_chat_statuses.is_closed), categoria_wa venta_cerrada o chat_cerrado, archivadas, duplicadas, grúas
--      (negocio = 'gruas' o la palabra en pieza o vehículo) y el número terminado en 8418 6540.
--   4) cerrador_mensaje: enlaces a desarmaduriasaravia.cl; en piezas eléctricas la frase exacta "se prueba antes de
--      la entrega y se le envía video" (se suman alzavidrio y bomba de bencina, igual que admin/promo-auto.js);
--      la objeción de precio deja de decir "consulté con el encargado", que nadie hizo.
--
-- No cambia: firmas, SECURITY DEFINER, search_path = public, dueño ni permisos (CREATE OR REPLACE los conserva:
-- postgres y service_role con EXECUTE; anon y authenticated sin acceso). No toca datos: no vence ni borra los
-- borradores que ya existen. Sigue escribiendo next_action / next_action_at en la conversación propuesta, como antes.
-- Efecto esperado al aplicarla: las 61 conversaciones con borrador pendiente no se vuelven a proponer hasta 7 días
-- después de que venzan (desde el 17-12), salvo que el cliente escriba.
-- Rollback: definiciones vigentes guardadas en pendientes/rollback_cerrador.sql del scratchpad de la sesión del 09-12.

-- Seguro: si alguien cambió estas funciones después del 09-12, la migración se detiene y no pisa nada.
do $guard$
declare h text; m text;
begin
  h := md5(pg_get_functiondef('public.cerrador_revisar_h(integer)'::regprocedure));
  m := md5(pg_get_functiondef('public.cerrador_mensaje(uuid,integer)'::regprocedure));
  if h <> '010439614b626de946e1a8e322bb1871' and strpos(pg_get_functiondef('public.cerrador_revisar_h(integer)'::regprocedure), 'cerrador top 5 sin repetir') = 0 then
    raise exception 'cerrador_revisar_h cambió desde el 09-12 (md5 %): revisar antes de aplicar', h;
  end if;
  if m <> '31848d9896421bfcd5e2a83c673176ff' and strpos(pg_get_functiondef('public.cerrador_mensaje(uuid,integer)'::regprocedure), 'desarmaduriasaravia.cl/repuesto/') = 0 then
    raise exception 'cerrador_mensaje cambió desde el 09-12 (md5 %): revisar antes de aplicar', m;
  end if;
end $guard$;

CREATE OR REPLACE FUNCTION public.cerrador_revisar_h(p_horas integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- p_horas = horas de silencio desde nuestro último mensaje (el cron pasa 20). NO es el tope de propuestas.
-- 09-12 (cerrador top 5 sin repetir):
--  · Tope: 5 propuestas por corrida. Orden: intención de compra, valor, actividad más reciente.
--  · No repite: salta la conversación con una propuesta pendiente, y la que tuvo su última propuesta de mensaje
--    (del cerrador o del seguimiento) vencida o rechazada hace menos de 7 días sin mensaje nuevo del cliente.
--  · Fuera: perdidas, ganadas, cerradas, archivadas, duplicadas, grúas y el número que Emir pidió no contactar.
declare r record; tope constant int := 5; n_msg int := 0; n_cierre int := 0; n_esp int := 0; n_cand int := 0;
        toques int; d jsonb; link text; dig text; tid bigint;
        hoy constant date := (now() at time zone 'America/Santiago')::date;
begin
  for r in
    select c.*, count(*) over () as candidatas
      from crm_conversations c
      left join crm_sales_stages st on st.code = c.sales_stage
      left join crm_chat_statuses cs on cs.code = c.chat_status
      left join products p on p.id = c.product_id
      left join lateral (
        select t.estado_aprobacion, t.created_at, t.decidido_at
          from agente_tareas t
         where t.agente in ('cerrador', 'seguimiento') and t.entidad_tipo = 'crm_conversation' and t.entidad_id = c.id::text
           and t.accion in ('proponer_mensaje', 'proponer_cierre')
         order by t.created_at desc, t.id desc limit 1) u on true
     where c.deleted_at is null and c.closed_at is null
       -- fuera: archivadas, duplicadas, ganadas, perdidas y chats cerrados
       and c.wa_archivado_at is null and c.duplicate_of is null
       and not coalesce(st.is_won, false) and not coalesce(st.is_lost, false)
       and not coalesce(cs.is_closed, false)
       and coalesce(c.categoria_wa, '') not in ('venta_cerrada', 'chat_cerrado')
       -- fuera: grúas (precio y disponibilidad los da Emir) y el número que no se contacta
       and c.negocio is distinct from 'gruas'
       and coalesce(c.pieza_buscada, '') !~* 'gr[uú]a' and coalesce(c.vehiculo_buscado, '') !~* 'gr[uú]a'
       and regexp_replace(coalesce(c.contact_phone, ''), '\D', '', 'g') not like '%84186540'
       and regexp_replace(coalesce(c.external_thread_id, ''), '\D', '', 'g') not like '%84186540%'
       and (c.sales_stage in ('cotizacion_enviada','cotizacion_vista','negociacion','objecion_precio','objecion_calidad','objecion_compatibilidad','esperando_decision','intencion_compra','pago_pendiente')
            or c.categoria_wa in ('lead_caliente','cotizacion_enviada','pago_pendiente','producto_reservado'))
       and (c.last_inbound_at is null or c.last_outbound_at is null or c.last_outbound_at >= c.last_inbound_at)
       and coalesce(c.last_outbound_at, c.updated_at, c.started_at) < now() - make_interval(hours => p_horas)
       -- no repetir: nada pendiente para esta conversación (de ningún agente) y 46 h entre propuestas del cerrador
       and not exists (select 1 from agente_tareas t where t.entidad_tipo = 'crm_conversation' and t.entidad_id = c.id::text and t.estado_aprobacion = 'pendiente')
       and not exists (select 1 from agente_tareas t where t.agente = 'cerrador' and t.entidad_id = c.id::text and t.created_at > now() - interval '46 hours')
       -- no repetir: última propuesta (cerrador o seguimiento) vencida (72 h, regla R3) o rechazada hace menos de 7 días y el cliente no ha escrito después
       and not coalesce(
             u.estado_aprobacion in ('expirada', 'rechazada')
             and (coalesce(u.decidido_at, u.created_at + case when u.estado_aprobacion = 'expirada' then interval '72 hours' else interval '0 hours' end)
                  at time zone 'America/Santiago')::date > hoy - 7
             and coalesce(greatest(c.last_inbound_at,
                                   (select max(m.sent_at) from crm_messages m where m.conversation_id = c.id and m.direction = 'entrante')),
                          '-infinity'::timestamptz) <= u.created_at,
             false)
     order by
       case coalesce(case when c.categoria_wa in ('pago_pendiente','producto_reservado','lead_caliente') then c.categoria_wa end, c.sales_stage)
         when 'pago_pendiente' then 1
         when 'producto_reservado' then 2 when 'intencion_compra' then 2 when 'lead_caliente' then 2
         when 'negociacion' then 3 when 'esperando_decision' then 3
         when 'objecion_precio' then 3 when 'objecion_compatibilidad' then 3 when 'objecion_calidad' then 3
         when 'cotizacion_vista' then 4
         when 'cotizacion_enviada' then 5
         else 9 end,
       coalesce(nullif(c.precio_cotizado, 0), case when p.precio_estado = 'fijado' and p.price_sale > 0 then p.price_sale end, nullif(c.potential_value, 0)) desc nulls last,
       greatest(c.last_inbound_at, c.last_outbound_at, c.last_message_at) desc nulls last,
       c.started_at desc nulls last, c.id
  loop
    exit when n_msg + n_cierre >= tope;
    n_cand := r.candidatas;
    select count(*) into toques from agente_tareas where agente = 'cerrador' and accion = 'proponer_mensaje' and entidad_id = r.id::text and estado_aprobacion in ('aprobada','editada','ejecutada');
    d := public.cerrador_mensaje(r.id, toques);
    if d->>'accion' = 'cerrar_perdido' then
      insert into agente_tareas (agente, accion, entidad_tipo, entidad_id, requiere_aprobacion, estado_aprobacion, propuesta, salida)
      values ('cerrador', 'proponer_cierre', 'crm_conversation', r.id::text, true, 'pendiente',
              'Cerrar como PERDIDO (cliente_dejo_de_responder): ' || coalesce(r.contact_name, r.contact_phone, left(r.id::text, 8)) || ' · ' || coalesce(r.pieza_buscada, r.sales_stage) || '. Ya recibió ' || toques || ' mensajes de cierre sin responder.',
              jsonb_build_object('motivo_perdida', 'cliente_dejo_de_responder', 'toques', toques));
      n_cierre := n_cierre + 1;
    elsif d->>'accion' = 'enviar_mensaje' then
      dig := regexp_replace(coalesce(r.contact_phone, ''), '\D', '', 'g');
      if dig <> '' then dig := case when dig like '56%' then dig when length(dig) = 9 then '56' || dig when length(dig) = 8 then '569' || dig else dig end; link := 'https://wa.me/' || dig || '?text=' || public.url_encode(d->>'texto'); else link := null; end if;
      insert into agente_tareas (agente, accion, entidad_tipo, entidad_id, requiere_aprobacion, estado_aprobacion, propuesta, salida)
      values ('cerrador', 'proponer_mensaje', 'crm_conversation', r.id::text, true, 'pendiente',
              coalesce(r.contact_name, r.contact_phone, 'Cliente') || ' (' || r.channel_code || ') · toque ' || (toques + 1) || ' · ' || (d->>'motivo') || E'\n\nMENSAJE:\n' || (d->>'texto'),
              jsonb_build_object('mensaje', d->>'texto', 'wa_link', link, 'canal', r.channel_code, 'telefono', r.contact_phone, 'etapa', d->>'etapa', 'toque', toques + 1, 'precio', d->'precio'))
      returning id into tid;
      update crm_conversations set next_action = 'Cerrador: ' || (d->>'motivo'), next_action_at = now() + interval '2 days' where id = r.id;
      n_msg := n_msg + 1;
    else n_esp := n_esp + 1; end if;
  end loop;
  insert into agente_tareas (agente, accion, salida) values ('cerrador', 'revisar_cierres', jsonb_build_object('mensajes', n_msg, 'cierres', n_cierre, 'esperar', n_esp, 'candidatas', n_cand, 'tope', tope));
  if n_msg + n_cierre > 0 then perform notificar('🤝 Cerrador', n_msg || ' mensajes de cierre y ' || n_cierre || ' cierres propuestos. Revísalos en Aprobaciones.', '/admin/equipo-ia.html#aprobaciones', 'cerrador:' || (now() at time zone 'America/Santiago')::date); end if;
  return jsonb_build_object('mensajes', n_msg, 'cierres', n_cierre, 'esperar', n_esp, 'candidatas', n_cand, 'tope', tope);
end $function$;

CREATE OR REPLACE FUNCTION public.cerrador_mensaje(p_conv uuid, p_toque integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- Reglas (29-11, Emir): nunca precio ni stock inventado; "garantía" solo en piezas mecánicas/carrocería;
-- disponibilidad solo se afirma si la pieza está vinculada y disponible; grúas, archivados y precios raros no se tocan.
-- 04-12 (Emir): se reserva solo con abono recibido en la cuenta; antes se ofrece videollamada o video.
-- 09-12: enlaces al dominio vigente desarmaduriasaravia.cl; en eléctricas "se prueba antes de la entrega y se le envía video";
-- en objeción de precio no se afirma una consulta que nadie hizo.
declare c crm_conversations; p products; nombre text; hola text; pieza text; precio numeric; gar text; unica boolean := false;
        m text; motivo text; etapa text; datos_tr text; electrica boolean; ficha text; vinculada boolean;
begin
  select * into c from crm_conversations where id = p_conv;
  if c.id is null then return jsonb_build_object('accion', 'esperar', 'motivo', 'conversación no existe', 'texto', ''); end if;
  if c.wa_archivado_at is not null then
    return jsonb_build_object('accion', 'esperar', 'motivo', 'chat archivado por Emir: no contactar', 'texto', '');
  end if;
  if c.negocio = 'gruas' or coalesce(c.pieza_buscada, '') ~* 'gr[uú]a' then
    return jsonb_build_object('accion', 'esperar', 'motivo', 'grúa: precio y disponibilidad los da Emir', 'texto', '');
  end if;
  if nullif(c.precio_cotizado, 0) is not null and c.precio_cotizado < 1000 then
    return jsonb_build_object('accion', 'esperar', 'motivo', 'precio cotizado raro (' || c.precio_cotizado || '): revisar en el chat', 'texto', '');
  end if;
  nombre := split_part(btrim(coalesce(c.contact_name, '')), ' ', 1);
  if nombre = '' or nombre ~ '^[+0-9]' or length(nombre) < 2 or length(nombre) > 10 or lower(nombre) !~ '[aeiouáéíóú]'
     or lower(nombre) ~ '(servic|taller|automot|repuest|client|motor|auto|color|homocin|spa$|ltda|grua|grúa|desarm|mec[aá]nic|^sr|^sra|^don$)' then nombre := null;
  else nombre := initcap(nombre); end if;
  hola := 'Hola' || coalesce(' ' || nombre, '') || ',';
  if c.product_id is not null then select * into p from products where id = c.product_id; end if;
  if p.id is not null and (p.deleted_at is not null or p.part_status in ('vendida','no_disponible') or coalesce(p.stock, 0) <= 0 or not coalesce(p.is_active, false)) then
    return jsonb_build_object('accion', 'esperar', 'motivo', 'la pieza ya no está disponible', 'texto', '');
  end if;
  vinculada := p.id is not null;
  pieza := coalesce(p.name, nullif(btrim(c.pieza_buscada), ''), 'el repuesto');
  precio := coalesce(nullif(c.precio_cotizado, 0), case when p.precio_estado = 'fijado' and p.price_sale > 0 then p.price_sale end);
  electrica := public.es_electrica(pieza) or pieza ~* '(foco|faro|[oó]ptico|neblinero|fusible|m[oó]dulo|bcm|ecu|computador|airbag|radio|tablero|alzavidrio|bomba de bencina)';
  gar := case when electrica then 'se prueba antes de la entrega y se le envía video' else 'tiene 7 días de garantía' end;
  unica := vinculada and coalesce(p.stock, 0) = 1;
  ficha := case when vinculada and coalesce(p.slug, '') <> '' then ' Ficha con fotos: https://desarmaduriasaravia.cl/repuesto/' || p.slug else '' end;
  etapa := coalesce(case when c.categoria_wa in ('pago_pendiente','producto_reservado','lead_caliente') then c.categoria_wa end, c.sales_stage);
  select nullif(btrim(value #>> '{}'), '') into datos_tr from crm_settings where key = 'datos_transferencia';
  if p_toque >= 2 then
    return jsonb_build_object('accion', 'cerrar_perdido', 'motivo', 'cliente_dejo_de_responder', 'etapa', etapa, 'texto', '');
  end if;
  if etapa = 'pago_pendiente' then
    motivo := 'pago pendiente';
    m := hola || ' sobre ' || pieza || ': ¿qué le falta para decidir? Si es confirmar que le sirve, verla por videollamada o el envío, lo vemos al tiro. Si ya transfirió, me manda el comprobante por aquí (la pieza queda reservada cuando el abono está en nuestra cuenta).';
  elsif etapa in ('intencion_compra', 'lead_caliente', 'producto_reservado') then
    motivo := 'quiere comprar: pedir el pago';
    if vinculada and precio is not null then
      m := hola || ' el repuesto (' || pieza || ') sigue disponible a ' || public.fmt_clp(precio) || '. Antes de pagar se lo mostramos por videollamada; queda reservado solo cuando el abono está recibido en nuestra cuenta.' || ficha ||
           ' Puede pagar con tarjeta o Webpay en desarmaduriasaravia.cl, o por transferencia a los RUT de desarmaduriasaravia.cl/metodos-de-pago. ¿A qué hora le acomoda la videollamada?';
    elsif precio is not null then
      m := hola || ' sobre ' || pieza || ' que le cotizamos en ' || public.fmt_clp(precio) || ': le confirmo que siga disponible y se lo mostramos por videollamada antes de pagar. ¿Lo sigue necesitando?';
    else
      m := hola || ' sobre ' || pieza || ': reviso disponibilidad y le confirmo precio y fotos a la brevedad. ¿Lo sigue necesitando?';
    end if;
  elsif etapa = 'objecion_precio' then
    motivo := 'objeción de precio';
    m := hola || ' sobre ' || pieza || ': si tiene otra cotización o un valor en mente, me lo cuenta y lo reviso con el encargado. ¿Lo sigue necesitando?';
  elsif etapa = 'objecion_compatibilidad' then
    motivo := 'duda de compatibilidad';
    m := hola || ' para confirmar que ' || pieza || ' le sirve, ¿me manda la patente, el VIN o una foto del número de parte?';
  elsif etapa = 'objecion_calidad' then
    motivo := 'duda de estado o calidad';
    m := hola || ' le puedo mandar fotos o un video de ' || pieza || ' antes de que decida. ¿Se lo mando hoy?';
  elsif etapa in ('cotizacion_enviada', 'cotizacion_vista', 'esperando_decision', 'negociacion') then
    if p_toque = 0 then
      motivo := 'cotización sin respuesta';
      if vinculada and precio is not null then
        m := hola || ' ¿pudo ver lo de ' || pieza || '? Quedó en ' || public.fmt_clp(precio) || ', original y ' || gar || '.' || ficha ||
             case when unica then ' Es la única que tenemos de ese auto.' else '' end || ' ¿Se lo mostramos por videollamada?';
      elsif precio is not null then
        m := hola || ' ¿pudo ver lo de ' || pieza || '? Se lo cotizamos en ' || public.fmt_clp(precio) || '. Si todavía lo necesita, le confirmo que siga disponible. ¿Lo sigue buscando?';
      else
        m := hola || ' ¿pudo ver lo de ' || pieza || '? Si todavía lo necesita, le confirmo disponibilidad y precio al tiro. ¿Lo sigue buscando?';
      end if;
    else
      motivo := 'segundo toque: diagnosticar qué frena';
      m := hola || ' no quiero molestarle: ¿qué le frena con ' || pieza || ', el precio, el envío o la duda de si calza?';
    end if;
  else
    return jsonb_build_object('accion', 'esperar', 'motivo', 'etapa sin mensaje de cierre', 'etapa', etapa, 'texto', '');
  end if;
  return jsonb_build_object('accion', 'enviar_mensaje', 'motivo', motivo, 'etapa', etapa, 'texto', m, 'precio', precio, 'pieza', pieza);
end $function$;

-- Verificación: los permisos deben quedar igual que antes (si no, la migración falla entera y no cambia nada).
do $check$
declare f regprocedure;
begin
  foreach f in array array['public.cerrador_revisar_h(integer)'::regprocedure, 'public.cerrador_mensaje(uuid,integer)'::regprocedure, 'public.cerrador_revisar()'::regprocedure] loop
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute')
       or not has_function_privilege('service_role', f, 'execute') then
      raise exception 'permisos inesperados en %', f;
    end if;
    if not (select p.prosecdef and p.proconfig = array['search_path=public'] from pg_proc p where p.oid = f) then
      raise exception 'SECURITY DEFINER o search_path inesperado en %', f;
    end if;
  end loop;
end $check$;
