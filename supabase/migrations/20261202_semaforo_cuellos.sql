-- Semáforo anti cuello de botella (02-12-2026).
-- Problema medido: 609 avisos en 7 días quedaron "sin_destinatarios" (0 celulares suscritos) y además eran ~87 al día,
-- uno por propuesta. Nadie se enteraba de los clientes esperando. Este semáforo junta lo urgente en UN mensaje
-- que llega por el bot de finanzas de Telegram (el canal que Emir usa todos los días), solo si hay algo en rojo.

create or replace function public.semaforo_cuellos()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  ahora_cl timestamp := now() at time zone 'America/Santiago';
  hoy_cl date := (now() at time zone 'America/Santiago')::date;
  esperando int; mas_antiguo timestamptz; ejemplos text;
  ml_vendidas int; ml_det text;
  aprob_viejas int; aprob_total int;
  grupos_hoy int; grupos_7d int; grupos_cola_pend int;
  m jsonb;
  rojos jsonb := '[]'; amarillos jsonb := '[]';
begin
  if not (auth.uid() is null or public.is_staff()) then raise exception 'no autorizado'; end if;

  -- 1) Clientes esperando respuesta (misma regla que la pantalla Responder).
  with pend as (
    select distinct on (t.entidad_id) t.id, t.created_at, t.propuesta
    from agente_tareas t join crm_conversations c on c.id::text = t.entidad_id
    where t.estado_aprobacion = 'pendiente' and t.entidad_tipo = 'crm_conversation'
      and c.deleted_at is null and c.closed_at is null
      and t.accion in ('responder_cliente','whatsapp_responder','sin_stock','elegir_repuesto','revisar_adjunto')
      and not exists (select 1 from crm_messages mm where mm.conversation_id = c.id and mm.direction = 'saliente'
                        and mm.sender_type = 'vendedor' and mm.created_at >= t.created_at)
    order by t.entidad_id, t.created_at)
  select count(*), min(created_at),
         string_agg(coalesce(nullif(btrim(substring(propuesta from '· (.*?) espera respuesta')), ''), 'cliente')
                    || coalesce(' – ' || nullif(btrim(substring(propuesta from 'espera respuesta \((.*)\)\s*:')), '?'), ''), '; ' order by created_at)
           filter (where rn <= 4)
    into esperando, mas_antiguo, ejemplos
  from (select *, row_number() over (order by created_at) rn from pend) x;

  if esperando > 0 then
    m := jsonb_build_object('clave', 'clientes', 'valor', esperando,
      'texto', esperando || ' cliente' || case when esperando > 1 then 's' else '' end || ' esperan respuesta por WhatsApp (el más antiguo hace '
               || case when now() - mas_antiguo > interval '1 day' then extract(day from now() - mas_antiguo)::int || ' día(s)'
                       else extract(hour from now() - mas_antiguo)::int || ' h' end || '): ' || coalesce(ejemplos, ''),
      'accion', 'Responder desde la pantalla Hoy (elige "tenemos" y la pieza: el mensaje sale con el precio real)',
      'url', 'https://autopartschile.cl/admin/hoy.html');
    if now() - mas_antiguo > interval '2 hours' then rojos := rojos || m; else amarillos := amarillos || m; end if;
  end if;

  -- 2) Piezas vendidas o sin stock que siguen activas en Mercado Libre (riesgo de venta que hay que cancelar).
  select count(*), string_agg(sku, ', ' order by sku) filter (where true)
    into ml_vendidas, ml_det
  from products where meli_status = 'active'
    and (part_status in ('vendida','no_disponible') or coalesce(stock,0) <= 0 or deleted_at is not null or not is_active);
  if ml_vendidas > 0 then
    rojos := rojos || jsonb_build_object('clave', 'ml_vendidas', 'valor', ml_vendidas,
      'texto', ml_vendidas || ' pieza(s) vendida(s) siguen a la venta en Mercado Libre: ' || left(ml_det, 200),
      'accion', 'Aprobar la pausa en el Centro de equipo IA', 'url', 'https://autopartschile.cl/admin/equipo-ia.html#aprob');
  end if;

  -- 3) Grupos de Facebook: la cola del auto del día se arma sola, pero alguien tiene que abrir el agente de Chrome.
  select (select count(*) from grupos_publicaciones where estado in ('publicado','publicada') and (at at time zone 'America/Santiago')::date = hoy_cl)
       + (select count(*) from grupos_cola where estado = 'publicado' and (terminado_at at time zone 'America/Santiago')::date = hoy_cl),
         (select count(*) from grupos_publicaciones where estado in ('publicado','publicada') and at > now() - interval '7 days')
       + (select count(*) from grupos_cola where estado = 'publicado' and terminado_at > now() - interval '7 days'),
         (select count(*) from grupos_cola where estado = 'pendiente')
    into grupos_hoy, grupos_7d, grupos_cola_pend;
  if grupos_hoy = 0 and extract(hour from ahora_cl) >= 12 then
    m := jsonb_build_object('clave', 'grupos', 'valor', grupos_7d,
      'texto', 'Hoy no se ha publicado en grupos de Facebook: ' || grupos_7d || ' publicaciones en 7 días y '
               || grupos_cola_pend || ' esperando en la cola',
      'accion', 'Abrir el agente de Chrome 10 minutos: la cola del auto del día ya está armada',
      'url', 'https://autopartschile.cl/admin/grupos-cola.html');
    if grupos_7d = 0 then rojos := rojos || m; else amarillos := amarillos || m; end if;
  end if;

  -- 4) Aprobaciones atrasadas (sin contar las respuestas a clientes, que van arriba).
  select count(*) filter (where created_at < now() - interval '48 hours'), count(*)
    into aprob_viejas, aprob_total
  from agente_tareas where requiere_aprobacion and estado_aprobacion = 'pendiente'
    and not (entidad_tipo = 'crm_conversation');
  if aprob_viejas > 0 then
    m := jsonb_build_object('clave', 'aprobaciones', 'valor', aprob_viejas,
      'texto', aprob_viejas || ' propuestas esperan tu decisión hace más de 2 días (' || aprob_total || ' en total)',
      'accion', '15 minutos en el Centro de equipo IA; usa "Aprobar en lote" para las repetidas',
      'url', 'https://autopartschile.cl/admin/equipo-ia.html#aprob');
    if aprob_viejas >= 40 then rojos := rojos || m; else amarillos := amarillos || m; end if;
  end if;

  return jsonb_build_object('generado', now(), 'hora_chile', to_char(ahora_cl, 'HH24:MI'),
    'rojos', rojos, 'amarillos', amarillos);
end $$;

revoke execute on function public.semaforo_cuellos() from public, anon;
grant execute on function public.semaforo_cuellos() to authenticated, service_role;

-- Destinatarios del semáforo: los usuarios autorizados del bot de finanzas (solo el servidor).
create or replace function public.semaforo_destinatarios()
returns bigint[] language sql stable security definer set search_path = public, finance as $$
  select coalesce(array_agg(telegram_user_id::bigint), '{}') from finance.authorized_users where auth.uid() is null
$$;
revoke execute on function public.semaforo_destinatarios() from public, anon, authenticated;
grant execute on function public.semaforo_destinatarios() to service_role;

insert into public.private_config(key, value, updated_at)
values ('semaforo_cron_key', encode(extensions.gen_random_bytes(24), 'hex'), now())
on conflict (key) do nothing;

-- Cron: lunes a viernes 10:30, 13:30, 16:30 y 18:30; sábado 10:30 y 13:30 (hora de Chile en verano, UTC-3).
select cron.schedule('semaforo-semana', '30 13,16,19,21 * * 1-5', $cmd$
  SELECT net.http_post(
    url := 'https://zlyforhywunqhitrdreo.supabase.co/functions/v1/semaforo',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-key', (select value from public.private_config where key = 'semaforo_cron_key')));
$cmd$);
select cron.schedule('semaforo-sabado', '30 13,16 * * 6', $cmd$
  SELECT net.http_post(
    url := 'https://zlyforhywunqhitrdreo.supabase.co/functions/v1/semaforo',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-key', (select value from public.private_config where key = 'semaforo_cron_key')));
$cmd$);
