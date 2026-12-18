insert into agente_reglas (id, activa) values ('R1',true),('R2',true),('R3',true),('R4',true),('R5',true),('R6',true);
insert into products (id, stock, part_status, oem_number, images, imagen_promocional_url, precio_estado, price_sale) values
 (1, 1, 'desmontada', '41602-71L20', '["a.webp"]', 'p.webp', 'fijado', 49990),   -- cumple R1
 (2, 0, 'vendida',    '11111-11111', '["a.webp"]', 'p.webp', 'fijado', 19990),   -- ya no cumple
 (3, 1, 'desmontada', '22222-22222', '["a.webp"]', null,     'pendiente', 0),    -- ya tiene N° de parte
 (4, 1, 'desmontada', null,          '["a.webp"]', null,     'pendiente', 0);    -- sigue sin N° de parte
insert into agente_tareas (id, agente, accion, entidad_tipo, entidad_id, requiere_aprobacion, estado_aprobacion, created_at) values
 (1, 'publicador','proponer_publicacion','product','1', true,'pendiente', now()),
 (2, 'publicador','proponer_publicacion','product','2', true,'pendiente', now()),
 (3, 'cerrador','proponer_mensaje','cliente','c1', true,'pendiente', now() - interval '4 days'),
 (4, 'cerrador','proponer_mensaje','cliente','c2', true,'pendiente', now()),
 (5, 'catalogador','revisar_numero_parte','product','3', true,'pendiente', now()),
 (6, 'catalogador','revisar_numero_parte','product','4', true,'pendiente', now()),
 (7, 'redes_sociales','proponer_post_desarme','vehiculo','9', true,'pendiente', now() - interval '1 day'),
 (8, 'redes_sociales','proponer_post_desarme','vehiculo','9', true,'pendiente', now()),
 (9, 'estratega','accion_semana',null,null, true,'pendiente', now() - interval '8 days'),
 (10,'disenador','crear_imagen_promocional','product','1', true,'pendiente', now());
select setval('agente_tareas_id_seq', 10);
