\copy public._cat_carga from 'catalogo_actual.tsv' with (format text)
insert into public.part_catalog (id, sistema, pieza, como_busca, solo_si, no_si, por_lado, orden, precio_sugerido, activo)
select id, sistema, pieza, como_busca, solo_si::jsonb, no_si::jsonb, por_lado = 't', orden, nullif(precio, '')::numeric, activo = 't' from public._cat_carga;
select setval('part_catalog_id_seq', (select max(id) from part_catalog));
drop table public._cat_carga;
