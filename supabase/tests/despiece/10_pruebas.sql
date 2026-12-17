-- Pruebas del despiece exhaustivo. Cada bloque imprime OK o corta con FALLA.
create or replace function pg_temp.ok(c boolean, msg text) returns void language plpgsql as $$
begin if c then raise notice 'OK: %', msg; else raise exception 'FALLA: %', msg; end if; end $$;
create temp table d as select 0 as vid, * from generar_despiece(21) limit 0;
insert into d select 21, * from generar_despiece(21);
insert into d select 36, * from generar_despiece(36);
insert into d select 42, * from generar_despiece(42);
update vehiculos set equipamiento = '{"adblue": false}' where id = 49;
insert into d select 49, * from generar_despiece(49);
insert into d select 901, * from generar_despiece(901);
insert into d select 902, * from generar_despiece(902);
create or replace function pg_temp.hay(v int, p text) returns boolean language sql as $$ select exists (select 1 from d where vid = v and pieza = p) $$;
create or replace function pg_temp.duda(v int, p text) returns boolean language sql as $$ select coalesce(bool_and(confirmar), false) from d where vid = v and pieza = p $$;

select pg_temp.ok((select count(*) from part_catalog where activo) >= 300, 'catálogo activo con 300+ piezas (' || (select count(*) from part_catalog where activo) || ')');
select pg_temp.ok((select count(*) from d where vid = 42) > 0, 'el 208 genera despiece aunque le falten dirección y frenos (' || (select count(*) from d where vid = 42) || ' filas)');
select pg_temp.ok(pg_temp.duda(42,'Bomba de dirección') and pg_temp.duda(42,'Dirección eléctrica (EPS)'), '208: bomba hidráulica y EPS quedan "confirmar en el auto"');
select pg_temp.ok((select motivo from d where vid=42 and pieza='Bomba de dirección') like '%tipo de dirección%', '208: el motivo dice qué dato falta');
select pg_temp.ok(not pg_temp.hay(49,'Bomba de bencina') and not pg_temp.hay(49,'Bobina de encendido') and not pg_temp.hay(49,'Inyectores'), 'Expert diésel: sin bomba de bencina, bobina ni inyectores de bencina');
select pg_temp.ok(pg_temp.hay(49,'Inyectores diésel') and pg_temp.hay(49,'Filtro de partículas (DPF)') and pg_temp.hay(49,'Turbo'), 'Expert diésel turbo: inyectores diésel, DPF y turbo');
select pg_temp.ok(not pg_temp.hay(49,'Sistema AdBlue / SCR (estanque, bomba e inyector)'), 'Expert sin AdBlue: no lista el sistema SCR');
select pg_temp.ok(pg_temp.hay(49,'Puerta lateral corrediza') and not pg_temp.hay(49,'Puerta trasera'), 'Expert furgón: puerta corrediza sí, puerta trasera de pasajeros no');
select pg_temp.ok(pg_temp.hay(901,'Caja de cambios mecánica') and not pg_temp.hay(901,'Caja de cambios automática') and not pg_temp.hay(901,'Caja CVT'), 'Morning mecánico: sin piezas de automática');
select pg_temp.ok(pg_temp.duda(901,'Puerta trasera'), 'Morning sin dato de puertas: puerta trasera queda por confirmar');
select pg_temp.ok(not pg_temp.hay(902,'Caja de cambios mecánica') and pg_temp.duda(902,'Caja CVT') and pg_temp.duda(902,'Caja de cambios automática'), 'ASX automática sin tipo: CVT y AT por confirmar, mecánica no');
select pg_temp.ok(pg_temp.duda(902,'Transfer (4x4)'), 'ASX sin dato de tracción: transfer por confirmar');
select pg_temp.ok(pg_temp.hay(21,'Transfer (4x4)') and not pg_temp.duda(21,'Transfer (4x4)') and not pg_temp.hay(21,'Caja de cambios mecánica'), 'Jeep 4x4 automático: transfer confirmado, sin caja mecánica');
select pg_temp.ok(not exists (select 1 from d where pieza in ('Componentes de suspensión neumática','Radar / cámara ADAS','Tercera fila de asientos')), 'equipamiento premium desconocido no se lista');
select pg_temp.ok((select count(*) from d where vid=42 and pieza='Foco trasero' and lado='izquierdo' and existente_id is not null) = 1, '208: foco trasero izquierdo existente se vincula (no se duplica)');
select pg_temp.ok(not exists (select 1 from d where sku !~ '-C[0-9]{3}[ID]?$'), 'todos los SKU de catálogo usan el formato COD-C###');
select pg_temp.ok((select bool_and(seguridad) from d where pieza in ('Airbag de volante','Pretensor de cinturón','Cinturón de seguridad')), 'airbags y cinturones marcados para inspección especializada');

-- aplicar: crea teóricas ocultas, sin precio, y es idempotente
select pg_temp.ok((select creadas from aplicar_despiece(49)) > 100, 'Expert: aplicar crea más de 100 piezas teóricas');
select pg_temp.ok((select creadas from aplicar_despiece(49)) = 0, 'aplicar dos veces no duplica');
select pg_temp.ok(not exists (select 1 from products where vehiculo_id=49 and metadata->>'existencia'='teorica' and (is_active or price_sale is not null or precio_estado <> 'pendiente')), 'las teóricas nacen ocultas, sin precio y con precio pendiente');
select pg_temp.ok((select count(*) from products where sku like 'EXPL221-0%') = 1 and exists (select 1 from products where sku = 'EXPL221-C001'), 'el SKU manual EXPL221-034 no choca con los del catálogo');

-- candado de publicación
do $$ declare pid bigint; begin
  select id into pid from products where vehiculo_id=49 and metadata->>'existencia'='teorica' limit 1;
  begin
    update products set is_active = true where id = pid;
    raise exception 'FALLA: se pudo publicar una pieza teórica';
  exception when raise_exception then
    if sqlerrm like 'FALLA%' then raise; end if;
    raise notice 'OK: una pieza teórica no se puede publicar (%)', left(sqlerrm, 60);
  end;
  perform pieza_existencia(pid, 'confirmada', 'vista en el auto');
  update products set is_active = true where id = pid;
  perform pg_temp.ok((select is_active from products where id = pid), 'confirmada en el auto: ya se puede publicar');
  perform pieza_existencia(pid, 'danada', 'golpeada');
  perform pg_temp.ok((select not is_active and part_status = 'no_disponible' from products where id = pid), 'dañada: se oculta y queda no disponible');
  perform pg_temp.ok(jsonb_array_length((select metadata->'existencia_hist' from products where id = pid)) = 2, 'queda historial de cada cambio de existencia');
end $$;

-- tareas calculadas y etiquetas
do $$ declare t jsonb; pid bigint; t2 jsonb; begin
  t := despiece_tareas(49);
  perform pg_temp.ok((t->>'teoricas')::int > 100 and t ? 'por_fotografiar' and t ? 'listas_para_publicar', 'despiece_tareas resume el avance del auto');
  select id into pid from products where vehiculo_id=49 and metadata->>'existencia'='teorica' limit 1;
  perform pieza_existencia(pid, 'desmontada');
  t := despiece_tareas(49);
  perform etiqueta_marcar(array[pid]);
  t2 := despiece_tareas(49);
  perform pg_temp.ok((t2->>'por_etiquetar')::int = (t->>'por_etiquetar')::int - 1, 'marcar etiqueta impresa baja "por etiquetar"');
end $$;

-- sin código del auto no hay SKU
do $$ begin
  insert into vehiculos (id, marca, modelo) values (903, 'X', 'Y');
  perform * from generar_despiece(903);
  raise exception 'FALLA: generó despiece sin código';
exception when raise_exception then
  if sqlerrm like 'FALLA%' then raise; end if;
  raise notice 'OK: sin código del auto pide el código (%)', sqlerrm;
end $$;


-- ───── Correcciones de la revisión independiente (16-12) ─────
-- R1: un cliente con cuenta (authenticated, sin staff) NO puede ver ni aplicar el despiece.
set test.staff = 'false';
set test.role = 'authenticated';
set session authorization authenticated;
do $$ begin
  perform * from generar_despiece(42);
  raise exception 'FALLA: un cliente sin staff pudo generar el despiece';
exception when raise_exception then
  if sqlerrm like 'FALLA%' then raise; end if;
  raise notice 'OK: un cliente con cuenta (sin staff) no puede generar el despiece (%)', sqlerrm;
end $$;
do $$ begin
  perform * from aplicar_despiece(42);
  raise exception 'FALLA: un cliente sin staff pudo aplicar el despiece';
exception when raise_exception then
  if sqlerrm like 'FALLA%' then raise; end if;
  raise notice 'OK: un cliente con cuenta (sin staff) no puede aplicar el despiece (%)', sqlerrm;
end $$;
reset session authorization;
set test.role = 'ninguno';   -- ni staff ni service_role: solo pasa por ser sesión de administración (session_user postgres)
-- R9: desde el editor SQL / MCP (sesión postgres, sin staff ni service_role) sí funciona.
select pg_temp.ok((select count(*) from generar_despiece(42)) > 0, 'sesión de administración directa (editor SQL / MCP) puede generar el despiece');
reset test.staff;
reset test.role;

-- R3: valores que guardan los formularios ('van', 'mecanica') se traducen a los de las reglas.
insert into vehiculos (id, codigo, marca, modelo, combustible, transmisiones, carroceria, traccion) values
  (904, 'VAN904', 'X', 'Furgon', 'diesel', '{mecanica}', 'van', 'fwd');
select pg_temp.ok(exists (select 1 from generar_despiece(904) where pieza = 'Puerta lateral corrediza')
              and not exists (select 1 from generar_despiece(904) where pieza = 'Puerta trasera'),
  'carrocería "van" del formulario se trata como furgón');
select pg_temp.ok(exists (select 1 from generar_despiece(904) where pieza = 'Caja de cambios mecánica' and not confirmar),
  'caja "mecanica" del formulario se trata como mecánica (salen caja y embrague)');

-- R4: aplicar NO crea lo que está por confirmar ni alternativas que se excluyen; nace con stock 0.
insert into vehiculos (id, codigo, marca, modelo) values (905, 'SOLO905', 'X', 'Solo codigo');
select * from aplicar_despiece(905);
select pg_temp.ok(not exists (select 1 from products where vehiculo_id = 905 and (metadata ? 'confirmar')),
  'aplicar no crea piezas "por confirmar" (auto con solo código: ' || (select count(*) from products where vehiculo_id = 905) || ' creadas)');
select pg_temp.ok((select count(*) from products where vehiculo_id = 905 and catalog_id in (21,22)) <= 1
              and not exists (select 1 from products where vehiculo_id = 905 and name ilike 'Caja CVT%'),
  'aplicar no crea a la vez caja mecánica, automática y CVT');
select pg_temp.ok(not exists (select 1 from products where metadata->>'origen' = 'despiece' and metadata->>'existencia' = 'teorica' and coalesce(stock,0) <> 0),
  'las piezas teóricas nacen con stock 0 (no inflan el stock ni la lista de espera)');

-- R5: cada producto existente se asigna a la pieza que mejor calza (no al caliper o asiento "general").
insert into products (sku, name, vehiculo_id, part_status, is_active, price_sale) values
  ('GCZ9298-901', 'Caliper trasero izquierdo', 21, 'desmontada', false, null),
  ('GCZ9298-902', 'Asiento delantero conductor', 21, 'desmontada', false, null),
  ('GCZ9298-903', 'Vidrio puerta trasera derecha', 21, 'desmontada', false, null);
create temp table d21 as select * from generar_despiece(21);
select pg_temp.ok((select existente_id from d21 where pieza = 'Caliper trasero' and lado = 'izquierdo') = (select id from products where sku = 'GCZ9298-901')
              and (select existente_id from d21 where pieza = 'Caliper' and lado = 'izquierdo') is null,
  '"Caliper trasero izquierdo" se vincula a Caliper trasero, no al caliper general');
select pg_temp.ok((select existente_id from d21 where pieza = 'Asiento delantero' and lado = 'izquierdo') = (select id from products where sku = 'GCZ9298-902')
              and (select existente_id from d21 where pieza = 'Asientos') is null,
  '"Asiento delantero conductor" se vincula a Asiento delantero izquierdo');
select pg_temp.ok((select existente_id from d21 where pieza = 'Vidrio de puerta trasera' and lado = 'derecho') = (select id from products where sku = 'GCZ9298-903')
              and (select count(*) from d21 where existente_id = (select id from products where sku = 'GCZ9298-903')) = 1,
  '"Vidrio puerta trasera derecha" se vincula a una sola pieza (vidrio trasero derecho)');

-- R7: el candado no se salta borrando la clave ni con mayúsculas.
do $$ declare pid bigint := (select id from products where vehiculo_id = 49 and metadata->>'existencia' = 'teorica' order by id limit 1); begin
  begin
    update products set is_active = true, metadata = metadata - 'existencia' where id = pid;
    raise exception 'FALLA: se publicó una teórica borrando la clave existencia';
  exception when raise_exception then if sqlerrm like 'FALLA%' then raise; end if; end;
  begin
    update products set is_active = true, metadata = jsonb_set(metadata, '{existencia}', '"Teorica "') where id = pid;
    raise exception 'FALLA: se publicó una teórica escrita con mayúscula';
  exception when raise_exception then if sqlerrm like 'FALLA%' then raise; end if; end;
  begin
    update products set is_active = true, metadata = metadata - 'existencia' - 'origen' where id = pid;
    raise exception 'FALLA: se publicó una teórica borrando existencia y origen';
  exception when raise_exception then if sqlerrm like 'FALLA%' then raise; end if; end;
  raise notice 'OK: el candado no se salta borrando la clave, con mayúsculas ni borrando el origen';
end $$;
do $$ declare pid bigint := (select id from products where vehiculo_id = 49 and metadata->>'existencia' = 'teorica' order by id desc limit 1); begin
  perform pieza_existencia(pid, 'confirmada', 'vista en el auto');
  perform pg_temp.ok((select stock from products where id = pid) = 1, 'confirmada en el auto: la pieza del despiece pasa de stock 0 a 1');
  perform pieza_existencia(pid, 'no_comercializable', 'no estaba');
  perform pg_temp.ok((select stock from products where id = pid) = 0, 'no comercializable: vuelve a stock 0');
end $$;

-- R13 (17-12): en producción hay ~429 piezas PUBLICADAS que vienen del despiece antiguo (origen=despiece, sin clave
-- "existencia"). El candado no puede romperlas: hay que poder actualizar su metadata y publicar/ocultar las antiguas.
-- Lo nuevo sigue bloqueado: insertar una pieza del despiece activa sin existencia verificada.
alter table products disable trigger products_candado_existencia;   -- la pieza antigua existía antes del candado
insert into products (sku, name, vehiculo_id, is_active, stock, metadata)
  values ('LEG-001', 'Pieza antigua del despiece publicada', 49, true, 1, '{"origen":"despiece"}');
alter table products enable trigger products_candado_existencia;
do $$ declare pid bigint := (select id from products where sku = 'LEG-001'); begin
  update products set metadata = metadata || '{"ml_status":"active"}' where id = pid;
  perform pg_temp.ok((select metadata->>'ml_status' from products where id = pid) = 'active', 'pieza antigua del despiece publicada: se puede actualizar su metadata');
  update products set is_active = false where id = pid;
  update products set is_active = true where id = pid;
  perform pg_temp.ok((select is_active from products where id = pid), 'pieza antigua del despiece: se puede ocultar y volver a publicar');
  begin
    insert into products (sku, name, vehiculo_id, is_active, stock, metadata) values ('NEW-001', 'Nueva sin verificar', 49, true, 1, '{"origen":"despiece"}');
    raise exception 'FALLA: se insertó publicada una pieza nueva del despiece sin existencia verificada';
  exception when raise_exception then if sqlerrm like 'FALLA%' then raise; end if; end;
  perform pg_temp.ok(true, 'pieza nueva del despiece sin existencia verificada no nace publicada');
  begin
    update products set metadata = metadata || '{"existencia":"confirmada"}' where id = pid;
    update products set metadata = metadata - 'existencia' where id = pid;
    raise exception 'FALLA: una pieza ya en el sistema de existencia quedó publicada sin estado al borrar la clave';
  exception when raise_exception then if sqlerrm like 'FALLA%' then raise; end if; end;
  perform pg_temp.ok(true, 'pieza con existencia confirmada no queda publicada si le borran la clave');
end $$;

-- R10: una pieza reservada (con abono) no cambia de estado comercial al marcarla dañada.
update products set part_status = 'reservada', is_active = true where sku = 'P208PT-007';
select pieza_existencia((select id from products where sku = 'P208PT-007'), 'danada', 'prueba');
select pg_temp.ok((select part_status from products where sku = 'P208PT-007') = 'reservada',
  'dañada no pasa a "no disponible" una pieza reservada');

-- R12: un valor mal escrito en equipamiento poco común no deja la pieza "en duda": no se lista.
update vehiculos set equipamiento = '{"suspension_neumatica": "quizas"}' where id = 905;
select pg_temp.ok(not exists (select 1 from generar_despiece(905) where pieza = 'Componentes de suspensión neumática'),
  'equipamiento raro mal escrito no se lista');

\copy (select d.vid, d.sistema, d.subsistema, d.pieza, d.lado, d.sku, d.confirmar, d.motivo, d.seguridad, d.parte_de, pc.pieza as parte_de_pieza, d.existente_id from d left join part_catalog pc on pc.id = d.parte_de order by d.vid, d.sku) to 'salida_despiece.csv' with csv header
