-- 20261218e: semáforo del sistema y números del negocio para el Dashboard del panel (/admin/index.html). SV-0336.
-- Solo lectura y solo para administradores. Devuelve conteos, sumas y estados; ningún dato de clientes
-- (nombres, teléfonos, RUT) ni credenciales. Los chats se cuentan, no se listan.
-- El Dashboard funciona sin esta función (muestra "falta aplicar 20261218e"); con ella agrega el semáforo.
-- Plata: SOLO la desarmaduría (cuentas con entity = 'DES'). Grúas (GRU), gastos personales (PER) y SCD no entran.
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
    ,
    -- Caja del mes.
    -- finanzas_resumen suma todas las entidades (Grúas y personal incluidos): aquí se reemplazan las cifras por las de DES.
    'finanzas', public.finanzas_resumen(null) || (
      with m0 as (select date_trunc('month', (now() at time zone 'America/Santiago'))::date d),
      mp as (select p.amount, a.type, a.role, a.is_money, t.op_type, t.occurred_on, t.id tx, t.reverses_id
               from finance.postings p join finance.accounts a on a.id = p.account_id
               join finance.transactions t on t.id = p.transaction_id where a.entity = 'DES')
      select jsonb_build_object(
        'entidad', 'DES',
        'ventas_mes', coalesce((select -sum(amount) from mp, m0 where type = 'income' and op_type in ('venta', 'venta_credito') and occurred_on >= m0.d), 0),
        'ventas_n', (select count(distinct tx) from mp, m0 where type = 'income' and op_type in ('venta', 'venta_credito') and occurred_on >= m0.d and reverses_id is null),
        'gastos_mes', coalesce((select sum(amount) from mp, m0 where type = 'expense' and role <> 'cogs' and occurred_on >= m0.d), 0),
        'gastos_n', (select count(distinct tx) from mp, m0 where type = 'expense' and occurred_on >= m0.d and reverses_id is null),
        'compras_autos_mes', coalesce((select sum(abs(amount)) from mp, m0 where op_type = 'compra_vehiculo' and is_money and occurred_on >= m0.d), 0),
        'compras_autos_n', (select count(distinct tx) from mp, m0 where op_type = 'compra_vehiculo' and occurred_on >= m0.d and reverses_id is null),
        'disponible', coalesce((select sum(amount) from mp where is_money), 0),
        'disponible_detalle', coalesce((select jsonb_object_agg(role, s) from (select role, sum(amount) s from mp where is_money group by 1) x), '{}'::jsonb),
        'por_cobrar', coalesce((select sum(amount) from mp where role = 'receivable'), 0),
        'otras_gastos_mes', coalesce((select sum(p.amount) from finance.postings p join finance.accounts a on a.id = p.account_id
                                        join finance.transactions t on t.id = p.transaction_id, m0
                                       where a.entity <> 'DES' and a.type = 'expense' and t.occurred_on >= m0.d), 0),
        'disponible_todas', coalesce((select sum(p.amount) from finance.postings p join finance.accounts a on a.id = p.account_id where a.is_money), 0))),
    -- Ventas de caja por día, últimos 14 días (incluye reversas, por eso puede haber días negativos).
    'ventas_14d', (
      with hoy as (select (now() at time zone 'America/Santiago')::date d),
      dias as (select generate_series(hoy.d - 13, hoy.d, interval '1 day')::date dia from hoy),
      v as (select t.occurred_on dia, -sum(p.amount) monto, count(distinct t.id) n
              from finance.postings p join finance.accounts a on a.id = p.account_id
              join finance.transactions t on t.id = p.transaction_id, hoy
             where a.entity = 'DES' and a.type = 'income' and t.op_type in ('venta', 'venta_credito') and t.occurred_on >= hoy.d - 13
             group by 1)
      select jsonb_agg(jsonb_build_object('dia', dias.dia, 'monto', coalesce(v.monto, 0), 'n', coalesce(v.n, 0)) order by dias.dia)
        from dias left join v using (dia)),
    -- Ventas del mes por medio de pago.
    'ventas_mes_medio', coalesce((
      select jsonb_agg(jsonb_build_object('medio', medio, 'monto', monto, 'n', n) order by monto desc)
        from (select coalesce(t.payment_method, 'sin dato') medio, -sum(p.amount) monto, count(distinct t.id) n
                from finance.postings p join finance.accounts a on a.id = p.account_id
                join finance.transactions t on t.id = p.transaction_id
               where a.entity = 'DES' and a.type = 'income' and t.op_type in ('venta', 'venta_credito')
                 and t.occurred_on >= date_trunc('month', (now() at time zone 'America/Santiago'))::date
               group by 1) x), '[]'::jsonb),
    -- Cuántas ventas del mes no tienen auto asignado: mide qué tan parcial es el recupero por auto.
    'ventas_mes_sin_auto', (
      select jsonb_build_object('sin_auto', count(*) filter (where t.lot_id is null
                                   and not exists (select 1 from venta_atribucion va where va.tx_id = t.id)),
                                'total', count(*))
        from finance.transactions t
       where t.op_type in ('venta', 'venta_credito') and t.reverses_id is null
         and exists (select 1 from finance.postings p join finance.accounts a on a.id = p.account_id
                      where p.transaction_id = t.id and a.entity = 'DES')
         and t.occurred_on >= date_trunc('month', (now() at time zone 'America/Santiago'))::date),
    -- Recupero por auto en desarme: costo de compra vs ventas atribuidas (por lote o atribución manual).
    -- Parcial: solo cuenta ventas con auto asignado. Sin patente ni código interno.
    'autos', coalesce((
      with vt as (
        select t.id tx, -sum(p.amount) monto
          from finance.transactions t join finance.postings p on p.transaction_id = t.id
          join finance.accounts a on a.id = p.account_id
         where a.entity = 'DES' and a.type = 'income' and t.op_type in ('venta', 'venta_credito') group by t.id),
      tv as (
        select t.id tx, l.vehiculo_id from finance.transactions t join finance.lots l on l.id = t.lot_id
         where l.vehiculo_id is not null
        union select va.tx_id, va.vehiculo_id from venta_atribucion va),
      atr as (select tv.vehiculo_id, sum(vt.monto) monto, count(*) n from tv join vt on vt.tx = tv.tx group by 1),
      pw as (select vehiculo_id, count(*) n, sum(price_sale) valor from products
              where is_active and deleted_at is null and coalesce(stock, 0) > 0 and vehiculo_id is not null group by 1)
      select jsonb_agg(jsonb_build_object(
               'id', v.id, 'auto', concat_ws(' ', v.marca, v.modelo, v.anio_desde, nullif(lower(v.color), '')),
               'estado', v.estado,
               'costo', coalesce((select sum(purchase_cost) from finance.lots l where l.vehiculo_id = v.id), v.costo_compra),
               'recuperado', coalesce(atr.monto, 0), 'ventas_n', coalesce(atr.n, 0),
               'en_web', coalesce(pw.n, 0), 'valor_web', coalesce(pw.valor, 0),
               'ingreso', coalesce(v.fecha_ingreso, v.fecha_compra, v.created_at::date)))
        from vehiculos v left join atr on atr.vehiculo_id = v.id left join pw on pw.vehiculo_id = v.id
       where v.estado in ('en_desarme', 'desarmado')), '[]'::jsonb),
    -- Historial completo por mes, desde el primer movimiento anotado en la caja.
    -- ventas = venta + venta_credito (por fecha de venta); otros = otros ingresos; gastos = cuentas de gasto;
    -- autos = compras de autos para desarme (lo que entra al inventario, no es gasto).
    'historial', jsonb_build_object('desde', (select min(occurred_on) from finance.transactions), 'meses', coalesce((
      select jsonb_agg(jsonb_build_object('mes', mes, 'ventas', ventas, 'ventas_n', ventas_n, 'otros', otros,
                                          'gastos', gastos, 'autos', autos, 'autos_n', autos_n) order by mes)
        from (select to_char(date_trunc('month', t.occurred_on), 'YYYY-MM') mes,
                     coalesce(-sum(p.amount) filter (where a.type = 'income' and t.op_type in ('venta', 'venta_credito')), 0) ventas,
                     count(distinct t.id) filter (where a.type = 'income' and t.op_type in ('venta', 'venta_credito') and t.reverses_id is null) ventas_n,
                     coalesce(-sum(p.amount) filter (where a.type = 'income' and t.op_type not in ('venta', 'venta_credito')), 0) otros,
                     coalesce(sum(p.amount) filter (where a.type = 'expense'), 0) gastos,
                     coalesce(sum(p.amount) filter (where t.op_type = 'compra_vehiculo' and p.amount > 0 and not a.is_money), 0) autos,
                     count(distinct t.id) filter (where t.op_type = 'compra_vehiculo' and t.reverses_id is null) autos_n
                from finance.transactions t join finance.postings p on p.transaction_id = t.id
                join finance.accounts a on a.id = p.account_id
               where a.entity = 'DES'
               group by 1) h), '[]'::jsonb)),
    -- Herramientas que usamos: última actividad medible de cada una. Solo fechas y conteos.
    'herramientas', jsonb_build_object(
      'webpay_ultimo_pago', (select max(created_at) from orders where payment_method = 'webpay' and status = 'completed'),
      'webpay_pagos_30d', (select count(*) from orders where payment_method = 'webpay' and status = 'completed' and created_at > now() - interval '30 days'),
      'mp_ultimo_pago', (select max(created_at) from orders where payment_method = 'mercadopago' and status = 'completed'),
      'mp_pendientes', (select count(*) from orders where payment_method = 'mercadopago' and status = 'pending'),
      'meli_ultima_publicacion', (select max(publicada_at) from publicaciones where canal = 'mercadolibre' and estado = 'publicada'),
      'meli_publicadas', (select count(*) from publicaciones where canal = 'mercadolibre' and estado = 'publicada'),
      'marketplace_ultima', (select max(publicada_at) from publicaciones where canal = 'marketplace' and estado = 'publicada'),
      'grupos_fb_ultima', (select max(coalesce(publicada_at, aprobada_at)) from publicaciones where canal = 'grupo_facebook' and estado in ('publicada', 'aprobada')),
      'google_perfil_ultima', (select max(coalesce(publicada_at, aprobada_at)) from publicaciones where canal = 'google_perfil' and estado in ('publicada', 'aprobada')),
      'avisos_7d', (select count(*) from avisos where created_at > now() - interval '7 days'),
      'avisos_7d_sin_destinatario', (select count(*) from avisos where created_at > now() - interval '7 days' and status = 'sin_destinatarios'),
      'ads_ultima_lectura', (select max(capturado_at) from ads_metricas)),
    -- Antigüedad del stock publicado (desde que se creó la ficha).
    'antiguedad', coalesce((
      select jsonb_object_agg(b, jsonb_build_object('n', n, 'valor', valor))
        from (select case when created_at < now() - interval '90 days' then 'd90'
                          when created_at < now() - interval '60 days' then 'd60' else 'd0' end b,
                     count(*) n, coalesce(sum(price_sale), 0) valor
                from products where is_active and deleted_at is null and coalesce(stock, 0) > 0 group by 1) x), '{}'::jsonb),
    -- Chats de la desarmaduría donde el cliente escribió último (14 días). Solo conteos, sin datos del cliente.
    -- 'ultimo_entrante' dice si el CRM sigue recibiendo mensajes: si es viejo, el conteo no sirve.
    'chats', (
      select jsonb_build_object(
               'ultimo_entrante', max(last_inbound_at),
               'esperando', count(*) filter (where e),
               'esperando_2h', count(*) filter (where e and last_inbound_at < now() - interval '2 hours'))
        from (select last_inbound_at,
                     (closed_at is null and last_inbound_at > coalesce(last_outbound_at, 'epoch')
                      and last_inbound_at > now() - interval '14 days') e
                from crm_conversations
               where deleted_at is null and coalesce(negocio, 'desarmaduria') = 'desarmaduria') c)
  ) into res;
  return res;
end $$;

revoke execute on function public.dashboard_sistema() from public, anon;
grant execute on function public.dashboard_sistema() to authenticated, service_role;
