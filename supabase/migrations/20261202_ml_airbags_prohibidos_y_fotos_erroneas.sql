-- 02-12-2026 · Mercado Libre Chile anula los airbags como "artículo prohibido" (SX4VVT-AIRBAG-01 y SFE0712-004, 01-12).
-- Se cerraron en ML (meli-job, status closed) los 4 que subió la publicación automática: AIR-ALTO-K10-001, SX40515-116,
-- AIRBAG-SWIFT-71L10-C48 y AUDIA4-20T-134. Siguen a la venta en la web y Facebook.
update products set meli_status = 'closed',
       metadata = coalesce(metadata, '{}') || jsonb_build_object('ml_prohibido', true, 'ml_cerrado', '2026-12-02 airbag prohibido en ML')
 where id in (297, 554, 284, 1455);
update products set metadata = coalesce(metadata, '{}') || jsonb_build_object('ml_prohibido', true)
 where deleted_at is null and (name ~* '\mairbag' or name ~* 'bolsa de aire') and coalesce(metadata->>'ml_prohibido', '') <> 'true';
update publicaciones pb set error = 'ML prohíbe airbags: no se publica en Mercado Libre'
  from products p where p.id = pb.product_id and pb.canal = 'mercadolibre' and pb.estado in ('aprobada','pendiente_aprobacion')
   and p.metadata->>'ml_prohibido' = 'true';
-- meli_publicar_aprobadas(): se agregó "and coalesce(pr.metadata->>'ml_prohibido','') <> 'true'" al filtro de candidatas.
do $$
declare d text;
begin
  select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'meli_publicar_aprobadas';
  if d is not null and position('ml_prohibido' in d) = 0 then
    execute replace(d, 'and pr.precio_estado = ''fijado'' and pr.price_sale > 0',
      'and pr.precio_estado = ''fijado'' and pr.price_sale > 0 and coalesce(pr.metadata->>''ml_prohibido'', '''') <> ''true''');
  end if;
end $$;
-- Fotos que mostraban otra pieza (revisadas una por una): CELK10-007 (era una ECU) y CELK10-008 (era un tablero de SX4).
update products set images = '[]'::jsonb,
       metadata = coalesce(metadata, '{}') || jsonb_build_object('foto_erronea_quitada', images, 'foto_erronea_motivo', 'La foto mostraba otra pieza (revisión 02-12)')
 where id in (249, 250);
update grupos_cola set estado = 'salteado', terminado_at = now(), detalle = 'Foto no corresponde a la pieza: se quitó (02-12)'
 where product_id in (249, 250) and estado = 'pendiente';
-- N° de parte leído de la etiqueta y verificado: CELK10-002 = 33920-76M30 (Denso, código HD).
update products set oem_number = '33920-76M30',
       metadata = coalesce(metadata, '{}') || jsonb_build_object('oem_fuente', 'foto de la etiqueta (Denso, código HD, K10B MT)', 'oem_leido', '2026-12-02')
 where id = 174 and nullif(btrim(oem_number), '') is null;
