-- APLICADA en producción el 2026-12-17 (con COMMIT) tras la aprobación de Emir (SV-0316). Morning = vehículo 50, ASX = vehículo 51; lotes 11→49 y 12→50.
-- PROPUESTA (nivel B): fichas de los autos en desarme para el despiece exhaustivo.
-- NO aplicar sin la aprobación explícita de Emir. Requiere aplicar antes
-- supabase/migrations/20261216_despiece_exhaustivo.sql (crea la columna equipamiento y entiende '{auto}').
-- Termina en ROLLBACK: correrlo por error no cambia nada. Para aplicarlo, cambiar la última línea a COMMIT.
--
-- Origen de cada dato:
--   carroceria: dato público del modelo (no del auto puntual). 208 y Morning hatchback; ZJ, Tracker y ASX SUV; Expert furgón.
--   Morning y ASX: solo lo que Emir dijo en el chat (modelo, año, motor, combustible, caja). Lo demás queda NULL a propósito:
--   el despiece marca esas piezas "Confirmar en el auto" en vez de inventar el dato.
--   '{auto}' = automática de tipo no confirmado (AT, CVT…): sus piezas quedan por confirmar.
begin;

update vehiculos set carroceria = 'suv'       where id = 21 and carroceria is null;  -- Jeep Grand Cherokee ZJ
update vehiculos set carroceria = 'suv'       where id = 36 and carroceria is null;  -- Chevrolet Tracker
update vehiculos set carroceria = 'hatchback' where id = 42 and carroceria is null;  -- Peugeot 208
update vehiculos set carroceria = 'furgon'    where id = 49 and carroceria is null;  -- Peugeot Expert
update vehiculos set equipamiento = coalesce(equipamiento, '{}'::jsonb) || '{"adblue": false}'::jsonb
 where id = 49;  -- la ficha ya dice "2.0 HDi diésel (sin AdBlue)"

insert into vehiculos (codigo, marca, modelo, motor, anio_desde, anio_hasta, combustible, transmisiones, turbo, hibrido, carroceria, estado, confianza)
select v.* from (values
  ('MOR1712', 'Kia', 'Morning', '1.2', 2017, 2017, 'bencina', '{mt}'::text[], false, false, 'hatchback', 'en_desarme', 'media'),
  ('ASX12AT', 'Mitsubishi', 'ASX', '2.0 4B11', 2012, 2012, 'bencina', '{auto}'::text[], false, false, 'suv', 'en_desarme', 'media')
) v(codigo, marca, modelo, motor, anio_desde, anio_hasta, combustible, transmisiones, turbo, hibrido, carroceria, estado, confianza)
where not exists (select 1 from vehiculos x where x.codigo = v.codigo);

-- Ligar las compras de la caja con su auto (hoy salen como "sin auto asignado" en el informe diario):
-- lote 11 = compra de la Expert ($1.000.000), lote 12 = compra del Kia Morning ($325.000).
update finance.lots set vehiculo_id = 49 where id = 11 and vehiculo_id is null and entity = 'DES' and purchase_cost = 1000000;
update finance.lots set vehiculo_id = (select id from vehiculos where codigo = 'MOR1712')
 where id = 12 and vehiculo_id is null and entity = 'DES' and purchase_cost = 325000;

-- Revisión antes de decidir COMMIT:
select id, codigo, marca, modelo, carroceria, traccion, transmisiones, direccion, frenos_traseros, equipamiento
  from vehiculos where codigo in ('GCZ9298','TRK19BL','P208PT','EXPL221','MOR1712','ASX12AT') order by id;

rollback;
-- Después, con aprobación, por cada auto: select aplicar_despiece(<id>);  (crea piezas teóricas ocultas y sin precio)
