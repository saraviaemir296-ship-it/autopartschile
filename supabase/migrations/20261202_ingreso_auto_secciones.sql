-- INGRESO DE AUTO POR SECCIONES (02-12-2026) · pantalla /admin/ingreso-auto.html (equipo y Emir).
-- Sección 1: datos del auto (código, patente, VIN, km, costo solo Emir), mecánica, scanner (códigos de error) y choques/detalles.
-- Sección 2: lista de piezas con N° de parte, años, "también sirve en", estado (bien / con detalle / no vender) y precio:
--            el equipo PROPONE el precio y Emir lo APRUEBA. Nada se publica sin precio aprobado.
-- Sección 3: etiquetas QR (página de etiquetas existente).

-- 0) Seguridad: la tabla de autos era legible completa sin sesión (costo de compra, patente, VIN).
--    Sin sesión (anon) solo se pueden leer las columnas que usa el sitio público.
revoke select on public.vehiculos from anon;
grant select (id, codigo, marca, modelo, motor, anio_desde, anio_hasta, color, transmision, descripcion, images, slug,
              seo_title, meta_description, is_active, created_at, updated_at, traccion, combustible, transmisiones,
              direccion, frenos_traseros, turbo, hibrido, puertas, carroceria, confianza, en_desarme, fecha_ingreso,
              estado, imagen_png_url)
  on public.vehiculos to anon;

-- 1) Campos nuevos del ingreso (no quedan visibles sin sesión).
alter table public.vehiculos
  add column if not exists km integer,
  add column if not exists scanner_codigos jsonb not null default '[]'::jsonb,   -- [{codigo:'P0301', texto:'falla cilindro 1'}]
  add column if not exists danos jsonb not null default '[]'::jsonb,             -- [{zona:'frontal', detalle:'choque en parachoque'}]
  add column if not exists revision_at timestamptz,                              -- cuándo se registró scanner y choques
  add column if not exists revision_por uuid;

-- 2) Qué piezas conviene revisar según el scanner y los choques. Solo AVISA; la decisión la toma el equipo pieza por pieza.
create or replace function public.ingreso_revisar(p_nombre text, p_scanner jsonb, p_danos jsonb)
returns text[] language plpgsql immutable set search_path = public as $$
declare
  out text[] := '{}';
  c jsonb; cod text; z text; re text;
  n text := lower(translate(coalesce(p_nombre, ''), 'áéíóúÁÉÍÓÚ', 'aeiouAEIOU'));
begin
  for c in select * from jsonb_array_elements(coalesce(p_scanner, '[]'::jsonb)) loop
    cod := upper(coalesce(c->>'codigo', ''));
    re := case
      when cod ~ '^P03' then 'bobina|bujia|inyector|cable'
      when cod ~ '^P00(1|2)' then 'vvt|valvula|arbol de levas|sensor de leva|distribucion'
      when cod ~ '^P0(0|1|2)' then 'sensor|inyector|bomba de bencina|bomba de combustible|cuerpo de aceleracion|mariposa|flujometro'
      when cod ~ '^P04' then 'catalit|egr|canister|sonda|sensor de oxigeno'
      when cod ~ '^P05' then 'sensor de velocidad|cuerpo de aceleracion|mariposa|alternador'
      when cod ~ '^P06' then 'computador|ecu|modulo'
      when cod ~ '^P0(7|8|9)' then 'caja|transmision|solenoide|selector'
      when cod ~ '^P' then 'sensor|computador|ecu'
      when cod ~ '^C' then 'abs|sensor de rueda|modulo de freno|bomba de freno|direccion|cremallera'
      when cod ~ '^B' then 'airbag|cinta|modulo|bcm|pretensor|cinturon'
      when cod ~ '^U' then 'computador|ecu|modulo|bcm|abs|tablero'
      else null end;
    if re is not null and n ~ re then
      out := out || ('Scanner ' || cod || coalesce(': ' || nullif(btrim(c->>'texto'), ''), ''));
    end if;
  end loop;
  for c in select * from jsonb_array_elements(coalesce(p_danos, '[]'::jsonb)) loop
    z := lower(coalesce(c->>'zona', ''));
    re := case z
      when 'frontal' then 'parachoque delantero|capo|capot|foco delantero|farol delantero|faro|optico|neblinero|radiador|electroventilador|condensador|frontal|mascara|parrilla|tapabarro|bocina'
      when 'trasero' then 'parachoque trasero|portalon|maleta|foco trasero|farol trasero|silenciador|escape|tercer stop'
      when 'izquierdo' then '(puerta|espejo|tapabarro|vidrio|manilla|alzavidrio|zocalo|llanta|amortiguador|rueda).*izq'
      when 'derecho' then '(puerta|espejo|tapabarro|vidrio|manilla|alzavidrio|zocalo|llanta|amortiguador|rueda).*der'
      when 'techo' then 'techo|barras|parabrisas|sunroof'
      when 'interior' then 'asiento|tablero|airbag|volante|consola|tapiz|panel de puerta|radio'
      when 'motor' then 'motor|culata|carter|radiador|alternador|compresor|arranque'
      when 'inundado' then 'computador|ecu|modulo|bcm|tablero|radio|motor|caja|sensor|mazo'
      else null end;
    if re is not null and n ~ re then
      out := out || (initcap(z) || ': ' || coalesce(nullif(btrim(c->>'detalle'), ''), 'daño'));
    end if;
  end loop;
  return out;
end $$;

-- 3) Sección 1: guardar el auto. Equipo y Emir; costo y fecha de compra solo Emir.
create or replace function public.ingreso_guardar_auto(p_id bigint, p_datos jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  d jsonb := coalesce(p_datos, '{}'::jsonb);
  vid bigint := p_id;
  adm boolean := public.is_admin();
  cod text := nullif(upper(regexp_replace(btrim(coalesce(p_datos->>'codigo', '')), '\s+', '-', 'g')), '');
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  if cod is not null and exists (select 1 from vehiculos where codigo = cod and id is distinct from vid) then
    raise exception 'El código % ya lo tiene otro auto', cod;
  end if;
  if vid is null then
    if coalesce(btrim(d->>'marca'), '') = '' or coalesce(btrim(d->>'modelo'), '') = '' then raise exception 'Falta marca o modelo'; end if;
    insert into vehiculos (marca, modelo, is_active, en_desarme, fecha_ingreso)
    values (btrim(d->>'marca'), btrim(d->>'modelo'), false, true, (now() at time zone 'America/Santiago')::date)
    returning id into vid;
  elsif not exists (select 1 from vehiculos where id = vid) then
    raise exception 'El auto % no existe', vid;
  end if;

  update vehiculos v set
    marca           = case when d ? 'marca' and btrim(d->>'marca') <> '' then btrim(d->>'marca') else v.marca end,
    modelo          = case when d ? 'modelo' and btrim(d->>'modelo') <> '' then btrim(d->>'modelo') else v.modelo end,
    motor           = case when d ? 'motor' then nullif(btrim(d->>'motor'), '') else v.motor end,
    anio_desde      = case when d ? 'anio_desde' then nullif(d->>'anio_desde', '')::int else v.anio_desde end,
    anio_hasta      = case when d ? 'anio_hasta' then nullif(d->>'anio_hasta', '')::int else v.anio_hasta end,
    color           = case when d ? 'color' then nullif(btrim(d->>'color'), '') else v.color end,
    transmision     = case when d ? 'transmision' then nullif(btrim(d->>'transmision'), '') else v.transmision end,
    codigo          = case when d ? 'codigo' then cod else v.codigo end,
    patente         = case when d ? 'patente' then nullif(upper(regexp_replace(d->>'patente', '[^A-Za-z0-9]', '', 'g')), '') else v.patente end,
    vin             = case when d ? 'vin' then nullif(upper(regexp_replace(d->>'vin', '\s+', '', 'g')), '') else v.vin end,
    km              = case when d ? 'km' then nullif(regexp_replace(d->>'km', '\D', '', 'g'), '')::int else v.km end,
    fecha_ingreso   = case when d ? 'fecha_ingreso' then coalesce(nullif(d->>'fecha_ingreso', '')::date, v.fecha_ingreso) else v.fecha_ingreso end,
    traccion        = case when d ? 'traccion' then nullif(d->>'traccion', '') else v.traccion end,
    combustible     = case when d ? 'combustible' then nullif(d->>'combustible', '') else v.combustible end,
    direccion       = case when d ? 'direccion' then nullif(d->>'direccion', '') else v.direccion end,
    frenos_traseros = case when d ? 'frenos_traseros' then nullif(d->>'frenos_traseros', '') else v.frenos_traseros end,
    transmisiones   = case when d ? 'transmisiones' and jsonb_typeof(d->'transmisiones') = 'array'
                           then array(select jsonb_array_elements_text(d->'transmisiones')) else v.transmisiones end,
    turbo           = case when d ? 'turbo' then coalesce((d->>'turbo')::boolean, false) else v.turbo end,
    hibrido         = case when d ? 'hibrido' then coalesce((d->>'hibrido')::boolean, false) else v.hibrido end,
    images          = case when d ? 'images' and jsonb_typeof(d->'images') = 'array' then d->'images' else v.images end,
    scanner_codigos = case when d ? 'scanner_codigos' and jsonb_typeof(d->'scanner_codigos') = 'array' then d->'scanner_codigos' else v.scanner_codigos end,
    danos           = case when d ? 'danos' and jsonb_typeof(d->'danos') = 'array' then d->'danos' else v.danos end,
    revision_at     = case when coalesce((d->>'revision')::boolean, false) then now() else v.revision_at end,
    revision_por    = case when coalesce((d->>'revision')::boolean, false) then auth.uid() else v.revision_por end,
    costo_compra    = case when adm and d ? 'costo_compra' then nullif(regexp_replace(d->>'costo_compra', '\D', '', 'g'), '')::numeric else v.costo_compra end,
    fecha_compra    = case when adm and d ? 'fecha_compra' then nullif(d->>'fecha_compra', '')::date else v.fecha_compra end,
    updated_at      = now()
  where v.id = vid;
  return vid;
end $$;

-- 4) Sección 1 → leer el auto (el costo solo le llega a Emir).
create or replace function public.ingreso_auto(p_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  select to_jsonb(v) - 'seo_title' - 'meta_description' - 'descripcion' - 'notas_internas'
         || jsonb_build_object('es_admin', public.is_admin())
    into r from vehiculos v where v.id = p_id;
  if r is null then raise exception 'El auto % no existe', p_id; end if;
  if not public.is_admin() then r := r - 'costo_compra' - 'fecha_compra'; end if;
  return r;
end $$;

-- 5) Sección 2: la lista automática la puede armar el equipo (antes solo Emir). Las piezas nacen sin precio y ocultas.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.generar_despiece(bigint, boolean)'::regprocedure);
  if position('public.is_admin() or auth.role() = ''service_role''' in d) = 0 then raise exception 'generar_despiece: patrón no encontrado'; end if;
  execute replace(d, 'public.is_admin() or auth.role() = ''service_role''', 'public.is_staff() or auth.role() = ''service_role''');
  d := pg_get_functiondef('public.aplicar_despiece(bigint)'::regprocedure);
  if position('public.is_admin() or auth.role() = ''service_role''' in d) = 0 then raise exception 'aplicar_despiece: patrón no encontrado'; end if;
  execute replace(d, 'public.is_admin() or auth.role() = ''service_role''', 'public.is_staff() or auth.role() = ''service_role''');
end $$;

-- 6) Sección 2: la lista de piezas del auto, con lo que hay que revisar por scanner o choque.
create or replace function public.ingreso_piezas(p_vehiculo bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v vehiculos;
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  select * into v from vehiculos where id = p_vehiculo;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'sku', p.sku, 'name', p.name, 'category', p.category, 'oem', p.oem_number,
      'anios', case when jsonb_typeof(p.vehicle_compatibility) = 'object' then p.vehicle_compatibility->>'years' end,
      'tambien', p.metadata->>'tambien_sirve',
      'precio', p.price_sale, 'precio_estado', p.precio_estado,
      'sugerido', coalesce(p.precio_sugerido, nullif(p.metadata->>'precio_sugerido', '')::numeric),
      'propuesto', nullif(p.metadata->'precio_propuesto'->>'monto', '')::numeric,
      'estado', p.part_status, 'condicion', p.metadata->'condicion_ingreso',
      'revisar', to_jsonb(public.ingreso_revisar(p.name, v.scanner_codigos, v.danos)),
      'ubicacion', p.ubicacion_fisica,
      'fotos', case when jsonb_typeof(to_jsonb(p.images)) = 'array' then jsonb_array_length(to_jsonb(p.images)) else 0 end
    ) order by p.category nulls last, p.name)
    from products p where p.vehiculo_id = p_vehiculo and p.deleted_at is null
  ), '[]'::jsonb);
end $$;

-- 7) Sección 2: guardar una pieza. El equipo propone precio; si guarda Emir, el precio queda fijado.
--    Estado "no_vender" saca la pieza de la venta (no_disponible: se despublica y se pausa en Mercado Libre).
create or replace function public.ingreso_guardar_pieza(p_id bigint, p_datos jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  d jsonb := coalesce(p_datos, '{}'::jsonb);
  adm boolean := public.is_admin();
  p products;
  precio numeric := nullif(regexp_replace(coalesce(p_datos->>'precio', ''), '\D', '', 'g'), '')::numeric;
  est text := p_datos->'condicion'->>'estado';
  meta jsonb;
  nuevo_estado text;
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  select * into p from products where id = p_id and deleted_at is null;
  if p.id is null then raise exception 'La pieza % no existe', p_id; end if;
  meta := coalesce(p.metadata, '{}'::jsonb);
  nuevo_estado := p.part_status;

  if d ? 'tambien' then
    meta := case when btrim(coalesce(d->>'tambien', '')) = '' then meta - 'tambien_sirve' else meta || jsonb_build_object('tambien_sirve', btrim(d->>'tambien')) end;
  end if;
  if precio is not null and precio > 0 and not adm then
    meta := meta || jsonb_build_object('precio_propuesto', jsonb_build_object('monto', precio, 'por', auth.uid(), 'at', now()));
  end if;
  if est in ('bien', 'detalle', 'no_vender') then
    meta := meta || jsonb_build_object('condicion_ingreso', jsonb_build_object('estado', est, 'nota', nullif(btrim(coalesce(d->'condicion'->>'nota', '')), ''), 'por', auth.uid(), 'at', now()));
    if est = 'no_vender' and p.part_status not in ('vendida', 'no_disponible') then
      meta := meta || jsonb_build_object('part_status_antes', p.part_status);
      nuevo_estado := 'no_disponible';
    elsif est <> 'no_vender' and p.part_status = 'no_disponible' and meta ? 'part_status_antes' then
      nuevo_estado := meta->>'part_status_antes';
      meta := meta - 'part_status_antes';
    end if;
  end if;

  update products set
    oem_number = case when d ? 'oem' then nullif(btrim(d->>'oem'), '') else oem_number end,
    vehicle_compatibility = case
      when d ? 'anios' and jsonb_typeof(vehicle_compatibility) = 'object'
        then jsonb_set(vehicle_compatibility, '{years}', coalesce(to_jsonb(nullif(btrim(d->>'anios'), '')), 'null'::jsonb))
      else vehicle_compatibility end,
    metadata = case when adm and precio is not null and precio > 0 then meta - 'precio_propuesto' else meta end,
    price_sale = case when adm and precio is not null and precio > 0 then precio else price_sale end,
    precio_estado = case when adm and precio is not null and precio > 0 then 'fijado' else precio_estado end,
    part_status = nuevo_estado,
    updated_at = now()
  where id = p_id;
  return true;
end $$;

-- 8) Sección 2: agregar una pieza que no salió en la lista automática (nace oculta y sin precio).
create or replace function public.ingreso_agregar_pieza(p_vehiculo bigint, p_nombre text, p_categoria text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v vehiculos; n int; sku_n text; nombre text; anios text; nid bigint; slug_base text;
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  select * into v from vehiculos where id = p_vehiculo;
  if v.id is null then raise exception 'El auto % no existe', p_vehiculo; end if;
  if coalesce(v.codigo, '') = '' then raise exception 'Primero ponle un código al auto (sección 1)'; end if;
  if coalesce(btrim(p_nombre), '') = '' then raise exception 'Falta el nombre de la pieza'; end if;
  anios := case when v.anio_desde is null then null when v.anio_hasta is null or v.anio_hasta = v.anio_desde then v.anio_desde::text else v.anio_desde || '-' || v.anio_hasta end;
  nombre := btrim(p_nombre);
  if position(lower(v.modelo) in lower(nombre)) = 0 then
    nombre := nombre || ' ' || v.marca || ' ' || v.modelo || coalesce(' ' || v.motor, '') || coalesce(' ' || anios, '');
  end if;
  select coalesce(max(nullif(substring(sku from '-(\d+)$'), '')::int), 0) + 1 into n from products where sku like v.codigo || '-%';
  sku_n := v.codigo || '-' || lpad(n::text, 3, '0');
  slug_base := lower(regexp_replace(regexp_replace(translate(nombre, 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN'), '[^a-zA-Z0-9]+', '-', 'g'), '(^-|-$)', '', 'g'));
  insert into products (sku, name, brand, category, vehicle_compatibility, price_sale, stock, is_own_stock, is_active, slug,
                        vehiculo_cod, vehiculo_id, part_status, metadata)
  values (sku_n, nombre, v.marca, nullif(btrim(p_categoria), ''),
          jsonb_build_object('make', v.marca, 'model', v.modelo, 'years', anios, 'engine', v.motor),
          null, 1, true, false, left(slug_base, 90) || '-' || lower(sku_n),
          v.codigo, v.id, 'en_vehiculo', jsonb_build_object('origen', 'ingreso_manual', 'creado_por', auth.uid()))
  returning id into nid;
  return nid;
end $$;

-- 9) Emir aprueba los precios propuestos por el equipo (todos los del auto o los elegidos).
create or replace function public.ingreso_aprobar_precios(p_vehiculo bigint, p_ids bigint[] default null)
returns integer language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'Solo Emir aprueba precios'; end if;
  update products set
    price_sale = (metadata->'precio_propuesto'->>'monto')::numeric,
    precio_estado = 'fijado',
    metadata = (metadata - 'precio_propuesto') || jsonb_build_object('precio_aprobado', metadata->'precio_propuesto' || jsonb_build_object('aprobado_at', now())),
    updated_at = now()
  where vehiculo_id = p_vehiculo and deleted_at is null and metadata ? 'precio_propuesto'
    and coalesce((metadata->'precio_propuesto'->>'monto')::numeric, 0) > 0
    and (p_ids is null or id = any(p_ids));
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.ingreso_guardar_auto(bigint, jsonb) from public, anon;
revoke execute on function public.ingreso_auto(bigint) from public, anon;
revoke execute on function public.ingreso_piezas(bigint) from public, anon;
revoke execute on function public.ingreso_guardar_pieza(bigint, jsonb) from public, anon;
revoke execute on function public.ingreso_agregar_pieza(bigint, text, text) from public, anon;
revoke execute on function public.ingreso_aprobar_precios(bigint, bigint[]) from public, anon;
revoke execute on function public.generar_despiece(bigint, boolean) from public, anon;
revoke execute on function public.aplicar_despiece(bigint) from public, anon;
grant execute on function public.ingreso_guardar_auto(bigint, jsonb) to authenticated, service_role;
grant execute on function public.ingreso_auto(bigint) to authenticated, service_role;
grant execute on function public.ingreso_piezas(bigint) to authenticated, service_role;
grant execute on function public.ingreso_guardar_pieza(bigint, jsonb) to authenticated, service_role;
grant execute on function public.ingreso_agregar_pieza(bigint, text, text) to authenticated, service_role;
grant execute on function public.ingreso_aprobar_precios(bigint, bigint[]) to authenticated, service_role;
grant execute on function public.generar_despiece(bigint, boolean) to authenticated, service_role;
grant execute on function public.aplicar_despiece(bigint) to authenticated, service_role;
