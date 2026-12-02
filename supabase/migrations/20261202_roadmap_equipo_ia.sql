-- 02-12-2026 · Roadmap 90 días, carril "Equipo IA" (las 3 fases) + medición de las metas para pasar de fase.
--  Fase 1: autoaprobar lo rutinario con reglas claras (agente_reglas + agente_autoaprobar, cada 30 min).
--  Fase 2: publicar cada pieza lista en Mercado Libre sin intervención (meli_publicar_aprobadas, cada 20 min, 5 por vez).
--          Web y catálogo de Meta ya se alimentan solos de products.
--  Fase 3: reporte semanal con las metas del roadmap y margen por auto (reporte_semanal, lunes 08:50).
--          Las rebajas por antigüedad ya existen (precio-antiguedad-semanal) y siguen pasando por Emir.
-- Las aprobaciones por regla quedan con aprobado_por = Emir (la FK exige un usuario real: es su delegación, pedida el 02-12)
-- y salida.regla = 'R1'..; cualquier regla se apaga con: update agente_reglas set activa = false where id = 'R1';

create table if not exists public.agente_reglas (
  id text primary key,
  agente text,
  accion text,
  descripcion text not null,
  activa boolean not null default true,
  actualizada_at timestamptz not null default now()
);
alter table public.agente_reglas enable row level security;
drop policy if exists agente_reglas_leer on public.agente_reglas;
create policy agente_reglas_leer on public.agente_reglas for select to authenticated using (public.is_staff());
drop policy if exists agente_reglas_cambiar on public.agente_reglas;
create policy agente_reglas_cambiar on public.agente_reglas for update to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.agente_reglas from anon;
grant select, update on public.agente_reglas to authenticated;

insert into public.agente_reglas (id, agente, accion, descripcion) values
 ('R1', 'publicador', 'proponer_publicacion', 'Se aprueba sola la publicación de una pieza que sigue cumpliendo todo: foto, N° de parte (o permiso), imagen promocional, precio fijado por Emir y stock. Si ya no cumple, se vence.'),
 ('R2', null, null, 'Si un agente propone dos veces lo mismo sobre la misma pieza, cliente o auto, queda solo la propuesta más nueva.'),
 ('R3', null, 'proponer_mensaje / responder_cliente', 'Los borradores de mensaje a clientes (recepcionista, cerrador, seguimiento) que nadie envió en 72 horas se vencen: el seguimiento vuelve a proponer si corresponde. Nunca se envía nada solo.'),
 ('R4', 'estratega', 'accion_semana', 'Las acciones de la semana del estratega se vencen a los 7 días; la semana siguiente trae las suyas.')
on conflict (id) do update set descripcion = excluded.descripcion, actualizada_at = now();

create or replace function public.agente_regla_activa(p_id text) returns boolean
language sql stable security definer set search_path to 'public' as
$$ select coalesce((select activa from agente_reglas where id = p_id), false) $$;

create or replace function public.agente_autoaprobar() returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  emir constant uuid := '0f2893a4-734c-4470-b02f-45a98ff01222';
  r record; p products; n1 int := 0; n1x int := 0; n2 int := 0; n3 int := 0; n4 int := 0;
begin
  if auth.uid() is not null and not public.is_admin() then raise exception 'no autorizado'; end if;

  if public.agente_regla_activa('R2') then
    with d as (
      select id, row_number() over (partition by agente, accion, entidad_tipo, entidad_id order by created_at desc, id desc) rn
        from agente_tareas where requiere_aprobacion and estado_aprobacion = 'pendiente' and entidad_id is not null)
    update agente_tareas t set estado_aprobacion = 'expirada',
           salida = coalesce(t.salida, '{}') || jsonb_build_object('regla', 'R2', 'motivo', 'Reemplazada por una propuesta más nueva del mismo agente')
      from d where d.id = t.id and d.rn > 1;
    get diagnostics n2 = row_count;
  end if;

  if public.agente_regla_activa('R3') then
    update agente_tareas set estado_aprobacion = 'expirada',
           salida = coalesce(salida, '{}') || jsonb_build_object('regla', 'R3', 'motivo', 'Borrador sin enviar por más de 72 horas')
     where requiere_aprobacion and estado_aprobacion = 'pendiente'
       and agente in ('recepcionista', 'cerrador', 'seguimiento') and accion in ('proponer_mensaje', 'responder_cliente')
       and created_at < now() - interval '72 hours';
    get diagnostics n3 = row_count;
  end if;

  if public.agente_regla_activa('R4') then
    update agente_tareas set estado_aprobacion = 'expirada',
           salida = coalesce(salida, '{}') || jsonb_build_object('regla', 'R4', 'motivo', 'Acción de la semana vencida (7 días)')
     where requiere_aprobacion and estado_aprobacion = 'pendiente' and agente = 'estratega' and accion = 'accion_semana'
       and created_at < now() - interval '7 days';
    get diagnostics n4 = row_count;
  end if;

  if public.agente_regla_activa('R1') then
    for r in select id, entidad_id from agente_tareas
              where requiere_aprobacion and estado_aprobacion = 'pendiente' and agente = 'publicador'
                and accion = 'proponer_publicacion' and entidad_tipo = 'product' order by id limit 200 loop
      select * into p from products where id = r.entidad_id::bigint;
      if p.id is not null and p.deleted_at is null and coalesce(p.stock, 0) > 0 and p.part_status not in ('vendida','no_disponible')
         and (nullif(btrim(p.oem_number), '') is not null or coalesce(p.metadata->>'publicar_sin_oem', '') = 'true')
         and jsonb_typeof(p.images) = 'array' and jsonb_array_length(p.images) > 0
         and nullif(btrim(p.imagen_promocional_url), '') is not null
         and p.precio_estado = 'fijado' and coalesce(p.price_sale, 0) > 0 then
        begin
          update agente_tareas set estado_aprobacion = 'aprobada', aprobado_por = emir, decidido_at = now(),
                 salida = coalesce(salida, '{}') || jsonb_build_object('regla', 'R1', 'aprobada_por_regla', true)
           where id = r.id;
          n1 := n1 + 1;
        exception when others then
          update agente_tareas set salida = coalesce(salida, '{}') || jsonb_build_object('regla_error', left(sqlerrm, 200)) where id = r.id;
        end;
      else
        update agente_tareas set estado_aprobacion = 'expirada',
               salida = coalesce(salida, '{}') || jsonb_build_object('regla', 'R1', 'motivo', 'La pieza ya no cumple (vendida, sin stock, sin foto, sin N° de parte o sin precio fijado)')
         where id = r.id;
        n1x := n1x + 1;
      end if;
    end loop;
  end if;

  return jsonb_build_object('R1_aprobadas', n1, 'R1_vencidas', n1x, 'R2_duplicadas', n2, 'R3_borradores_vencidos', n3, 'R4_vencidas', n4);
end $$;

-- Fase 2: cada publicación de Mercado Libre aprobada sale sola (meli-publish con token de un solo uso; mismas opciones que el panel:
-- Clásica, sin recargo y subiendo el precio para cubrir la comisión). 3 intentos por pieza; después queda para revisar en el panel.
create or replace function public.meli_publicar_aprobadas(p_max int default 5) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare r record; ids bigint[]; tok text; jwt text; req bigint; cerradas int := 0;
begin
  if auth.uid() is not null and not public.is_admin() then raise exception 'no autorizado'; end if;
  for r in select pb.id, pr.meli_item_id from publicaciones pb join products pr on pr.id = pb.product_id
            where pb.canal = 'mercadolibre' and pb.estado = 'aprobada' and pr.meli_item_id is not null loop
    begin
      update publicaciones set estado = 'publicada', external_id = r.meli_item_id, publicada_at = coalesce(publicada_at, now()), error = null where id = r.id;
      cerradas := cerradas + 1;
    exception when others then null; end;
  end loop;

  select array_agg(x.product_id) into ids from (
    select pb.product_id from publicaciones pb join products pr on pr.id = pb.product_id
     where pb.canal = 'mercadolibre' and pb.estado = 'aprobada' and pr.meli_item_id is null and pr.deleted_at is null
       and coalesce(pr.stock, 0) > 0 and pr.part_status not in ('vendida','no_disponible')
       and pr.precio_estado = 'fijado' and pr.price_sale > 0
       and jsonb_typeof(pr.images) = 'array' and jsonb_array_length(pr.images) > 0
       and coalesce((substring(pb.error from 'ml_intentos:(\d+)'))::int, 0) < 3
     group by pb.product_id, pr.price_sale order by pr.price_sale desc limit greatest(1, least(p_max, 10))) x;
  if ids is null then return jsonb_build_object('enviadas', 0, 'cerradas', cerradas); end if;

  update publicaciones set error = 'ml_intentos:' || (coalesce((substring(error from 'ml_intentos:(\d+)'))::int, 0) + 1)
                                   || ' · ' || to_char(now() at time zone 'America/Santiago', 'DD-MM HH24:MI')
   where canal = 'mercadolibre' and estado = 'aprobada' and product_id = any(ids);

  select substring(command from 'Bearer ([A-Za-z0-9._-]+)') into jwt from cron.job where jobname = 'meli-questions-5min';
  if jwt is null then return jsonb_build_object('error', 'sin credencial de llamada'); end if;
  tok := md5(random()::text || clock_timestamp()::text) || md5(clock_timestamp()::text || random()::text);
  insert into tmp_meli_jobs (token, payload) values (tok, jsonb_build_object('fn', 'meli-publish', 'product_ids', to_jsonb(ids), 'origen', 'meli_publicar_aprobadas'));
  select net.http_post(
    url := 'https://zlyforhywunqhitrdreo.supabase.co/functions/v1/meli-publish',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || jwt),
    body := jsonb_build_object('job_token', tok, 'product_ids', to_jsonb(ids), 'listing_type_id', 'gold_special',
                               'markup_pct', 0, 'cover_fee', true, 'dry_run', false),
    timeout_milliseconds := 150000) into req;
  return jsonb_build_object('enviadas', array_length(ids, 1), 'ids', to_jsonb(ids), 'request', req, 'cerradas', cerradas);
end $$;

-- Metas del roadmap, medidas con datos reales.
create or replace function public.roadmap_metricas() returns jsonb
language sql stable security definer set search_path to 'public' as $$
with p as (select * from products where deleted_at is null and sku not like 'QA-%' and coalesce(stock, 0) > 0 and part_status not in ('vendida','no_disponible')),
vt as (select t.id, t.occurred_on, t.lot_id, -sum(po.amount) monto
         from finance.transactions t join finance.postings po on po.transaction_id = t.id join finance.accounts a on a.id = po.account_id
        where a.code in ('DES-I-VENTAS', 'SCD-I-VENTAS') group by t.id, t.occurred_on, t.lot_id),
gp as (select * from grupos_publicaciones where estado in ('publicado','pendiente_admin') and at > now() - interval '7 days')
select jsonb_build_object(
  'piezas_disponibles', (select count(*) from p),
  'pct_con_foto', (select round(100.0 * count(*) filter (where jsonb_typeof(images) = 'array' and jsonb_array_length(images) > 0) / nullif(count(*), 0), 1) from p),
  'pct_con_n_parte', (select round(100.0 * count(*) filter (where nullif(btrim(oem_number), '') is not null) / nullif(count(*), 0), 1) from p),
  'pct_con_ubicacion', (select round(100.0 * count(*) filter (where nullif(btrim(ubicacion_fisica), '') is not null) / nullif(count(*), 0), 1) from p),
  'activas_en_ml', (select count(*) from p where meli_item_id is not null and meli_status = 'active'),
  'aprobaciones_pendientes', (select count(*) from agente_tareas where requiere_aprobacion and estado_aprobacion = 'pendiente'),
  'grupos_publicadas_7d', (select count(*) from gp),
  'grupos_dias_activos_7d', (select count(distinct (at at time zone 'America/Santiago')::date) from gp),
  'ventas_30d', (select count(*) from vt where occurred_on >= current_date - 30),
  'ventas_sin_ficha_30d', (select count(*) from vt where occurred_on >= current_date - 30
                             and not exists (select 1 from products x where x.metadata->>'vendida_caja_tx' = vt.id::text)),
  'ventas_semana_clp', (select coalesce(sum(monto), 0) from vt where occurred_on >= current_date - 7),
  'ventas_mes_clp', (select coalesce(sum(monto), 0) from vt where date_trunc('month', occurred_on) = date_trunc('month', current_date)),
  'autos_sin_vin', (select count(*) from vehiculos where nullif(btrim(vin), '') is null),
  'autos_sin_costo', (select count(*) from vehiculos v where v.costo_compra is null
                        and not exists (select 1 from finance.lots l where l.vehiculo_id = v.id and l.purchase_cost is not null)),
  'medido_at', now())
$$;

-- Margen por auto: costo de compra (lote de caja o ficha del auto) contra ventas de caja ligadas al lote o a sus piezas.
create or replace function public.margen_por_auto() returns table (vehiculo_id bigint, auto text, costo numeric, vendido numeric,
  margen numeric, pct_recuperado numeric, stock_lista numeric, dias_en_desarme int)
language sql stable security definer set search_path to 'public' as $$
with vt as (select t.id, t.lot_id, -sum(po.amount) monto
              from finance.transactions t join finance.postings po on po.transaction_id = t.id join finance.accounts a on a.id = po.account_id
             where a.code in ('DES-I-VENTAS', 'SCD-I-VENTAS') group by t.id, t.lot_id),
base as (select v.id, coalesce(v.codigo, v.marca || ' ' || v.modelo) auto,
                coalesce((select sum(l.purchase_cost) from finance.lots l where l.vehiculo_id = v.id), v.costo_compra) costo,
                coalesce(v.fecha_ingreso, v.created_at::date) desde
           from vehiculos v)
select s.id, s.auto, s.costo, s.vendido, s.vendido - s.costo, round(100 * s.vendido / nullif(s.costo, 0), 1), s.stock_lista, s.dias
  from (select b.id, b.auto, b.costo,
               coalesce((select sum(vt.monto) from vt where vt.lot_id in (select l.id from finance.lots l where l.vehiculo_id = b.id)
                           or exists (select 1 from products x where x.vehiculo_id = b.id and x.metadata->>'vendida_caja_tx' = vt.id::text)), 0) vendido,
               coalesce((select sum(x.price_sale) from products x where x.vehiculo_id = b.id and x.deleted_at is null and coalesce(x.stock, 0) > 0
                           and x.part_status not in ('vendida','no_disponible') and x.precio_estado = 'fijado'), 0) stock_lista,
               (current_date - b.desde)::int dias
          from base b) s
$$;

create or replace function public.reporte_semanal() returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare m jsonb; txt text; autos text; tid bigint; f1 text; f2 text; f3 text;
begin
  if auth.uid() is not null and not public.is_admin() then raise exception 'no autorizado'; end if;
  m := public.roadmap_metricas();
  select string_agg(format('• %s: costo %s, vendido %s (%s%%), quedan %s en stock a precio lista, %s días',
           auto, public.fmt_clp(costo), public.fmt_clp(vendido), round(100 * vendido / nullif(costo, 0)), public.fmt_clp(stock_lista), dias_en_desarme), E'\n' order by vendido / nullif(costo, 0) desc nulls last)
    into autos from public.margen_por_auto() where costo is not null and costo > 0;
  f1 := format('Fase 1 · %s ventas de caja sin N° de ficha en 30 días (meta 0) · grupos: %s días con publicaciones en la semana (meta 6)',
               m->>'ventas_sin_ficha_30d', m->>'grupos_dias_activos_7d');
  f2 := format('Fase 2 · %s%% de piezas con foto (meta 60%%) · %s aprobaciones pendientes (meta menos de 20)',
               m->>'pct_con_foto', m->>'aprobaciones_pendientes');
  f3 := format('Fase 3 · ventas del mes %s (meta $10 M) · margen medido en los autos con costo cargado; faltan %s autos sin costo',
               public.fmt_clp((m->>'ventas_mes_clp')::numeric), m->>'autos_sin_costo');
  txt := '📊 REPORTE SEMANAL · ' || to_char(now() at time zone 'America/Santiago', 'DD-MM-YYYY') || E'\n\n'
      || 'METAS DEL ROADMAP' || E'\n' || f1 || E'\n' || f2 || E'\n' || f3 || E'\n\n'
      || 'PIEZAS (' || (m->>'piezas_disponibles') || ' disponibles): foto ' || (m->>'pct_con_foto') || '% · N° de parte ' || (m->>'pct_con_n_parte')
      || '% · ubicación ' || (m->>'pct_con_ubicacion') || '% · activas en Mercado Libre ' || (m->>'activas_en_ml') || E'\n'
      || 'VENTAS: semana ' || public.fmt_clp((m->>'ventas_semana_clp')::numeric) || ' · mes ' || public.fmt_clp((m->>'ventas_mes_clp')::numeric)
      || ' · ' || (m->>'ventas_30d') || ' ventas en 30 días' || E'\n'
      || 'GRUPOS DE FACEBOOK: ' || (m->>'grupos_publicadas_7d') || ' publicaciones en 7 días' || E'\n'
      || 'AUTOS: ' || (m->>'autos_sin_vin') || ' sin VIN · ' || (m->>'autos_sin_costo') || ' sin costo de compra' || E'\n\n'
      || 'MARGEN POR AUTO (los que tienen costo):' || E'\n' || coalesce(autos, '— Ningún auto tiene costo cargado todavía.') || E'\n\n'
      || 'Rebajas por antigüedad: el agente de precios las propone los martes; las aprueba Emir.';
  insert into agente_tareas (agente, accion, entidad_tipo, entidad_id, requiere_aprobacion, propuesta, salida)
  values ('estratega', 'reporte_semanal', 'empresa', to_char(current_date, 'YYYY-MM-DD'), false, txt, m)
  returning id into tid;
  begin
    perform public.notificar('📊 Reporte semanal del roadmap',
      'Foto ' || (m->>'pct_con_foto') || '% · pendientes ' || (m->>'aprobaciones_pendientes') || ' · ventas mes ' || public.fmt_clp((m->>'ventas_mes_clp')::numeric),
      '/admin/equipo-ia.html', 'reporte_semanal:' || current_date);
  exception when others then null; end;
  return jsonb_build_object('tarea', tid, 'metricas', m);
end $$;

revoke execute on function public.agente_regla_activa(text), public.agente_autoaprobar(), public.meli_publicar_aprobadas(int),
  public.roadmap_metricas(), public.margen_por_auto(), public.reporte_semanal() from public, anon, authenticated;
grant execute on function public.agente_regla_activa(text), public.agente_autoaprobar(), public.meli_publicar_aprobadas(int),
  public.roadmap_metricas(), public.margen_por_auto(), public.reporte_semanal() to service_role;

-- Aviso duplicado: "configurar" repite lo de "configurar_secretos_pendientes" (mismas claves).
update agente_tareas set estado_aprobacion = 'expirada',
       salida = coalesce(salida, '{}') || jsonb_build_object('motivo', 'Duplicado de configurar_secretos_pendientes')
 where agente = 'sistema' and accion = 'configurar' and estado_aprobacion = 'pendiente';

select cron.unschedule(jobname) from cron.job where jobname in ('agente-autoaprobar-30min', 'meli-publicar-aprobadas-20min', 'reporte-semanal-lunes');
select cron.schedule('agente-autoaprobar-30min', '7,37 * * * *', $c$select public.agente_autoaprobar()$c$);
select cron.schedule('meli-publicar-aprobadas-20min', '*/20 12-23 * * *', $c$select public.meli_publicar_aprobadas(5)$c$);
select cron.schedule('reporte-semanal-lunes', '50 11 * * 1', $c$select public.reporte_semanal()$c$);
