-- Autos de prueba. Los 4 primeros copian lo que hay hoy en producción (incluidos los datos que faltan).
-- Morning y ASX aún no existen en la base: se cargan solo con lo que Emir confirmó; lo demás queda vacío (= duda).
-- Tipo de carrocería: dato público del modelo (208 y Morning hatchback, ASX y ZJ SUV, Expert furgón), propuesto en
-- supabase/propuestas/20261216_fichas_vehiculos.sql para que Emir lo apruebe en producción.
insert into vehiculos (id, codigo, marca, modelo, motor, anio_desde, anio_hasta, traccion, combustible, transmisiones, direccion, frenos_traseros, turbo, hibrido, puertas, carroceria, estado) values
 (21, 'GCZ9298', 'Jeep', 'Grand Cherokee ZJ', '5.2 V8', 1993, 1998, '4x4', 'bencina', '{at}', 'hidraulica', 'disco', false, false, 5, 'suv', 'desarmado'),
 (36, 'TRK19BL', 'Chevrolet', 'Tracker', '1.8 Ecotec', 2019, 2019, 'fwd', 'bencina', '{mt}', null, null, false, false, 5, 'suv', 'en_desarme'),
 (42, 'P208PT', 'Peugeot', '208', '1.2 PureTech 82 (EB2F/HMZ)', 2015, 2019, 'fwd', 'bencina', '{mt}', null, null, false, false, 5, 'hatchback', 'en_desarme'),
 (49, 'EXPL221', 'Peugeot', 'Expert', '2.0 HDi diésel (sin AdBlue)', 2021, 2021, 'fwd', 'diesel', '{mt}', null, null, true, false, 5, 'furgon', 'en_desarme'),
 (901, 'MOR1712', 'Kia', 'Morning', '1.2', 2017, 2017, null, 'bencina', '{mt}', null, null, false, false, null, 'hatchback', 'en_desarme'),
 (902, 'ASX12AT', 'Mitsubishi', 'ASX', '2.0 4B11', 2012, 2012, null, 'bencina', '{auto}', null, null, false, false, null, 'suv', 'en_desarme');
-- Piezas ya existentes del 208 (para probar que se vinculan y no se duplican).
insert into products (sku, name, vehiculo_id, part_status, is_active, price_sale) values
 ('P208PT-010', 'Motor 1.2 PureTech 82 EB2F (HMZ) sin accesorios funcionando', 42, 'desmontada', true, 1750000),
 ('P208PT-001', 'Foco trasero izquierdo restyling Peugeot 208', 42, 'desmontada', true, 130000),
 ('P208PT-007', 'Espejo eléctrico izquierdo con intermitente Peugeot 208', 42, 'desmontada', true, 125000),
 -- SKU manual correlativo que antes chocaba con el SKU del catálogo (EXPL221-034 manual vs pieza 34 del catálogo)
 ('EXPL221-034', 'Motor sin culata Peugeot Expert', 49, 'desmontada', false, 636990);
