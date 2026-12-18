-- SV-0321 · Panel /admin/equipo-ia: ventas desde la caja real y dossier de la Mente Maestra al día.
--
-- Problemas (verificados el 16-12 con SELECT en producción):
-- 1) Las tarjetas "Ventas hoy/semana/mes" leían v_ventas (pedidos web completados + manual_sales).
--    manual_sales dejó de usarse el 18-nov y las ventas se anotan en la caja (finance), así que el panel
--    mostraba $0 con la caja en $2,7 M en diciembre.
-- 2) finanzas_resumen contaba como venta (y como gasto o compra de auto) el registro original que después
--    se anuló: el monto cuadraba porque la anulación lo resta, pero el N° de ventas y el ticket promedio no.
-- 3) El dossier listaba ventas anuladas junto a su corrección (parecían duplicadas).
-- 4) El panel mostraba el último dossier guardado (07-12): el cron del estratega está pausado y no hay clave
--    de IA. Ahora el panel pide el dossier al momento con dossier_al_dia() (solo administradores).
--
-- Criterio: una transacción cuenta si no es anulación (reverses_id is null) y nadie la anuló.
-- Los montos se calculan igual que antes (suma neta de asientos), porque la anulación ya los compensa.

-- Ventas de caja vigentes desde una fecha (zona Santiago), cada una en su propia fecha. Se excluyen las
-- anulaciones y las ventas anuladas: así una anulación hecha hoy de una venta de ayer no deja "hoy" en negativo.
create or replace function public.caja_ventas_desde(p_desde date)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('n', count(distinct t.id), 'total', coalesce(-sum(p.amount),0))
    from finance.transactions t
    join finance.postings p on p.transaction_id = t.id
    join finance.accounts a on a.id = p.account_id and a.type = 'income'
   where t.op_type in ('venta','venta_credito') and t.occurred_on >= p_desde and t.reverses_id is null
     and not exists (select 1 from finance.transactions x where x.reverses_id = t.id);
$$;
revoke execute on function public.caja_ventas_desde(date) from public, anon, authenticated;
grant execute on function public.caja_ventas_desde(date) to service_role;

-- Reemplazos sobre las definiciones vigentes. Cada uno exige encontrar el texto exacto: si la función
-- cambió desde el 16-12, la migración falla entera en vez de aplicar a medias.
do $m$
declare
  d text;
  antes text;
  no_anulada constant text := ' and t.reverses_id is null and not exists (select 1 from finance.transactions x where x.reverses_id = t.id))';
begin
  -- 1) Tarjetas del panel: caja real en vez de v_ventas.
  d := pg_get_functiondef('public.dashboard_equipo_ia'::regproc);
  antes := d;
  d := replace(d, $$(select jsonb_build_object('n', count(*), 'total', coalesce(sum(total),0)) from v_ventas where fecha >= d_hoy)$$, 'public.caja_ventas_desde(hoy)');
  d := replace(d, $$(select jsonb_build_object('n', count(*), 'total', coalesce(sum(total),0)) from v_ventas where fecha >= d_sem)$$, $$public.caja_ventas_desde(hoy - extract(isodow from hoy)::int + 1)$$);
  d := replace(d, $$(select jsonb_build_object('n', count(*), 'total', coalesce(sum(total),0)) from v_ventas where fecha >= d_mes)$$, $$public.caja_ventas_desde(date_trunc('month', hoy)::date)$$);
  if d = antes or position('v_ventas where fecha' in d) > 0 then
    raise exception 'dashboard_equipo_ia cambió: revisar la migración 20261216c';
  end if;
  execute d;

  -- 2) Conteos de finanzas_resumen sin registros anulados.
  d := pg_get_functiondef('public.finanzas_resumen'::regproc);
  antes := d;
  d := replace(d, $$t.op_type in ('venta','venta_credito') and t.occurred_on >= m0 and t.reverses_id is null)$$, $$t.op_type in ('venta','venta_credito') and t.occurred_on >= m0$$ || no_anulada);
  d := replace(d, $$t.op_type in ('gasto','compra_credito') and t.occurred_on >= m0 and t.reverses_id is null)$$, $$t.op_type in ('gasto','compra_credito') and t.occurred_on >= m0$$ || no_anulada);
  d := replace(d, $$t.op_type = 'compra_vehiculo' and t.occurred_on >= m0 and t.reverses_id is null)$$, $$t.op_type = 'compra_vehiculo' and t.occurred_on >= m0$$ || no_anulada);
  if (length(d) - length(antes)) <> 3 * (length(no_anulada) - length(' and t.reverses_id is null)')) then
    raise exception 'finanzas_resumen cambió: revisar la migración 20261216c';
  end if;
  execute d;

  -- 3) El listado del dossier no muestra ventas anuladas ni anulaciones.
  d := pg_get_functiondef('public.estratega_dossier'::regproc);
  antes := d;
  d := replace(d, $$t.op_type in ('venta','venta_credito') and t.description !~* '^anula' group by t.id$$,
                  $$t.op_type in ('venta','venta_credito') and t.reverses_id is null and not exists (select 1 from finance.transactions x where x.reverses_id = t.id) group by t.id$$);
  if d = antes then
    raise exception 'estratega_dossier cambió: revisar la migración 20261216c';
  end if;
  execute d;
end $m$;

-- 4) Dossier al momento para el panel, solo administradores.
create or replace function public.dossier_al_dia()
returns text language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_admin() or auth.role() = 'service_role') then
    raise exception 'no autorizado';
  end if;
  return public.estratega_dossier();
end $$;
revoke execute on function public.dossier_al_dia() from public, anon;
grant execute on function public.dossier_al_dia() to authenticated, service_role;
