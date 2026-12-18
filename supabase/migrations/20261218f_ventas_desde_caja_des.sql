-- 20261218f: las ventas se leen SIEMPRE de la caja de la desarmaduría (finance, entity = 'DES'). SV-0338.
-- Problemas que corrige (medidos el 18-12):
--  1. ventas_resumen (barra de meta y Hoy) solo contaba ventas cuya plata entró el mismo día: las ventas
--     anotadas como "venta_credito" y cobradas después (las 4 de este año ya están cobradas) no sumaban.
--     Hoy mostraba $3.538.500 cuando la caja tiene $3.638.500. Además no filtraba por entidad (Grúas podía sumar).
--  2. dashboard_equipo_ia (Centro de Mando) y auditor_semanal (informe por Telegram) leían v_ventas
--     (pedidos web + registro manual antiguo), que este mes da $0.
--  3. venta_equipo_anotar buscaba la venta en la caja sin filtrar entidad.
-- Ahora: venta = ingreso de venta o venta_credito de DES por fecha de venta; sin ventas anuladas ni sus reversas.
-- Reversión: copia privada de las 4 definiciones anteriores (fuera del repo) + drop function public.ventas_des(date, date).

create or replace function public.ventas_des(p_desde date, p_hasta date)
returns table (n int, total numeric)
language sql stable security definer set search_path = public as $$
  with v as (
    select t.id, -sum(p.amount) m
      from finance.transactions t
      join finance.postings p on p.transaction_id = t.id
      join finance.accounts a on a.id = p.account_id
     where a.entity = 'DES' and a.type = 'income' and t.op_type in ('venta', 'venta_credito')
       and t.occurred_on >= p_desde and t.occurred_on <= p_hasta
       and t.reverses_id is null
       and not exists (select 1 from finance.transactions r where r.reverses_id = t.id)
     group by t.id)
  select count(*)::int, coalesce(sum(m), 0) from v
$$;
revoke all on function public.ventas_des(date, date) from public, anon, authenticated;
grant execute on function public.ventas_des(date, date) to service_role;

-- 1. Meta del mes / Hoy
create or replace function public.ventas_resumen()
returns jsonb language plpgsql stable security definer set search_path = public as $function$
declare hoy date := (now() at time zone 'America/Santiago')::date; ini date; fin date; meta numeric; vis boolean;
  mes_t numeric; mes_n int; hoy_t numeric; hoy_n int; ayer_t numeric; ayer_n int; dias int; pend_n int; pend_t numeric; trai_n int; trai_t numeric;
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  vis := coalesce((select (value #>> '{}')::boolean from crm_settings where key = 'ventas_visibles_equipo'), true);
  if not vis and not public.is_admin() then return jsonb_build_object('oculto', true); end if;
  ini := date_trunc('month', hoy)::date; fin := (date_trunc('month', hoy) + interval '1 month')::date;
  meta := coalesce((select (value #>> '{}')::numeric from crm_settings where key = 'meta_venta_mes'), 13000000);
  select n, total into mes_n, mes_t from public.ventas_des(ini, hoy);
  select n, total into hoy_n, hoy_t from public.ventas_des(hoy, hoy);
  select n, total into ayer_n, ayer_t from public.ventas_des(hoy - 1, hoy - 1);
  select count(*) into dias from generate_series(hoy, fin - 1, interval '1 day') g where extract(isodow from g) < 7;
  select count(*), coalesce(sum(x.monto), 0) into pend_n, pend_t from ventas_equipo x join agente_tareas t on t.id = x.tarea_id
   where x.finance_tx is null and t.estado_aprobacion = 'pendiente';
  select count(*), coalesce(sum(x.monto), 0) into trai_n, trai_t from ventas_equipo x
   where x.traido_por is not null and x.fecha >= ini and (x.finance_tx is not null);
  return jsonb_build_object('mes', to_char(hoy, 'MM-YYYY'), 'mes_total', mes_t, 'mes_n', mes_n, 'hoy_total', hoy_t, 'hoy_n', hoy_n,
    'ayer_total', ayer_t, 'ayer_n', ayer_n, 'meta', meta, 'falta', greatest(meta - mes_t, 0), 'dias_restantes', dias,
    'por_dia', case when dias > 0 then ceil(greatest(meta - mes_t, 0) / dias) else 0 end,
    'pendientes_n', pend_n, 'pendientes_total', pend_t, 'traidas_n', trai_n, 'traidas_total', trai_t);
end $function$;
revoke execute on function public.ventas_resumen() from public, anon;
grant execute on function public.ventas_resumen() to authenticated, service_role;

-- 2. Centro de Mando y auditor: se reemplaza solo la línea de ventas; si el texto esperado no está, falla y no cambia nada.
do $do$
declare d text; n int;
begin
  d := pg_get_functiondef('public.dashboard_equipo_ia()'::regprocedure);
  n := length(d);
  d := replace(d, $a$(select jsonb_build_object('n', count(*), 'total', coalesce(sum(total),0)) from v_ventas where fecha >= d_hoy)$a$,  -- guardian: caja-ok (texto a reemplazar)
                  $a$(select jsonb_build_object('n', v.n, 'total', v.total) from public.ventas_des(hoy, hoy) v)$a$);
  d := replace(d, $a$(select jsonb_build_object('n', count(*), 'total', coalesce(sum(total),0)) from v_ventas where fecha >= d_sem)$a$,  -- guardian: caja-ok (texto a reemplazar)
                  $a$(select jsonb_build_object('n', v.n, 'total', v.total) from public.ventas_des((d_sem at time zone 'America/Santiago')::date, hoy) v)$a$);
  d := replace(d, $a$(select jsonb_build_object('n', count(*), 'total', coalesce(sum(total),0)) from v_ventas where fecha >= d_mes)$a$,  -- guardian: caja-ok (texto a reemplazar)
                  $a$(select jsonb_build_object('n', v.n, 'total', v.total) from public.ventas_des(date_trunc('month', hoy)::date, hoy) v)$a$);
  if position('from v_ventas' in d) > 0 or length(d) = n then  -- guardian: caja-ok (texto a reemplazar)
    raise exception 'dashboard_equipo_ia no tiene el texto esperado; no se cambia';
  end if;
  execute d;

  d := pg_get_functiondef('public.auditor_semanal()'::regprocedure);
  n := length(d);
  d := replace(d, $a$select count(*), coalesce(sum(total),0) into v_ventas, v_ventas_total from v_ventas where fecha >= d0;$a$,  -- guardian: caja-ok (texto a reemplazar)
                  $a$select x.n, x.total into v_ventas, v_ventas_total from public.ventas_des((d0 at time zone 'America/Santiago')::date, (now() at time zone 'America/Santiago')::date) x;$a$);  -- guardian: caja-ok (texto a reemplazar)
  if position('from v_ventas' in d) > 0 or length(d) = n then  -- guardian: caja-ok (texto a reemplazar)
    raise exception 'auditor_semanal no tiene el texto esperado; no se cambia';
  end if;
  execute d;

  -- venta_equipo_anotar (20261218) busca si la venta ya está en la caja por monto y fecha: sin entidad podía
  -- confundirla con un ingreso de Grúas del mismo monto ese día.
  d := pg_get_functiondef('public.venta_equipo_anotar(bigint, text, integer, text, text, text, text)'::regprocedure);
  n := length(d);
  d := replace(d, $a$where t.op_type in ('venta', 'venta_credito') and a.type = 'income' and -p.amount = p_monto$a$,
                  $a$where t.op_type in ('venta', 'venta_credito') and a.entity = 'DES' and a.type = 'income' and -p.amount = p_monto$a$);
  if length(d) = n then
    raise exception 'venta_equipo_anotar no tiene el texto esperado; no se cambia';
  end if;
  execute d;
end $do$;
