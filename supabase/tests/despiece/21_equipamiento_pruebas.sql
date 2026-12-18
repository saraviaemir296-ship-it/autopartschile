do $$
declare r jsonb; n0 int; n1 int; ok boolean; t text;
begin
  -- E1 textos de garantía eléctrica corregidos; los escritos a mano no se tocan
  if exists (select 1 from products where warranty ~* 'garant' and sku in ('W-1','W-2')) then raise exception 'FALLA E1: queda garantía en eléctricas'; end if;
  if (select warranty from products where sku='W-3') <> 'Sin garantía posventa (espejo, carrocería). Se revisa antes de la entrega.' then raise exception 'FALLA E1b: tocó un texto escrito a mano'; end if;
  if (select warranty from products where sku='W-4') <> 'Garantía de funcionamiento 7 días' then raise exception 'FALLA E1c: tocó la garantía mecánica'; end if;
  if exists (select 1 from products where sku in ('W-1','W-2') and (warranty ~* 'video|se prueba' or coalesce(metadata->>'warranty_previa','') = '')) then raise exception 'FALLA E1d: eléctrica promete prueba/video o no guardó el texto previo'; end if;
  if exists (select 1 from agente_tareas where agente='redes_sociales' and coalesce(salida->>'texto','') ~* 'video') then raise exception 'FALLA E1e: borrador de post promete video'; end if;
  raise notice 'OK: E1 textos eléctricos sin "garantía" ni promesa de prueba/video; mecánicos y escritos a mano intactos';
  -- E2 trigger por defecto: pieza eléctrica nueva sin garantía en el texto
  insert into products (sku, name, is_active, stock) values ('W-5','Motor de partida Q', false, 0);
  insert into products (sku, name, is_active, stock) values ('W-6','Capot Q', false, 0);
  if (select warranty from products where sku='W-5') ~* 'garant' then raise exception 'FALLA E2: eléctrica nueva con garantía'; end if;
  if (select warranty from products where sku='W-6') <> 'Garantía de funcionamiento 7 días' then raise exception 'FALLA E2b: mecánica nueva sin su garantía'; end if;
  raise notice 'OK: E2 piezas nuevas: eléctrica sin "garantía", mecánica con 7 días';
  -- E3 borrador pendiente corregido a usted
  select propuesta || (salida->>'texto') into t from agente_tareas where entidad_id = '999';
  if t ~ 'Pregunta por la tuya' or t ~ 'excepto piezas eléctricas' then raise exception 'FALLA E3: borrador sigue viejo'; end if;
  if t !~ 'Pregunte por la suya' then raise exception 'FALLA E3b: no quedó en usted'; end if;
  raise notice 'OK: E3 borrador pendiente pasado a usted';
  -- E4 post nuevo: usted y solo piezas publicadas
  update vehiculos set color = null where id = 21;
  insert into products (sku, name, vehiculo_id, is_active, stock, price_sale, part_status) values ('W-7','Pieza oculta con stock', 21, false, 1, 999999, 'desmontada');
  perform redes_post_desarme(21);
  select salida->>'texto' into t from agente_tareas where entidad_id = '21' order by id desc limit 1;
  if t ~ 'Pieza oculta con stock' then raise exception 'FALLA E4: el post nombra una pieza no publicada'; end if;
  if t ~* '\m(pregunta|tuya|tu)\M' then raise exception 'FALLA E4b: tuteo en el post: %', t; end if;
  raise notice 'OK: E4 post nuevo en usted y sin piezas ocultas';
  -- E5 equipamiento: clave desconocida rechazada
  begin perform vehiculo_equipamiento(21, 'cualquier_cosa', true); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALLA E5: aceptó una clave fuera de la lista'; end if;
  raise notice 'OK: E5 clave de equipamiento fuera de la lista rechazada';
  -- E6 sin ser staff: rechazado
  perform set_config('test.staff', 'false', true);
  begin perform vehiculo_equipamiento(21, 'camara_retroceso', true); ok := false; exception when others then ok := true; end;
  perform set_config('test.staff', 'true', true);
  if not ok then raise exception 'FALLA E6: un no-staff cambió el equipamiento'; end if;
  raise notice 'OK: E6 sin permiso de staff no se puede marcar equipamiento';
  -- E7 marcar "sí" crea las piezas que estaban en duda, como teóricas ocultas
  perform aplicar_despiece(21);
  select count(*) into n0 from products where vehiculo_id = 21 and deleted_at is null;
  r := vehiculo_equipamiento(21, 'camara_retroceso', true);
  select count(*) into n1 from products where vehiculo_id = 21 and deleted_at is null;
  if n1 <> n0 + 1 or (r->>'creadas')::int <> 1 then raise exception 'FALLA E7: no creó la cámara (% → %, %)', n0, n1, r; end if;
  if exists (select 1 from products where vehiculo_id = 21 and catalog_id in (select id from part_catalog where solo_si->>'equipo' = 'camara_retroceso') and (is_active or stock > 0 or coalesce(metadata->>'existencia','') <> 'teorica'))
    then raise exception 'FALLA E7b: la pieza nueva no quedó teórica y oculta'; end if;
  raise notice 'OK: E7 marcar "sí" crea la pieza como teórica oculta (% creadas)', r->>'creadas';
  -- E8 marcar "no" y "sin dato" se guardan; no crea nada nuevo
  r := vehiculo_equipamiento(21, 'tpms', false);
  if (select equipamiento->>'tpms' from vehiculos where id = 21) <> 'false' or (r->>'creadas')::int <> 0 then raise exception 'FALLA E8: "no" mal guardado'; end if;
  r := vehiculo_equipamiento(21, 'tpms', null);
  if (select equipamiento ? 'tpms' from vehiculos where id = 21) then raise exception 'FALLA E8b: "sin dato" no borró la clave'; end if;
  raise notice 'OK: E8 "no" y "sin dato" se guardan sin crear piezas';
end $$;
