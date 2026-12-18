\set ON_ERROR_STOP 1
create or replace function pg_temp.ok(cond boolean, nombre text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FALLA: %', nombre; end if; raise notice 'OK: %', nombre; end $$;
-- pedidos
insert into orders(id) values (101),(102),(103),(104),(105),(106);
insert into order_items(order_id,product_id,sku,quantity) values
 (101,1,'AIRBAG',1),(102,1,'AIRBAG',1),
 (103,2,'RADIADOR',1),(103,1,'AIRBAG',1),
 (104,3,'PAR-FOCOS',2),(105,3,'PAR-FOCOS',1),(106,4,'SIN-STOCK',1);
select pg_temp.ok((reservar_stock_pedido(101,'webpay',10)->>'ok')::boolean, 'T1 cliente A reserva el airbag');
select pg_temp.ok(not (reservar_stock_pedido(102,'mercadopago',15)->>'ok')::boolean, 'T2 cliente B (otra pasarela) no puede reservar el mismo airbag');
select pg_temp.ok((reservar_stock_pedido(101,'webpay',10)->>'idempotente')::boolean, 'T3 reintento del mismo pedido es idempotente (no duplica)');
select pg_temp.ok((select count(*) from stock_reservations where order_id=101)=1, 'T3b una sola fila de reserva');
select pg_temp.ok(not (reservar_stock_pedido(103,'webpay',10)->>'ok')::boolean, 'T4 pedido de 2 piezas con una tomada falla completo');
select pg_temp.ok((select count(*) from stock_reservations where order_id=103)=0, 'T4b sin reservas parciales (radiador queda libre)');
select pg_temp.ok(stock_disponible(2)=1 and stock_disponible(1)=0, 'T4c disponibilidad: radiador 1, airbag 0');
select pg_temp.ok(not (reservar_manual(1,1,'presencial',30,'vendedor','cliente en mesón')->>'ok')::boolean, 'T5 venta presencial no puede tomar pieza reservada online');
select pg_temp.ok((reservar_stock_pedido(104,'webpay',10)->>'ok')::boolean, 'T6 par de focos (stock 2) reservado completo');
select pg_temp.ok(not (reservar_stock_pedido(105,'webpay',10)->>'ok')::boolean, 'T6b no queda nada del par para otro pedido');
select pg_temp.ok(not (reservar_stock_pedido(106,'webpay',10)->>'ok')::boolean, 'T7 producto sin stock no se reserva');
-- confirmar pago A
select pg_temp.ok((descontar_stock_pedido(101)->>'ok')::boolean, 'T8 pago aprobado A descuenta stock');
select pg_temp.ok((select stock from products where id=1)=0, 'T8b stock airbag 0 (no negativo)');
select pg_temp.ok((descontar_stock_pedido(101)->>'idempotente')::boolean, 'T9 webhook duplicado no descuenta dos veces');
select pg_temp.ok((select stock from products where id=1)=0, 'T9b stock sigue en 0');
-- pago aprobado de B sin reserva válida
select pg_temp.ok(descontar_stock_pedido(102)->>'motivo'='pagado_sin_stock', 'T10 pago aprobado sin stock => incidencia, no descuenta');
select pg_temp.ok((select min(stock) from products)>=0, 'T10b nunca stock negativo');
-- expiración: reserva vencida deja de bloquear
update products set stock=1 where id=1;
insert into orders(id) values (107),(108); insert into order_items(order_id,product_id,sku,quantity) values (107,2,'RADIADOR',1),(108,2,'RADIADOR',1);
select pg_temp.ok((reservar_stock_pedido(107,'mercadopago',15)->>'ok')::boolean, 'T11 pedido 107 reserva radiador');
update stock_reservations set expires_at=now()-interval '1 minute' where order_id=107;
select pg_temp.ok((reservar_stock_pedido(108,'webpay',10)->>'ok')::boolean, 'T12 vencida la reserva de 107, 108 puede reservar');
select pg_temp.ok(descontar_stock_pedido(107)->>'motivo'='pagado_sin_stock', 'T13 pago tardío de 107 con la pieza tomada por 108 => incidencia');
select pg_temp.ok((descontar_stock_pedido(108)->>'ok')::boolean, 'T14 108 confirma');
select pg_temp.ok((select stock from products where id=2)=0, 'T14b una sola venta del radiador, stock 0');
-- reserva manual bloquea online
insert into products(id,sku,stock,reservado_para,reservado_hasta) values (9,'MOTOR',1,'00000000-0000-0000-0000-000000000001', now()+interval '1 day');
insert into orders(id) values (109); insert into order_items(order_id,product_id,sku,quantity) values (109,9,'MOTOR',1);
select pg_temp.ok(not (reservar_stock_pedido(109,'webpay',10)->>'ok')::boolean, 'T15 pieza reservada por WhatsApp no se vende online');
-- pedido no pendiente
update orders set status='cancelled' where id=105;
select pg_temp.ok(reservar_stock_pedido(105,'webpay',10)->>'motivo'='pedido_no_pendiente', 'T16 pedido cancelado no reserva');
-- liberar
select pg_temp.ok(liberar_reserva_pedido(104,'cancelada','cliente abandonó')=1, 'T17 liberar una reserva');
select pg_temp.ok(stock_disponible(3)=2, 'T17b liberar devuelve disponibilidad');
do $$ begin perform liberar_reserva_pedido(104,'confirmada','x'); raise exception 'no debió pasar'; exception when others then if sqlerrm like 'no debió%' then raise; end if; end $$;
select pg_temp.ok(true, 'T18 liberar no acepta estados no permitidos');
select pg_temp.ok(not (reservar_manual(3,5,'whatsapp',60,'emir','x')->>'ok')::boolean, 'T19 reserva manual por más del stock falla');
insert into products(id,sku,stock) values (30,'CREMALLERA',1);
select pg_temp.ok((reservar_manual(30,1,'whatsapp',60,'emir','cliente Rancagua')->>'ok')::boolean, 'T20 reserva manual por WhatsApp');
select pg_temp.ok(not (reservar_manual(30,1,'presencial',60,'trabajador','mesón')->>'ok')::boolean, 'T21 otra reserva manual de la misma pieza falla');
insert into orders(id) values (130); insert into order_items(order_id,product_id,sku,quantity) values (130,30,'CREMALLERA',1);
select pg_temp.ok(not (reservar_stock_pedido(130,'webpay',10)->>'ok')::boolean, 'T22 checkout online no toma pieza reservada por WhatsApp');
select pg_temp.ok(descontar_stock_pedido(130)->>'motivo'='pagado_sin_stock', 'T23 pago online de pieza reservada manualmente => incidencia');
select pg_temp.ok(stock_disponible(30)=0, 'T24 disponibilidad 0 mientras dura la reserva manual');
insert into products(id,sku,stock) values (40,'ECU',1);
insert into orders(id) values (140),(141); insert into order_items(order_id,product_id,sku,quantity) values (140,40,'ECU',1),(141,40,'ECU',1);
select pg_temp.ok((reservar_stock_pedido(140,'mercadopago',15)->>'ok')::boolean, 'T25 pedido 140 reserva ECU');
select pg_temp.ok(reserva_en_revision(140,'MP in_process'), 'T26 pago incierto pasa a revisión');
update stock_reservations set expires_at=now()-interval '1 hour' where order_id=140;
select pg_temp.ok(not (reservar_stock_pedido(141,'webpay',10)->>'ok')::boolean, 'T27 reserva en revisión sigue bloqueando aunque venza');
select pg_temp.ok(liberar_reserva_pedido(140,'liberada','MP rechazó definitivamente')=1, 'T28 se resuelve y libera');
select pg_temp.ok((reservar_stock_pedido(141,'webpay',10)->>'ok')::boolean, 'T29 ahora otro cliente puede reservar');
select pg_temp.ok(not reserva_en_revision(140,'aviso tardío'), 'T30 revisión tardía no le quita la pieza al nuevo cliente');
