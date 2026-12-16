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

\copy (select d.vid, d.sistema, d.subsistema, d.pieza, d.lado, d.sku, d.confirmar, d.motivo, d.seguridad, d.parte_de, pc.pieza as parte_de_pieza, d.existente_id from d left join part_catalog pc on pc.id = d.parte_de order by d.vid, d.sku) to 'salida_despiece.csv' with csv header
