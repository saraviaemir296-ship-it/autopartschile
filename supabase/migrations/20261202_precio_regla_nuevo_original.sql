-- 02-12-2026 · Regla de precio de Emir: precio usado = precio del repuesto ORIGINAL NUEVO en el mercado chileno
-- (repuesteras, importadores, Mercado Libre nuevo; NO concesionario, NO precio de India) menos "un poco".
-- Si el original nuevo no tiene stock en Chile, la sugerencia parte más alta y la decide Emir (puede subirla).
-- Nada cambia el precio publicado sin Emir: la página guarda la referencia y propone; Emir aprueba o aplica.
insert into public.crm_settings (key, value, description) values
 ('precio_factor_usado', '0.70'::jsonb, 'Precio usado = precio del original nuevo en el mercado chileno (repuesteras / ML nuevo, no concesionario) × este factor (0.70 = 30 % menos). Lo fija Emir.'),
 ('precio_factor_sin_stock', '0.90'::jsonb, 'Si el original nuevo no se consigue en Chile: sugerencia de partida. La decide Emir y puede subirla.'),
 ('precio_piso', '14990'::jsonb, 'Precio mínimo de una pieza suelta.')
on conflict (key) do nothing;

create or replace function public.redondear_990(x numeric) returns numeric
language sql immutable as $$ select greatest(990::numeric, round(x / 1000) * 1000 - 10) $$;

create or replace function public.precio_sugerido_regla(p_product bigint) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare p products; base numeric; hay boolean; f numeric; fu numeric; fs numeric; piso numeric; sug numeric;
begin
  if auth.uid() is not null and not public.is_staff() then raise exception 'no autorizado'; end if;
  select * into p from products where id = p_product;
  if p.id is null then return jsonb_build_object('error', 'no existe'); end if;
  base := nullif(p.metadata->>'precio_nuevo_cl', '')::numeric;
  if base is null or base <= 0 then return jsonb_build_object('sin_referencia', true, 'actual', p.price_sale); end if;
  select coalesce((select (value #>> '{}')::numeric from crm_settings where key = 'precio_factor_usado'), 0.70),
         coalesce((select (value #>> '{}')::numeric from crm_settings where key = 'precio_factor_sin_stock'), 0.90),
         coalesce((select (value #>> '{}')::numeric from crm_settings where key = 'precio_piso'), 14990)
    into fu, fs, piso;
  hay := coalesce(nullif(p.metadata->>'nuevo_hay_stock', '')::boolean, true);
  f := case when hay then fu else fs end;
  sug := greatest(piso, public.redondear_990(base * f));
  return jsonb_build_object('sugerido', sug, 'precio_nuevo', base, 'factor', f, 'hay_stock_nuevo', hay,
    'decide_emir', not hay, 'actual', p.price_sale,
    'dif_pct', case when p.price_sale > 0 then round(100 * (sug - p.price_sale) / p.price_sale, 1) end,
    'fuente', p.metadata->>'precio_nuevo_fuente', 'fecha', p.metadata->>'precio_nuevo_fecha');
end $$;

create or replace function public.precio_nuevo_guardar(p_product bigint, p_precio numeric, p_hay_stock boolean, p_fuente text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  if p_precio is null or p_precio <= 0 then
    update products set metadata = coalesce(metadata, '{}') - 'precio_nuevo_cl' - 'nuevo_hay_stock' - 'precio_nuevo_fuente' - 'precio_nuevo_fecha' - 'precio_nuevo_por'
     where id = p_product;
  else
    update products set metadata = coalesce(metadata, '{}') || jsonb_build_object(
        'precio_nuevo_cl', round(p_precio), 'nuevo_hay_stock', coalesce(p_hay_stock, true),
        'precio_nuevo_fuente', left(coalesce(nullif(btrim(p_fuente), ''), 'sin fuente'), 200),
        'precio_nuevo_fecha', to_char(now() at time zone 'America/Santiago', 'YYYY-MM-DD'), 'precio_nuevo_por', auth.uid())
     where id = p_product;
  end if;
  return public.precio_sugerido_regla(p_product);
end $$;

-- Emir aplica directo desde la página (solo administrador).
create or replace function public.precio_aplicar(p_product bigint, p_precio numeric) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'solo Emir puede fijar precios'; end if;
  if p_precio is null or p_precio <= 0 then raise exception 'precio inválido'; end if;
  update products set price_sale = round(p_precio), precio_sugerido = round(p_precio), precio_estado = 'fijado',
         precio_fijado_at = now(), precio_fijado_por = auth.uid(),
         metadata = coalesce(metadata, '{}') || jsonb_build_object('precio_regla_aplicado', to_char(now() at time zone 'America/Santiago', 'YYYY-MM-DD'))
   where id = p_product and deleted_at is null;
  return jsonb_build_object('ok', found, 'precio', round(p_precio));
end $$;

-- Propone en lote a Emir (2 tareas: con stock nuevo = regla; sin stock nuevo = decide Emir). Solo diferencias de 5 % o más.
create or replace function public.precio_regla_proponer() returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare r record; j jsonb; con jsonb := '[]'; sin jsonb := '[]'; txt_con text := ''; txt_sin text := ''; n1 int := 0; n2 int := 0; hoy text;
begin
  if auth.uid() is not null and not public.is_staff() then raise exception 'no autorizado'; end if;
  hoy := to_char(now() at time zone 'America/Santiago', 'YYYY-MM-DD');
  for r in select id, sku, name, price_sale from products
            where deleted_at is null and coalesce(stock, 0) > 0 and part_status not in ('vendida','no_disponible')
              and nullif(metadata->>'precio_nuevo_cl', '') is not null order by price_sale desc loop
    j := public.precio_sugerido_regla(r.id);
    continue when (j->>'sugerido') is null or abs((j->>'sugerido')::numeric - r.price_sale) < 0.05 * r.price_sale;
    if (j->>'hay_stock_nuevo')::boolean then
      con := con || jsonb_build_object('id', r.id, 'sku', r.sku, 'actual', r.price_sale, 'nuevo', (j->>'sugerido')::numeric);
      txt_con := txt_con || E'\n• ' || r.sku || ' ' || left(r.name, 45) || ': ' || public.fmt_clp(r.price_sale) || ' → ' || public.fmt_clp((j->>'sugerido')::numeric)
                 || ' (original nuevo ' || public.fmt_clp((j->>'precio_nuevo')::numeric) || ', ' || coalesce(j->>'fuente', '') || ')';
      n1 := n1 + 1;
    else
      sin := sin || jsonb_build_object('id', r.id, 'sku', r.sku, 'actual', r.price_sale, 'nuevo', (j->>'sugerido')::numeric);
      txt_sin := txt_sin || E'\n• ' || r.sku || ' ' || left(r.name, 45) || ': ' || public.fmt_clp(r.price_sale) || ' → sugerido ' || public.fmt_clp((j->>'sugerido')::numeric)
                 || ' (original nuevo sin stock en Chile, último precio visto: ' || public.fmt_clp((j->>'precio_nuevo')::numeric) || ')';
      n2 := n2 + 1;
    end if;
  end loop;
  if n1 > 0 and not public.tarea_pendiente_existe('precio_mercado', 'ajustar_precios_lote', 'regla_precio_nuevo', 'con_stock:' || hoy) then
    insert into agente_tareas (agente, accion, entidad_tipo, entidad_id, requiere_aprobacion, propuesta, salida)
    values ('precio_mercado', 'ajustar_precios_lote', 'regla_precio_nuevo', 'con_stock:' || hoy, true,
      'Regla de Emir: precio usado = original nuevo en el mercado chileno (no concesionario) menos el descuento fijado. ' || n1 || ' piezas cambian 5 % o más:' || txt_con
      || E'\n\nAprobar aplica todo. Para cambiar alguno, edita con líneas SKU=precio.', jsonb_build_object('items', con, 'regla', 'precio_nuevo_original'));
  end if;
  if n2 > 0 and not public.tarea_pendiente_existe('precio_mercado', 'ajustar_precios_lote', 'regla_precio_nuevo', 'sin_stock:' || hoy) then
    insert into agente_tareas (agente, accion, entidad_tipo, entidad_id, requiere_aprobacion, propuesta, salida)
    values ('precio_mercado', 'ajustar_precios_lote', 'regla_precio_nuevo', 'sin_stock:' || hoy, true,
      'DECIDE EMIR · el original nuevo no se consigue en Chile (la pieza escasea; se puede cobrar más). ' || n2 || ' piezas:' || txt_sin
      || E'\n\nEdita con líneas SKU=precio para poner tu precio; aprobar sin editar aplica la sugerencia.', jsonb_build_object('items', sin, 'regla', 'precio_nuevo_sin_stock'));
  end if;
  return jsonb_build_object('con_stock', n1, 'sin_stock', n2);
end $$;

revoke execute on function public.precio_sugerido_regla(bigint), public.precio_nuevo_guardar(bigint, numeric, boolean, text),
  public.precio_aplicar(bigint, numeric), public.precio_regla_proponer() from public, anon;
grant execute on function public.precio_sugerido_regla(bigint), public.precio_nuevo_guardar(bigint, numeric, boolean, text),
  public.precio_aplicar(bigint, numeric), public.precio_regla_proponer() to authenticated, service_role;

-- Cada día a las 09:20 junta lo cargado y se lo propone a Emir.
select cron.unschedule(jobname) from cron.job where jobname = 'precio-regla-nuevo-diario';
select cron.schedule('precio-regla-nuevo-diario', '20 12 * * 1-6', $c$select public.precio_regla_proponer()$c$);
