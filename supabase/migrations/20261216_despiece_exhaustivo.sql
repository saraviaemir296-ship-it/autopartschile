-- DESPIECE EXHAUSTIVO (16-12-2026) · SV-0315. PREPARADA, NO APLICADA: aplicarla en producción requiere el visto bueno de Emir.
-- Amplía el sistema que ya existe (part_catalog + generar_despiece + aplicar_despiece); no crea uno paralelo.
--
-- 1) Ficha del auto más completa (generación, versión, códigos, tamaño, equipamiento). Nada de esto queda visible sin sesión.
-- 2) Reglas con tres respuestas: SÍ corresponde, NO corresponde, o DUDA porque falta un dato del auto.
--    Antes, si faltaba un dato el despiece no corría; ahora corre y marca "confirmar en el auto" lo que depende de ese dato.
-- 3) Catálogo de ~180 a ~300 piezas: más motor, transmisión, suspensión, frenos, seguridad, carrocería por tipo
--    (furgón, sedán, hatchback, pickup), iluminación, electrónica, climatización, interior, vidrios y ruedas.
--    Se reactivan las piezas que estaban apagadas (pistón, biela, embrague, rótulas, discos...).
-- 4) Cada pieza nueva nace TEÓRICA: oculta, sin precio y bloqueada para publicarse hasta que alguien la confirme en el auto.
--    Estados de existencia: teorica → pendiente_inspeccion → confirmada → desmontada → probada | danada | no_comercializable.
-- 5) Tareas por auto calculadas (no se crean miles de filas): por inspeccionar, por desmontar, por fotografiar, por etiquetar,
--    por poner precio, listas para publicar. Función despiece_tareas(vehiculo).
-- 6) Valor potencial sin contar dos veces un conjunto y sus partes (part_catalog.parte_de).
-- Reversible: rollback en supabase/rollback/20261216_despiece_exhaustivo_rollback.sql.

-- ───────────────────────── 1) Ficha del auto ─────────────────────────
alter table public.vehiculos
  add column if not exists generacion text,
  add column if not exists version text,
  add column if not exists pais_fabricacion text,
  add column if not exists codigo_motor text,
  add column if not exists cilindrada_cc integer,
  add column if not exists cilindros integer,
  add column if not exists codigo_caja text,
  add column if not exists tamano text,          -- chico | mediano | grande | comercial
  add column if not exists segmento text,
  add column if not exists equipamiento jsonb not null default '{}'::jsonb,   -- {"camara_retroceso": true, "adblue": false, ...}; ausente = no se sabe
  add column if not exists identificacion jsonb not null default '{}'::jsonb; -- de dónde salió cada dato: {"codigo_motor": "etiqueta", "traccion": "vin"}
do $$ begin
  alter table public.vehiculos add constraint vehiculos_tamano_chk check (tamano is null or tamano in ('chico','mediano','grande','comercial'));
exception when duplicate_object then null; end $$;

-- ───────────────────────── 2) Catálogo: columnas nuevas ─────────────────────────
alter table public.part_catalog
  add column if not exists subsistema text,
  add column if not exists seguridad boolean not null default false,   -- airbag, cinturón, estructural: inspección especializada antes de vender
  add column if not exists parte_de integer references public.part_catalog(id); -- componente de un conjunto (no suma dos veces al valorizar)

-- Control previo: el catálogo de producción debe ser el que se probó (183 piezas, máx. id 183) o esta misma migración ya aplicada.
-- Si alguien agregó piezas entre medio, se detiene: el rollback identifica las piezas nuevas por id > 183.
do $$ begin
  if (select max(id) from public.part_catalog) > 183
     and not exists (select 1 from public.part_catalog where pieza = 'Tapa de distribución') then
    raise exception 'El catálogo cambió desde la prueba (máx. id %): revisar antes de aplicar', (select max(id) from public.part_catalog);
  end if;
end $$;

-- ───────────────────────── 3) Reglas con tres respuestas ─────────────────────────
-- Devuelve true / false / null (null = el auto no tiene ese dato cargado).
create or replace function public.regla_clave(k text, val jsonb, v public.vehiculos)
returns boolean language plpgsql stable set search_path = public as $$
declare e text;
begin
  return case k
    when 'turbo'           then v.turbo = (val #>> '{}')::boolean
    when 'hibrido'         then v.hibrido = (val #>> '{}')::boolean
    when 'traccion'        then v.traccion = val #>> '{}'
    when 'traccion_in'     then case when v.traccion is null then null else v.traccion in (select jsonb_array_elements_text(val)) end
    when 'direccion'       then v.direccion = val #>> '{}'
    when 'combustible'     then v.combustible = val #>> '{}'
    when 'frenos_traseros' then v.frenos_traseros = val #>> '{}'
    when 'carroceria'      then v.carroceria = val #>> '{}'
    when 'carroceria_in'   then case when v.carroceria is null then null else v.carroceria in (select jsonb_array_elements_text(val)) end
    when 'tamano_in'       then case when v.tamano is null then null else v.tamano in (select jsonb_array_elements_text(val)) end
    -- transmisiones = '{auto}': automática sin tipo confirmado (AT, CVT, DCT o AMT) → sus piezas quedan en duda; la mecánica no.
    when 'tiene'           then case when coalesce(array_length(v.transmisiones,1),0) = 0 then null
                                     when (val #>> '{}') = any(v.transmisiones) then true
                                     when 'auto' = any(v.transmisiones) and (val #>> '{}') in ('at','cvt','dct','amt') then null
                                     else false end
    when 'tiene_in'        then case when coalesce(array_length(v.transmisiones,1),0) = 0 then null
                                     when exists (select 1 from jsonb_array_elements_text(val) x where x = any(v.transmisiones)) then true
                                     when 'auto' = any(v.transmisiones) and exists (select 1 from jsonb_array_elements_text(val) x where x in ('at','cvt','dct','amt')) then null
                                     else false end
    when 'puertas_min'     then v.puertas >= (val #>> '{}')::int
    -- equipamiento común: si no se sabe, queda en duda (se confirma mirando el auto)
    when 'equipo'          then (v.equipamiento ->> (val #>> '{}'))::boolean
    -- equipamiento poco común (premium): si no se sabe, se asume que NO lo tiene y no se lista
    when 'equipo_raro'     then coalesce(case lower(btrim(v.equipamiento ->> (val #>> '{}'))) when 'true' then true when 'false' then false end, false)
    else false end;
exception when others then
  e := sqlerrm;  -- un valor mal escrito en el equipamiento no debe botar el despiece entero
  return null;
end $$;

-- 'si' | 'no' | 'duda'. solo_si exige todas; no_si excluye con cualquiera.
create or replace function public.regla_estado(p_solo jsonb, p_no jsonb, v public.vehiculos)
returns text language plpgsql stable set search_path = public as $$
declare k text; val jsonb; r boolean; duda boolean := false;
begin
  for k, val in select * from jsonb_each(coalesce(p_solo, '{}'::jsonb)) loop
    r := public.regla_clave(k, val, v);
    if r is false then return 'no'; end if;
    if r is null then duda := true; end if;
  end loop;
  for k, val in select * from jsonb_each(coalesce(p_no, '{}'::jsonb)) loop
    r := public.regla_clave(k, val, v);
    if r is true then return 'no'; end if;
    if r is null then duda := true; end if;
  end loop;
  return case when duda then 'duda' else 'si' end;
end $$;

-- Qué datos del auto faltan para decidir una pieza (para el motivo "confirmar en el auto").
create or replace function public.regla_faltantes(p_solo jsonb, p_no jsonb, v public.vehiculos)
returns text language sql stable set search_path = public as $$
  select string_agg(distinct case
      when x.k in ('equipo','equipo_raro') then 'equipamiento (' || replace(x.val #>> '{}', '_', ' ') || ')'
      when x.k in ('carroceria','carroceria_in') then 'tipo de carrocería'
      when x.k in ('traccion','traccion_in') then 'tracción'
      when x.k in ('tiene','tiene_in') then 'tipo de caja'
      when x.k = 'direccion' then 'tipo de dirección'
      when x.k = 'frenos_traseros' then 'frenos traseros (disco o tambor)'
      when x.k = 'puertas_min' then 'número de puertas'
      when x.k = 'tamano_in' then 'tamaño del auto'
      else x.k end, ', ')
  from (select * from jsonb_each(coalesce(p_solo,'{}'::jsonb)) union all select * from jsonb_each(coalesce(p_no,'{}'::jsonb))) x(k, val)
  where public.regla_clave(x.k, x.val, v) is null
$$;

-- ───────────────────────── 4) Ajustes a piezas existentes ─────────────────────────
-- Reactivar lo que estaba apagado: Emir pidió el listado completo (16-12).
-- Solo en la primera aplicación (si no existen todavía las piezas nuevas): así una segunda corrida no pisa lo que Emir apague después.
do $$ begin
  if not exists (select 1 from public.part_catalog where pieza = 'Tapa de distribución') then
    update public.part_catalog set activo = true where id in (7,8,15,16,24,26,27,28,41,136,137,140,142,157,165) and not activo;
    update public.part_catalog set seguridad = true where id in (63,114,115,116,117,106,107);
  end if;
end $$;
-- Evitar duplicados bencina/diésel: el diésel tiene sus propios inyectores, riel y portafiltro.
update public.part_catalog set no_si = '{"combustible":"diesel"}' where id in (52,53) and no_si = '{}'::jsonb;
-- El TCM también existe en CVT, doble embrague y AMT.
update public.part_catalog set solo_si = '{"tiene_in":["at","cvt","dct","amt"]}' where id = 61 and solo_si = '{"tiene":"at"}'::jsonb;
-- Lo de 4x4 también aplica a AWD.
update public.part_catalog set solo_si = '{"traccion_in":["4x4","awd"]}' where id in (34,163,164,165,166,167,168,169,170) and solo_si = '{"traccion":"4x4"}'::jsonb;
update public.part_catalog set no_si = '{"traccion_in":["fwd","4x4","awd"]}' where id in (33,35) and no_si = '{"traccion_in":["fwd","4x4"]}'::jsonb;
-- Un furgón no tiene "puerta trasera" de pasajeros: tiene corredera y puertas de carga (piezas nuevas abajo).
update public.part_catalog set no_si = '{"carroceria":"furgon"}' where id = 94 and no_si = '{}'::jsonb;
-- La gata y herramientas existen en todos los autos, no solo en pickup.
update public.part_catalog set solo_si = '{}'::jsonb where id = 183 and solo_si = '{"carroceria":"pickup"}'::jsonb;
-- Seguridad (inspección especializada antes de vender): se marca arriba, solo en la primera aplicación.

-- ───────────────────────── 5) Piezas nuevas ─────────────────────────
-- (sistema, subsistema, pieza, como_busca, solo_si, no_si, por_lado, seguridad). Solo se insertan si no existe ya una con ese nombre.
with nuevas(sistema, subsistema, pieza, como_busca, solo_si, no_si, por_lado, seguridad) as (values
  -- Motor
  ('Motor','Distribución','Tapa de distribución','tapa distribucion, cubre cadena','{}','{}',false,false),
  ('Motor','Accesorios','Polea tensora / tensor de correa de accesorios','polea tensora, tensor correa alternador, polea loca','{}','{}',false,false),
  ('Motor','Lubricación','Base de filtro de aceite','base filtro aceite','{}','{}',false,false),
  ('Motor','Lubricación','Enfriador de aceite','enfriador aceite, intercambiador aceite','{}','{}',false,false),
  ('Motor','Lubricación','Sensor de presión de aceite','bulbo aceite, sensor presion aceite','{}','{}',false,false),
  ('Motor','Refrigeración del motor','Carcasa de termostato / toma de agua','carcasa termostato, toma de agua','{}','{}',false,false),
  ('Motor','Admisión','Caja de filtro de aire','caja filtro aire, portafiltro aire','{}','{"combustible":"diesel"}',false,false),
  ('Motor','Admisión','Ducto de admisión','ducto admision, manguera admision','{}','{}',false,false),
  ('Motor','Admisión','Flujómetro (sensor MAF)','flujometro, sensor maf','{}','{"combustible":"diesel"}',false,false),
  ('Motor','Sensores','Sensor de detonación','sensor detonacion, sensor de golpe','{}','{"combustible":"diesel"}',false,false),
  ('Motor','Distribución','Válvula VVT / solenoide de distribución variable','vvt, solenoide vvt','{}','{"combustible":"diesel"}',false,false),
  ('Motor','Vacío','Bomba de vacío','bomba vacio, bomba de vacio','{"turbo":true}','{}',false,false),
  ('Motor','Turbo','Intercooler (turbo bencina)','intercooler','{"turbo":true}','{"combustible":"diesel"}',false,false),
  ('Motor','Turbo','Mangueras de intercooler','manguera intercooler, manguera turbo','{"turbo":true}','{}',false,false),
  ('Motor','Turbo','Actuador / válvula wastegate del turbo','wastegate, actuador turbo','{"turbo":true}','{}',false,false),
  ('Motor','Inyección','Bomba de alta presión de bencina (inyección directa)','bomba alta presion bencina','{"equipo":"inyeccion_directa"}','{"combustible":"diesel"}',false,false),
  ('Motor','Encendido','Módulo de encendido','modulo encendido','{"equipo_raro":"modulo_encendido"}','{"combustible":"diesel"}',false,false),
  -- Diésel
  ('Diésel','Precalentamiento','Módulo / relé de precalentamiento','rele precalentamiento, modulo bujias','{"combustible":"diesel"}','{}',false,false),
  ('Diésel','Postratamiento','Filtro de partículas (DPF)','dpf, filtro particulas','{"combustible":"diesel"}','{}',false,false),
  ('Diésel','Postratamiento','Sensor de presión diferencial (DPF)','sensor presion diferencial, sensor dpf','{"combustible":"diesel"}','{}',false,false),
  ('Diésel','Postratamiento','Catalizador diésel (DOC)','catalizador diesel, doc','{"combustible":"diesel"}','{}',false,false),
  ('Diésel','Postratamiento','Sistema AdBlue / SCR (estanque, bomba e inyector)','adblue, scr, urea','{"combustible":"diesel","equipo":"adblue"}','{}',false,false),
  ('Diésel','Inyección','Sensor de presión del riel','sensor presion riel, sensor common rail','{"combustible":"diesel"}','{}',false,false),
  ('Diésel','Inyección','Regulador / válvula de presión de combustible diésel','regulador presion diesel, valvula dosificadora','{"combustible":"diesel"}','{}',false,false),
  ('Diésel','Calefacción','Calefactor eléctrico PTC','calefactor ptc, resistencia ptc','{"combustible":"diesel"}','{}',false,false),
  -- Caja y transmisión
  ('Caja y transmisión','Caja','Carcasa de caja','carcasa caja','{}','{}',false,false),
  ('Caja y transmisión','Caja','Soporte de caja','soporte caja, taco caja','{}','{}',false,false),
  ('Caja y transmisión','Caja','Sensor de velocidad (VSS)','sensor velocidad, vss','{}','{}',false,false),
  ('Caja y transmisión','Caja','Switch de retroceso','switch marcha atras, interruptor retroceso','{"tiene":"mt"}','{}',false,false),
  ('Caja y transmisión','Embrague','Horquilla de embrague','horquilla embrague','{"tiene":"mt"}','{}',false,false),
  ('Caja y transmisión','Embrague','Bombín de embrague (cilindro receptor)','bombin embrague, cilindro receptor','{"tiene":"mt"}','{}',false,false),
  ('Caja y transmisión','Embrague','Pedal de embrague','pedal embrague','{"tiene":"mt"}','{}',false,false),
  ('Caja y transmisión','Automática','Convertidor de torque','convertidor, convertidor de par','{"tiene":"at"}','{}',false,false),
  ('Caja y transmisión','Automática','Cuerpo de válvulas','cuerpo valvulas, valve body','{"tiene_in":["at","cvt"]}','{}',false,false),
  ('Caja y transmisión','Automática','Solenoides de caja automática','solenoide caja','{"tiene_in":["at","cvt","dct"]}','{}',false,false),
  ('Caja y transmisión','Automática','Enfriador de transmisión','enfriador caja, radiador caja','{"tiene_in":["at","cvt","dct"]}','{}',false,false),
  ('Caja y transmisión','Automática','Caja CVT','caja cvt','{"tiene":"cvt"}','{}',false,false),
  ('Caja y transmisión','Automática','Caja de doble embrague (DCT)','caja dct, doble embrague','{"tiene":"dct"}','{}',false,false),
  ('Caja y transmisión','Automática','Actuador de caja AMT','actuador amt, actuador caja robotizada','{"tiene":"amt"}','{}',false,false),
  ('Tracción 4x4','AWD','Unidad de transferencia AWD (PTU)','ptu, transferencia awd','{"traccion":"awd"}','{}',false,false),
  ('Tracción 4x4','AWD','Acoplamiento trasero AWD','acoplamiento awd, haldex','{"traccion":"awd"}','{}',false,false),
  -- Dirección y suspensión
  ('Dirección y suspensión','Suspensión delantera','Bujes de bandeja','buje bandeja, bujes','{}','{}',true,false),
  ('Dirección y suspensión','Suspensión delantera','Bieleta / link estabilizador','bieleta, link estabilizador','{}','{}',true,false),
  ('Dirección y suspensión','Suspensión delantera','Base de amortiguador','base amortiguador, cazoleta','{}','{}',true,false),
  ('Dirección y suspensión','Suspensión delantera','Cuna / subchasis delantero','cuna motor, subchasis','{}','{}',false,true),
  ('Dirección y suspensión','Suspensión trasera','Maza / cubo trasero','maza trasera, cubo trasero','{}','{}',true,false),
  ('Dirección y suspensión','Suspensión trasera','Brazo de suspensión trasera','brazo trasero, brazo tensor','{}','{}',true,false),
  ('Dirección y suspensión','Suspensión trasera','Paquete de resortes (ballestas)','paquete resortes, ballesta, muelle','{"carroceria":"pickup"}','{}',true,false),
  ('Dirección y suspensión','Suspensión neumática','Componentes de suspensión neumática','suspension neumatica, fuelle','{"equipo_raro":"suspension_neumatica"}','{}',false,false),
  ('Dirección y suspensión','Dirección','Módulo de dirección eléctrica (EPS)','modulo eps, computador direccion','{"direccion":"eps"}','{}',false,false),
  ('Dirección y suspensión','Dirección','Depósito de dirección hidráulica','deposito direccion hidraulica','{"direccion":"hidraulica"}','{}',false,false),
  ('Dirección y suspensión','Dirección','Caja de dirección','caja de direccion, caja direccion','{"equipo_raro":"caja_direccion"}','{}',false,false),
  -- Frenos y seguridad
  ('Frenos','Frenos traseros','Caliper trasero','caliper trasero','{"frenos_traseros":"disco"}','{}',true,false),
  ('Frenos','Frenos traseros','Disco de freno trasero','disco freno trasero','{"frenos_traseros":"disco"}','{}',true,false),
  ('Frenos','ABS','Sensor ABS','sensor abs, sensor rueda','{}','{}',true,false),
  ('Frenos','Hidráulico','Depósito de líquido de frenos','deposito liquido freno','{}','{}',false,false),
  ('Frenos','Estacionamiento','Freno de estacionamiento eléctrico (motor y módulo)','freno mano electrico, epb','{"equipo_raro":"freno_mano_electrico"}','{}',false,false),
  ('Frenos','Pedalera','Pedal de acelerador electrónico','pedal acelerador','{}','{}',false,false),
  ('Interior y seguridad','SRS','Cinta / espiral de airbag','cinta airbag, espiral airbag, clock spring','{}','{}',false,true),
  ('Interior y seguridad','SRS','Sensor de impacto','sensor impacto, sensor airbag','{}','{}',true,true),
  ('Interior y seguridad','SRS','Pretensor de cinturón','pretensor','{}','{}',true,true),
  ('Interior y seguridad','SRS','Airbag de cortina','airbag cortina','{"equipo":"airbags_cortina"}','{}',true,true),
  ('Interior y seguridad','SRS','Airbag lateral de asiento','airbag lateral, airbag asiento','{"equipo":"airbags_laterales"}','{}',true,true),
  ('Interior y seguridad','SRS','Airbag de rodilla','airbag rodilla','{"equipo_raro":"airbag_rodilla"}','{}',false,true),
  -- Carrocería exterior
  ('Carrocería exterior','Frontal','Rejilla de parachoques','rejilla parachoque, rejilla','{}','{}',false,false),
  ('Carrocería exterior','Frontal','Cerradura de capot','chapa capot, cerradura capot','{}','{}',false,false),
  ('Carrocería exterior','Frontal','Piola de capot','piola capot','{}','{}',false,false),
  ('Carrocería exterior','Frontal','Soporte de parachoques','soporte parachoque','{}','{}',true,false),
  ('Carrocería exterior','Emblemas','Emblemas','emblema, logo','{}','{}',false,false),
  ('Carrocería exterior','Trasera','Panel trasero','panel trasero, cola','{}','{}',false,true),
  ('Carrocería exterior','Trasera','Cerradura de portalón','chapa portalon, cerradura portalon','{}','{"carroceria_in":["sedan","pickup"]}',false,false),
  ('Carrocería exterior','Trasera','Amortiguadores de portalón','amortiguador portalon, piston portalon','{}','{"carroceria_in":["sedan","pickup","furgon"]}',false,false),
  ('Carrocería exterior','Trasera','Tapa de maletero','tapa maletero, tapa maleta','{"carroceria":"sedan"}','{}',false,false),
  ('Carrocería exterior','Trasera','Cerradura de maletero','chapa maleta, cerradura maletero','{"carroceria":"sedan"}','{}',false,false),
  ('Carrocería exterior','Accesorios','Alerón / spoiler','aleron, spoiler','{"equipo":"aleron"}','{}',false,false),
  ('Carrocería exterior','Accesorios','Barras de techo','barras techo, rieles techo','{"equipo":"barras_techo"}','{}',false,false),
  ('Carrocería exterior','Accesorios','Enganche de remolque','enganche, tiro arrastre','{"equipo_raro":"enganche"}','{}',false,false),
  ('Carrocería exterior','Laterales','Moldura de paso de rueda','moldura paso rueda, cubre tapabarro','{"carroceria":"suv"}','{}',true,false),
  ('Carrocería exterior','Furgón','Puerta lateral corrediza','puerta corrediza','{"carroceria":"furgon"}','{}',true,false),
  ('Carrocería exterior','Furgón','Riel de puerta corrediza','riel puerta corrediza','{"carroceria":"furgon"}','{}',true,false),
  ('Carrocería exterior','Furgón','Puertas traseras de carga','puerta trasera furgon, puertas batientes','{"carroceria":"furgon"}','{}',true,false),
  ('Carrocería exterior','Furgón','Mampara / separador de carga','mampara, separador carga','{"carroceria":"furgon"}','{}',false,false),
  -- Iluminación
  ('Iluminación','Delantera','Luz diurna (DRL)','luz diurna, drl','{"equipo":"drl"}','{}',true,false),
  ('Iluminación','Delantera','Balastro / módulo de xenón o LED','balastro, modulo led','{"equipo_raro":"faros_xenon_led"}','{}',true,false),
  ('Iluminación','Delantera','Motor regulador de altura de focos','regulador altura foco, motor nivelador','{}','{}',true,false),
  ('Iluminación','Trasera','Foco trasero de portalón','foco portalon, foco trasero interior','{"equipo":"foco_portalon"}','{}',true,false),
  ('Iluminación','Interior','Luz interior / plafón','plafon, luz interior','{}','{}',false,false),
  -- Eléctrico y electrónica
  ('Eléctrico y electrónica','Inmovilizador','Módulo inmovilizador','modulo inmovilizador','{}','{}',false,false),
  ('Eléctrico y electrónica','Inmovilizador','Antena / anillo del inmovilizador','anillo inmovilizador, antena inmovilizador','{}','{}',false,false),
  ('Eléctrico y electrónica','Batería','Batería 12 V','bateria','{}','{}',false,false),
  ('Eléctrico y electrónica','Multimedia','Pantalla multimedia','pantalla, pantalla tactil','{"equipo":"pantalla"}','{}',false,false),
  ('Eléctrico y electrónica','Multimedia','Parlantes','parlante','{}','{}',false,false),
  ('Eléctrico y electrónica','Multimedia','Amplificador','amplificador','{"equipo_raro":"amplificador"}','{}',false,false),
  ('Eléctrico y electrónica','Asistencia','Cámara de retroceso','camara retroceso','{"equipo":"camara_retroceso"}','{}',false,false),
  ('Eléctrico y electrónica','Asistencia','Sensores de estacionamiento','sensor estacionamiento, sensor retroceso','{"equipo":"sensores_estacionamiento"}','{}',false,false),
  ('Eléctrico y electrónica','Asistencia','Radar / cámara ADAS','radar adas, camara frontal, sensor angulo muerto','{"equipo_raro":"adas"}','{}',false,false),
  ('Eléctrico y electrónica','Asistencia','Sensor de lluvia','sensor lluvia','{"equipo_raro":"sensor_lluvia"}','{}',false,false),
  ('Eléctrico y electrónica','Mandos','Mandos de volante','mandos volante, botonera volante','{"equipo":"mandos_volante"}','{}',false,false),
  ('Eléctrico y electrónica','Mandos','Control de espejos eléctricos','control espejos, switch espejos','{"equipo":"espejos_electricos"}','{}',false,false),
  ('Eléctrico y electrónica','Mandos','Interruptores del tablero','interruptor, switch tablero','{}','{}',false,false),
  ('Eléctrico y electrónica','Puertas','Actuador de cierre centralizado','actuador chapa, motor cierre centralizado','{"equipo":"cierre_centralizado"}','{}',true,false),
  ('Eléctrico y electrónica','Puertas','Módulo de puerta','modulo puerta','{"equipo_raro":"modulo_puerta"}','{}',true,false),
  ('Eléctrico y electrónica','Puertas','Alzavidrios eléctrico trasero','alzavidrio trasero, motor alzavidrio trasero','{"puertas_min":4,"equipo":"alzavidrios_traseros_electricos"}','{"carroceria":"furgon"}',true,false),
  ('Eléctrico y electrónica','Limpiaparabrisas','Motor limpiaparabrisas trasero','motor limpia trasero','{}','{"carroceria_in":["sedan","pickup"]}',false,false),
  ('Eléctrico y electrónica','Ruedas','Sensor TPMS','tpms, sensor presion neumatico','{"equipo":"tpms"}','{}',false,false),
  -- Refrigeración y A/C
  ('Refrigeración y A/C','A/C','Cañerías de aire acondicionado','caneria aire acondicionado, tuberia a/c','{}','{}',false,false),
  ('Refrigeración y A/C','A/C','Válvula de expansión','valvula expansion','{}','{}',false,false),
  ('Refrigeración y A/C','Calefacción','Resistencia del ventilador de calefacción','resistencia calefaccion, resistencia blower','{}','{}',false,false),
  ('Refrigeración y A/C','Mandos','Panel de climatización','panel climatizador, mando aire acondicionado','{}','{}',false,false),
  -- Interior
  ('Interior y seguridad','Asientos','Asiento delantero','asiento delantero, asiento conductor, asiento copiloto','{}','{}',true,false),
  ('Interior y seguridad','Asientos','Asiento trasero','asiento trasero','{}','{"carroceria":"furgon"}',false,false),
  ('Interior y seguridad','Asientos','Tercera fila de asientos','tercera corrida, tercera fila','{"equipo_raro":"tercera_fila"}','{}',false,false),
  ('Interior y seguridad','Asientos','Apoyacabezas','apoyacabeza','{}','{}',false,false),
  ('Interior y seguridad','Asientos','Rieles de asiento','riel asiento','{}','{}',false,false),
  ('Interior y seguridad','Asientos','Componentes eléctricos de asiento','motor asiento, asiento electrico','{"equipo_raro":"asientos_electricos"}','{}',false,false),
  ('Interior y seguridad','Techo','Tapiz de techo','tapiz techo, techo interior','{}','{}',false,false),
  ('Interior y seguridad','Techo','Parasol','parasol, visera','{}','{}',true,false),
  ('Interior y seguridad','Piso','Alfombras','alfombra, piso','{}','{}',false,false),
  ('Interior y seguridad','Maletero','Bandeja cubre equipaje','bandeja portalon, cubre equipaje','{}','{"carroceria_in":["sedan","pickup","furgon"]}',false,false),
  ('Interior y seguridad','Consola','Apoyabrazos','apoyabrazo','{}','{}',false,false),
  ('Interior y seguridad','Molduras','Molduras interiores','molduras interiores, pilar, tapiz pilar','{}','{}',false,false),
  -- Vidrios y accesorios
  ('Vidrios','Puertas','Vidrio de puerta trasera','vidrio puerta trasera','{"puertas_min":4}','{"carroceria":"furgon"}',true,false),
  ('Vidrios','Laterales','Vidrio lateral fijo (custodia)','vidrio custodia, vidrio lateral','{}','{"carroceria":"sedan"}',true,false),
  ('Vidrios','Alzavidrios','Máquina alzavidrios (regulador)','maquina alzavidrios, regulador alzavidrio','{}','{}',true,false),
  ('Vidrios','Limpiaparabrisas','Brazo limpiaparabrisas','brazo limpia, brazo plumilla','{}','{}',false,false),
  ('Vidrios','Limpiaparabrisas','Varillaje limpiaparabrisas','varillaje limpia, mecanismo limpia','{}','{}',false,false),
  ('Vidrios','Limpiaparabrisas','Depósito de limpiaparabrisas','deposito agua limpia','{}','{}',false,false),
  ('Vidrios','Limpiaparabrisas','Bomba de agua de limpiaparabrisas','bomba limpia, motor sapito','{}','{}',false,false),
  ('Vidrios','Sellos','Burletes y sellos','burlete, goma puerta','{}','{}',false,false),
  -- Combustible y escape
  ('Combustible y escape','Estanque','Aforador / flotador','aforador, flotador, sensor nivel','{}','{}',false,false),
  ('Combustible y escape','Estanque','Cuello de llenado','cuello estanque, boca de llenado','{}','{}',false,false),
  ('Combustible y escape','Líneas','Tuberías de combustible','tuberia combustible, caneria bencina','{}','{}',false,false),
  ('Combustible y escape','Escape','Silenciador intermedio / resonador','silenciador intermedio, resonador','{}','{}',false,false),
  -- Ruedas
  ('Ruedas','Neumáticos','Neumático','neumatico','{}','{}',false,false)
)
insert into public.part_catalog (sistema, subsistema, pieza, como_busca, solo_si, no_si, por_lado, seguridad, orden, activo)
select n.sistema, n.subsistema, n.pieza, n.como_busca, n.solo_si::jsonb, n.no_si::jsonb, n.por_lado, n.seguridad,
       100000 + row_number() over (), true
from nuevas n
where not exists (select 1 from public.part_catalog c where public.txt_norm(c.pieza) = public.txt_norm(n.pieza));

-- Orden: las piezas nuevas quedan al final de su sistema (solo afecta cómo se listan).
do $$ begin   -- escalar una sola vez (idempotente): antes de esta migración el orden máximo era < 1000
  if (select max(orden) from public.part_catalog where orden < 100000) < 1000 then
    update public.part_catalog set orden = orden * 100 where orden < 100000;
  end if;
end $$;
update public.part_catalog c set orden = s.base + x.rk
from (select id, sistema, row_number() over (partition by sistema order by orden) rk from public.part_catalog where orden >= 100000) x,
     (select sistema, max(orden) as base from public.part_catalog where orden < 100000 group by sistema) s
where c.id = x.id and s.sistema = x.sistema;

-- Subsistema de las existentes (solo donde está vacío).
update public.part_catalog set subsistema = case
  when id between 1 and 4 then 'Conjunto' when id between 5 and 8 then 'Interno' when id in (15,16,17) then 'Distribución'
  when id in (9,10,18,19) then 'Lubricación' when id in (11,12,13) then 'Admisión y escape' when id = 14 then 'Soportes'
  when id = 20 then 'Turbo' when id in (21,22,23) then 'Caja' when id between 24 and 31 then 'Embrague y mandos'
  when id = 32 then 'Mandos' when id in (33,34,35) then 'Tracción' when id in (36,37) then 'Semiejes'
  when id between 38 and 43 then 'Refrigeración del motor' when id between 44 and 46 then 'A/C' when id between 47 and 49 then 'Calefacción'
  when id between 50 and 55 then 'Combustible' when id between 56 and 58 then 'Escape'
  when id between 59 and 63 then 'Módulos' when id in (64,65,66) then 'Carga y encendido' when id between 67 and 70 then 'Distribución eléctrica'
  when id between 71 and 76 then 'Sensores' when id between 77 and 82 then 'Accesorios eléctricos'
  else subsistema end
where subsistema is null;

-- Conjuntos y sus partes (para no sumar dos veces al valorizar un auto).
update public.part_catalog set parte_de = 1 where id in (2,3,4,5,6,7,8,9,10,15,16,17,18,19) and parte_de is null;
update public.part_catalog c set parte_de = 21 where c.pieza in ('Carcasa de caja') and parte_de is null;
update public.part_catalog set parte_de = 24 where id in (26,27,28) and parte_de is null;
update public.part_catalog set parte_de = 114 where id in (115,116,63) and parte_de is null;
update public.part_catalog c set parte_de = (select id from public.part_catalog where pieza = 'Asientos' limit 1)
  where c.pieza in ('Asiento delantero','Asiento trasero') and parte_de is null;

-- ───────────────────────── 6) Generar despiece (reemplaza la versión anterior) ─────────────────────────
-- Cambia la firma: agrega subsistema, confirmar, motivo, seguridad y parte_de. Solo exige el código del auto (prefijo de SKU).
-- Quién puede usar el despiece: equipo (is_staff), service_role, o una sesión de administración directa (editor SQL / MCP).
-- Autorización: personal del local, service_role o una sesión de administración (session_user, la sesión real).
create or replace function public.despiece_autorizado()
returns boolean language sql stable set search_path = public as $$
  select coalesce(public.is_staff(), false) or coalesce(auth.role(), '') = 'service_role' or session_user in ('postgres', 'supabase_admin')
$$;
revoke execute on function public.despiece_autorizado() from public, anon;
grant execute on function public.despiece_autorizado() to authenticated, service_role;

-- Los formularios guardan valores distintos a los de las reglas ('van', 'mecanica', 'automatica'): se traducen aquí.
create or replace function public.vehiculo_normalizado(v public.vehiculos)
returns public.vehiculos language plpgsql immutable set search_path = public as $$
begin
  v.carroceria := case lower(btrim(coalesce(v.carroceria, '')))
    when '' then null when 'van' then 'furgon' when 'furgón' then 'furgon' when 'camioneta' then 'pickup' when 'pick-up' then 'pickup'
    else lower(btrim(v.carroceria)) end;
  v.transmisiones := (select array_agg(distinct case lower(btrim(t))
      when 'mecanica' then 'mt' when 'mecánica' then 'mt' when 'manual' then 'mt'
      when 'automatica' then 'auto' when 'automática' then 'auto'
      else lower(btrim(t)) end)
    from unnest(coalesce(v.transmisiones, '{}'::text[])) t where btrim(coalesce(t, '')) <> '');
  return v;
end $$;

-- Qué tan bien calza el nombre de un producto con una pieza del catálogo: largo del término que calza (0 = no calza).
-- Sirve para que "Caliper trasero izquierdo" se asigne a "Caliper trasero" y no al caliper general.
create or replace function public.nombre_pieza_puntaje(p_name text, c public.part_catalog)
returns integer language sql stable set search_path = public as $$
  select case when public.txt_norm(p_name) ~ '(\+|\mkit\M|\mconjunto\M|\mcon\M)' then 0 else
    coalesce((select max(length(t)) from unnest(public.catalog_terms(c)) t where public.txt_norm(p_name) ~ ('^\s*' || t || '\M')), 0) end
$$;

drop function if exists public.aplicar_despiece(bigint);
drop function if exists public.generar_despiece(bigint, boolean);
create function public.generar_despiece(p_vehiculo_id bigint, p_preview boolean default true)
returns table(catalog_id integer, sistema text, subsistema text, pieza text, lado text, sku text, nombre text,
              precio_sugerido numeric, existente_id bigint, confirmar boolean, motivo text, seguridad boolean, parte_de integer)
language plpgsql security definer set search_path = public as $$
declare v public.vehiculos; anios text; base text;
begin
  if not public.despiece_autorizado() then raise exception 'no autorizado'; end if;
  select * into v from public.vehiculos where id = p_vehiculo_id;
  if not found then raise exception 'vehículo % no existe', p_vehiculo_id; end if;
  v := public.vehiculo_normalizado(v);
  if coalesce(v.codigo, '') = '' then raise exception 'Primero ponle un código al auto (sección 1 del ingreso)'; end if;
  anios := case when v.anio_desde is null then '' when v.anio_hasta is null or v.anio_hasta = v.anio_desde then v.anio_desde::text else v.anio_desde || '-' || v.anio_hasta end;
  base := trim(v.marca || ' ' || v.modelo || ' ' || coalesce(v.motor,'') || ' ' || anios);

  return query
  with piezas as (
    select c as cat, c.id as cid, c.sistema as csis, c.subsistema as csub, c.pieza as cpz, c.orden as cord,
           c.precio_sugerido as cps, c.seguridad as cseg, c.parte_de as cpar, l.lado as clado,
           public.regla_estado(c.solo_si, c.no_si, v) as est,
           public.regla_faltantes(c.solo_si, c.no_si, v) as falta
    from public.part_catalog c
    cross join lateral (select unnest(case when c.por_lado then array['izquierdo','derecho'] else array[null::text] end) as lado) l
    where c.activo
  ), asig as (
    -- Producto existente → su mejor pieza del catálogo: la que ya tiene en catalog_id, o la de término más largo.
    select distinct on (pr.id) pr.id as pid, c.id as cid, pr.lado as plado, public.txt_norm(pr.name) as pnom
    from public.products pr
    join public.part_catalog c on c.activo and (pr.catalog_id = c.id or (pr.catalog_id is null and public.nombre_pieza_puntaje(pr.name, c) > 0))
    where pr.vehiculo_id = v.id and pr.deleted_at is null
    order by pr.id, (pr.catalog_id = c.id) desc nulls last, public.nombre_pieza_puntaje(pr.name, c) desc, c.orden
  ), calce as (
    -- Cada producto calza con un solo lado (si es pieza por lado) y cada pieza/lado toma un solo producto.
    select distinct on (p.cid, p.clado) p.cid, p.clado, a.pid
    from piezas p join asig a on a.cid = p.cid
    where p.est <> 'no'
      and (p.clado is null or a.plado = p.clado
           or (a.plado is null and a.pnom ~ (case p.clado when 'izquierdo' then '\m(izq|izquierd|lh|piloto|conductor)' else '\m(der|derech|rh|copiloto|acompanante)' end)))
    order by p.cid, p.clado, a.pid
  ), cand as (
    select p.*, k.pid as ex_id
    from piezas p left join calce k on k.cid = p.cid and k.clado is not distinct from p.clado
    where p.est <> 'no'
  )
  select c.cid, c.csis, c.csub, c.cpz, c.clado,
    -- "-C" separa las piezas del catálogo de los SKU manuales correlativos (EXPL221-034 manual ≠ EXPL221-C034).
    v.codigo || '-C' || lpad(c.cid::text,3,'0') || case c.clado when 'izquierdo' then 'I' when 'derecho' then 'D' else '' end,
    c.cpz || coalesce(' lado ' || c.clado, '') || ' ' || base,
    c.cps, c.ex_id, c.est = 'duda',
    case when c.est = 'duda' then 'Confirmar en el auto: falta ' || c.falta end,
    c.cseg, c.cpar
  from cand c order by c.cord, c.clado nulls first;
end $$;

-- Crea las piezas que faltan como TEÓRICAS (ocultas, sin precio, bloqueadas para publicar) y vincula las que ya existen.
create function public.aplicar_despiece(p_vehiculo_id bigint)
returns table(creadas integer, vinculadas integer)
language plpgsql security definer set search_path = public as $$
declare v public.vehiculos; r record; nc int := 0; nv int := 0; anios text; slug_base text;
begin
  if not public.despiece_autorizado() then raise exception 'no autorizado'; end if;
  select * into v from public.vehiculos where id = p_vehiculo_id;
  anios := case when v.anio_desde is null then null when v.anio_hasta is null or v.anio_hasta = v.anio_desde then v.anio_desde::text else v.anio_desde || '-' || v.anio_hasta end;
  for r in select * from public.generar_despiece(p_vehiculo_id, true) loop
    -- Lo que está "por confirmar" (falta un dato del auto) NO se crea: se ve en la lista y se confirma en el auto.
    -- Así no nacen a la vez caja mecánica, automática y CVT, ni piezas de pickup en un sedán.
    if r.confirmar then continue; end if;
    if r.existente_id is not null then
      update public.products set catalog_id = r.catalog_id, lado = coalesce(lado, r.lado)
        where id = r.existente_id and catalog_id is null;
      if found then nv := nv + 1; end if;
      continue;
    end if;
    slug_base := lower(regexp_replace(regexp_replace(translate(r.nombre,'áéíóúüñÁÉÍÓÚÜÑ','aeiouunAEIOUUN'),'[^a-zA-Z0-9]+','-','g'),'(^-|-$)','','g'));
    insert into public.products (sku, name, brand, category, vehicle_compatibility, price_sale, stock, is_own_stock, is_active,
      slug, seo_title, meta_description, description, tags, vehiculo_cod, vehiculo_id, catalog_id, lado, part_status, precio_estado, metadata)
    select r.sku, r.nombre, v.marca, r.sistema,
      jsonb_build_object('make', v.marca, 'model', v.modelo, 'years', anios, 'engine', v.motor),
      null, 0, true, false,   -- stock 0: una pieza teórica no es stock hasta confirmarla en el auto
      left(slug_base, 90) || '-' || lower(r.sku),
      left(r.nombre, 60),
      left('Compre ' || lower(r.pieza) || coalesce(' lado ' || r.lado, '') || ' original usado para ' || v.marca || ' ' || v.modelo || coalesce(' ' || anios, '') || '. Repuesto de desarme, despacho a todo Chile y pago con Webpay.', 158),
      r.pieza || coalesce(' lado ' || r.lado, '') || ' original usado, retirado de un ' || v.marca || ' ' || v.modelo || coalesce(' ' || v.motor, '') || coalesce(' ' || anios, '') || ' en desarme. Confirme con su patente o N° OEM antes de comprar.',
      (select array_agg(btrim(t)) from unnest(string_to_array((select como_busca from public.part_catalog where id = r.catalog_id), ',')) t),
      v.codigo, v.id, r.catalog_id, r.lado, 'en_vehiculo', 'pendiente',
      jsonb_strip_nulls(jsonb_build_object('origen','despiece', 'existencia','teorica', 'confirmar', r.motivo,
        'requiere_inspeccion_especializada', case when r.seguridad then true end,
        'subsistema', r.subsistema, 'parte_de_catalogo', r.parte_de))
    where not exists (select 1 from public.products x where x.sku = r.sku);   -- sin depender de un índice único en sku
    if found then nc := nc + 1; end if;
  end loop;
  return query select nc, nv;
end $$;

revoke execute on function public.generar_despiece(bigint, boolean) from public, anon;
revoke execute on function public.aplicar_despiece(bigint) from public, anon;
grant execute on function public.generar_despiece(bigint, boolean) to authenticated, service_role;
grant execute on function public.aplicar_despiece(bigint) to authenticated, service_role;

-- ───────────────────────── 7) Existencia física y candado de publicación ─────────────────────────
create or replace function public.pieza_existencia(p_id bigint, p_estado text, p_nota text default null)
returns text language plpgsql security definer set search_path = public as $$
declare p public.products; meta jsonb; nuevo text := p_estado;
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  nuevo := lower(btrim(coalesce(nuevo, '')));
  if nuevo not in ('teorica','pendiente_inspeccion','confirmada','desmontada','probada','danada','no_comercializable') then
    raise exception 'Estado de existencia inválido: %', nuevo;
  end if;
  select * into p from public.products where id = p_id and deleted_at is null for update;
  if p.id is null then raise exception 'La pieza % no existe', p_id; end if;
  meta := coalesce(p.metadata, '{}'::jsonb);
  meta := meta || jsonb_build_object('existencia', nuevo,
    'existencia_hist', coalesce(meta->'existencia_hist', '[]'::jsonb) || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'de', meta->>'existencia', 'a', nuevo, 'nota', nullif(btrim(coalesce(p_nota,'')), ''), 'por', auth.uid(), 'at', now()))));
  if nuevo not in ('teorica','pendiente_inspeccion') then meta := meta - 'confirmar'; end if;
  update public.products set
    metadata = meta,
    -- Una pieza vendida o reservada (con abono) no cambia de estado comercial por esto: se revisa a mano.
    part_status = case
      when nuevo in ('danada','no_comercializable') and part_status not in ('vendida','reservada') then 'no_disponible'
      when nuevo = 'desmontada' and part_status = 'en_vehiculo' then 'desmontada'
      else part_status end,
    -- Se oculta siempre (también si está reservada: una reservada no se ofrece igual); el estado comercial queda como estaba.
    is_active = case when nuevo in ('danada','no_comercializable','teorica','pendiente_inspeccion') then false else is_active end,
    -- Las piezas del despiece nacen con stock 0; al confirmarlas físicamente pasan a 1. Nunca se toca el stock de las demás.
    stock = case when meta->>'origen' = 'despiece' and nuevo in ('confirmada','desmontada','probada') and coalesce(stock,0) = 0 then 1
                 when meta->>'origen' = 'despiece' and nuevo in ('teorica','pendiente_inspeccion','danada','no_comercializable') and part_status not in ('vendida','reservada') then 0
                 else stock end,
    updated_at = now()
  where id = p_id;
  return nuevo;
end $$;

-- Marcar etiqueta impresa (lo llama /admin/etiquetas.html después de imprimir).
create or replace function public.etiqueta_marcar(p_ids bigint[])
returns integer language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  update public.products set metadata = coalesce(metadata,'{}'::jsonb) || jsonb_build_object('etiqueta_impresa_at', now()), updated_at = now()
   where id = any(p_ids) and deleted_at is null;
  get diagnostics n = row_count;
  return n;
end $$;

-- Candado: una pieza que la IA "cree" que existe, o que está dañada, nunca queda publicada.
create or replace function public.products_candado_existencia()
returns trigger language plpgsql set search_path = public as $$
declare
  bloq constant text[] := array['teorica','pendiente_inspeccion','danada','no_comercializable'];
  ok constant text[] := array['confirmada','desmontada','probada'];
  ex_new text := lower(btrim(coalesce(new.metadata->>'existencia', '')));
  ex_old text := case when tg_op = 'UPDATE' then lower(btrim(coalesce(old.metadata->>'existencia', ''))) else '' end;
begin
  if new.is_active then
    -- Bloquea con mayúsculas o espacios ("Teorica ").
    if ex_new = any(bloq) then
      raise exception 'La pieza % (%) no se puede publicar: existencia "%" sin verificación física', new.sku, new.name, ex_new;
    end if;
    -- Bloquea el atajo de borrar o cambiar la clave: si venía bloqueada, solo sale con un estado verificado (vía pieza_existencia).
    if ex_old = any(bloq) and not (ex_new = any(ok)) then
      raise exception 'La pieza % (%) estaba "%": primero confirme su existencia en el auto', new.sku, new.name, ex_old;
    end if;
    -- Una pieza creada por el despiece nunca se publica sin estado de existencia verificado.
    -- Solo para las que entran al sistema de existencia (nuevas, o que ya tenían la clave): las ~429 piezas antiguas
    -- del despiece de octubre, publicadas y sin la clave, siguen funcionando como antes (17-12, prueba R13).
    if coalesce(new.metadata->>'origen', '') = 'despiece' and not (ex_new = any(ok))
       and (tg_op = 'INSERT' or coalesce(old.metadata, '{}'::jsonb) ? 'existencia') then
      raise exception 'La pieza % (%) viene del despiece y no tiene existencia verificada', new.sku, new.name;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists products_candado_existencia on public.products;
create trigger products_candado_existencia before insert or update of is_active, metadata on public.products
  for each row execute function public.products_candado_existencia();

-- ───────────────────────── 8) Tareas por auto (calculadas) ─────────────────────────
create or replace function public.despiece_tareas(p_vehiculo bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  with p as (
    select pr.*, coalesce(pr.metadata->>'existencia', 'sin_estado') as ex,
           case when jsonb_typeof(pr.images) = 'array' then jsonb_array_length(pr.images) else 0 end as nfotos
    from public.products pr where pr.vehiculo_id = p_vehiculo and pr.deleted_at is null
  )
  select jsonb_build_object(
    'total', count(*),
    'teoricas', count(*) filter (where ex in ('teorica','pendiente_inspeccion')),
    'confirmar_dato', count(*) filter (where metadata ? 'confirmar'),
    'seguridad_inspeccion', count(*) filter (where (metadata->>'requiere_inspeccion_especializada')::boolean and part_status not in ('vendida','no_disponible')),
    'por_desmontar', count(*) filter (where part_status = 'en_vehiculo' and ex not in ('teorica','pendiente_inspeccion','danada','no_comercializable')),
    'por_fotografiar', count(*) filter (where nfotos = 0 and part_status not in ('vendida','no_disponible') and ex not in ('teorica','pendiente_inspeccion')),
    'por_etiquetar', count(*) filter (where part_status = 'desmontada' and not (metadata ? 'etiqueta_impresa_at')),
    'sin_estante', count(*) filter (where part_status = 'desmontada' and coalesce(ubicacion_fisica,'') = ''),
    'sin_precio', count(*) filter (where coalesce(price_sale,0) = 0 and part_status not in ('vendida','no_disponible') and ex not in ('teorica','pendiente_inspeccion')),
    'listas_para_publicar', count(*) filter (where not is_active and nfotos > 0 and coalesce(price_sale,0) > 0 and stock > 0
                                              and part_status not in ('vendida','no_disponible') and ex not in ('teorica','pendiente_inspeccion','danada','no_comercializable')),
    'publicadas', count(*) filter (where is_active and stock > 0 and part_status not in ('vendida','no_disponible')),
    'vendidas', count(*) filter (where part_status = 'vendida'),
    'danadas_o_no_vender', count(*) filter (where ex in ('danada','no_comercializable') or part_status = 'no_disponible'))
  into r from p;
  return r;
end $$;

revoke execute on function public.pieza_existencia(bigint, text, text) from public, anon;
revoke execute on function public.etiqueta_marcar(bigint[]) from public, anon;
revoke execute on function public.despiece_tareas(bigint) from public, anon;
grant execute on function public.pieza_existencia(bigint, text, text) to authenticated, service_role;
grant execute on function public.etiqueta_marcar(bigint[]) to authenticated, service_role;
grant execute on function public.despiece_tareas(bigint) to authenticated, service_role;
