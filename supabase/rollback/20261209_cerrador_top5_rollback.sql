-- ROLLBACK de 20261209_cerrador_top5_sin_repetir.sql
-- Definiciones VIGENTES en producción (proyecto zlyforhywunqhitrdreo) leídas con pg_get_functiondef el 09-12-2026,
-- antes de aplicar la migración. Copia byte a byte, verificada con md5(pg_get_functiondef(oid)):
--   public.cerrador_revisar_h(integer)   md5 010439614b626de946e1a8e322bb1871  (4051 bytes)
--   public.cerrador_mensaje(uuid,integer) md5 31848d9896421bfcd5e2a83c673176ff  (6860 bytes)
-- public.cerrador_revisar() NO se reemplaza en la migración (el 20 que pasa son HORAS de silencio, no el tope);
--   su definición vigente es: select public.cerrador_revisar_h(20)   md5 49e725038d5f6d5b22c7a6bcb0a5f292
-- CREATE OR REPLACE conserva dueño y permisos (postgres=X, service_role=X; sin anon ni authenticated).
-- Para volver atrás: ejecutar este archivo completo.

begin;

CREATE OR REPLACE FUNCTION public.cerrador_revisar_h(p_horas integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r record; n_msg int := 0; n_cierre int := 0; n_esp int := 0; toques int; d jsonb; link text; dig text; tid bigint;
begin
  for r in
    select c.* from crm_conversations c
     where c.deleted_at is null and c.closed_at is null
       and (c.sales_stage in ('cotizacion_enviada','cotizacion_vista','negociacion','objecion_precio','objecion_calidad','objecion_compatibilidad','esperando_decision','intencion_compra','pago_pendiente')
            or c.categoria_wa in ('lead_caliente','cotizacion_enviada','pago_pendiente','producto_reservado'))
       and (c.last_inbound_at is null or c.last_outbound_at is null or c.last_outbound_at >= c.last_inbound_at)
       and coalesce(c.last_outbound_at, c.updated_at, c.started_at) < now() - make_interval(hours => p_horas)
       and not exists (select 1 from agente_tareas t where t.entidad_tipo = 'crm_conversation' and t.entidad_id = c.id::text and t.estado_aprobacion = 'pendiente')
       and not exists (select 1 from agente_tareas t where t.agente = 'cerrador' and t.entidad_id = c.id::text and t.created_at > now() - interval '46 hours')
     order by c.precio_cotizado desc nulls last, c.last_outbound_at limit 30
  loop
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
  insert into agente_tareas (agente, accion, salida) values ('cerrador', 'revisar_cierres', jsonb_build_object('mensajes', n_msg, 'cierres', n_cierre, 'esperar', n_esp));
  if n_msg + n_cierre > 0 then perform notificar('🤝 Cerrador', n_msg || ' mensajes de cierre y ' || n_cierre || ' cierres propuestos. Revísalos en Aprobaciones.', '/admin/equipo-ia.html#aprobaciones', 'cerrador:' || (now() at time zone 'America/Santiago')::date); end if;
  return jsonb_build_object('mensajes', n_msg, 'cierres', n_cierre, 'esperar', n_esp);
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
  electrica := public.es_electrica(pieza) or pieza ~* '(foco|faro|[oó]ptico|neblinero|fusible|m[oó]dulo|bcm|ecu|computador|airbag|radio|tablero)';
  gar := case when electrica then 'se prueba antes de la entrega y le mandamos video' else 'tiene 7 días de garantía' end;
  unica := vinculada and coalesce(p.stock, 0) = 1;
  ficha := case when vinculada and coalesce(p.slug, '') <> '' then ' Ficha con fotos: https://autopartschile.cl/repuesto/' || p.slug else '' end;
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
           ' Puede pagar con tarjeta o Webpay en autopartschile.cl, o por transferencia a los RUT de autopartschile.cl/metodos-de-pago. ¿A qué hora le acomoda la videollamada?';
    elsif precio is not null then
      m := hola || ' sobre ' || pieza || ' que le cotizamos en ' || public.fmt_clp(precio) || ': le confirmo que siga disponible y se lo mostramos por videollamada antes de pagar. ¿Lo sigue necesitando?';
    else
      m := hola || ' sobre ' || pieza || ': reviso disponibilidad y le confirmo precio y fotos a la brevedad. ¿Lo sigue necesitando?';
    end if;
  elsif etapa = 'objecion_precio' then
    motivo := 'objeción de precio';
    m := hola || ' consulté con el encargado por ' || pieza || ' y le aviso apenas me responda. ¿Lo sigue necesitando?';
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

commit;
