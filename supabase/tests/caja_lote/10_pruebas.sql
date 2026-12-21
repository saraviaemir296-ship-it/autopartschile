-- Pruebas SV-0342. Cada bloque imprime OK o FALLA. Se corre sobre 00_esquema_minimo.sql + la migración.
create or replace function public.chk(cond boolean, nombre text) returns void language plpgsql as $$
begin if cond then raise notice 'OK: %', nombre; else raise notice 'FALLA: %', nombre; end if; end $$;
create or replace function public.falla_con(sql text, patron text) returns boolean language plpgsql as $$
begin execute sql; return false;
exception when others then return sqlerrm ilike '%'||patron||'%'; end $$;
create or replace function public.saldo(cod text) returns bigint language sql as $$
  select coalesce(sum(p.amount),0) from finance.postings p join finance.accounts a on a.id = p.account_id where a.code = cod $$;

-- 1. Un mensaje: compra pagada mitad transferencia y mitad efectivo -> un solo lote.
do $$ declare r jsonb; l int; n int;
begin
  r := anotar('[{"type":"compra_vehiculo","entity":"DES","amount":250000,"payment_method":"transferencia","lot_name":"Auto prueba A","estimated_value":1140000},
                {"type":"compra_vehiculo","entity":"DES","amount":250000,"payment_method":"efectivo","mismo_lote":true}]');
  select count(distinct lot_id), max(lot_id) into n, l from finance.transactions where id in (select (jsonb_array_elements_text(r->'transaction_ids'))::bigint);
  perform chk(n = 1, '1a dos pagos quedan en el mismo lote');
  perform chk((select count(*) from finance.lots) = 1, '1b se creó un solo lote');
  perform chk((select purchase_cost from finance.lots where id = l) = 500000, '1c costo del lote = suma de los dos pagos');
  perform chk(saldo('T-BANCO') = -250000 and saldo('T-CAJA') = -250000 and saldo('T-INV') = 500000, '1d asientos: banco -250, caja -250, inventario +500');
end $$;

-- 2. Mensaje posterior: otro pago (bencina del traslado) al lote existente con lot_id.
do $$ declare l int := (select max(id) from finance.lots);
begin
  perform anotar(jsonb_build_array(jsonb_build_object('type','compra_vehiculo','entity','DES','amount',70000,'payment_method','efectivo','lot_id',l)));
  perform chk((select purchase_cost from finance.lots where id = l) = 570000, '2a lot_id suma al costo del lote');
  perform chk((select count(*) from finance.lots) = 1, '2b no crea lote nuevo');
end $$;

-- 3. Errores que deben rechazarse sin dejar nada a medias.
do $$ declare antes int := (select count(*) from finance.transactions); lotes int := (select count(*) from finance.lots);
begin
  perform chk(falla_con($q$select anotar('[{"type":"compra_vehiculo","entity":"DES","amount":1000,"payment_method":"efectivo","mismo_lote":true}]')$q$, 'después de la primera compra'), '3a mismo_lote como primera operación se rechaza');
  perform chk(falla_con($q$select anotar('[{"type":"venta","entity":"DES","amount":1000,"payment_method":"efectivo","mismo_lote":true}]')$q$, 'solo sirve para compras'), '3b mismo_lote en una venta se rechaza');
  perform chk(falla_con($q$select anotar('[{"type":"compra_vehiculo","entity":"DES","amount":1000,"payment_method":"efectivo","lot_id":1,"mismo_lote":true}]')$q$, 'no ambos'), '3c lot_id y mismo_lote juntos se rechaza');
  perform chk(falla_con($q$select anotar('[{"type":"compra_vehiculo","entity":"DES","amount":1000,"payment_method":"efectivo","lot_id":999}]')$q$, 'no existe el lote'), '3d lote inexistente se rechaza');
  perform chk(falla_con($q$select anotar('[{"type":"compra_mercaderia","entity":"DES","amount":1000,"payment_method":"efectivo","lot_id":1}]')$q$, 'es de tipo'), '3e mercadería sobre lote de vehículo se rechaza');
  perform chk(falla_con($q$select anotar('[{"type":"compra_vehiculo","entity":"DES","amount":1000,"payment_method":"efectivo","lot_name":"Auto prueba X"},{"type":"compra_vehiculo","entity":"DES","amount":1000,"payment_method":"cheque","mismo_lote":true}]')$q$, 'medio de pago'), '3f falla en el segundo pago se rechaza');
  perform chk((select count(*) from finance.transactions) = antes and (select count(*) from finance.lots) = lotes, '3g los rechazos no dejan movimientos ni lotes');
end $$;

-- 4. Compra normal sigue creando su propio lote (sin regresión).
do $$ begin
  perform anotar('[{"type":"compra_vehiculo","entity":"DES","amount":300000,"payment_method":"transferencia","lot_name":"Auto prueba B"}]');
  perform chk((select count(*) from finance.lots) = 2 and (select purchase_cost from finance.lots where name = 'Auto prueba B') = 300000, '4a compra sin lot_id crea lote nuevo con su costo');
end $$;

-- 5. Venta del lote A calcula costo con el costo total (570.000 sobre 1.140.000 estimado = 50 %).
do $$ declare l int := (select id from finance.lots where name = 'Auto prueba A');
begin
  perform anotar(jsonb_build_array(jsonb_build_object('type','venta','entity','DES','amount',114000,'payment_method','efectivo','lot_id',l)));
  perform chk(saldo('T-COGS') = 57000, '5a costo de venta usa el costo sumado del lote');
  -- 6. Con una venta vigente no se puede anular una compra del lote.
  perform chk(falla_con(format('select anular(%s)', (select min(id) from finance.transactions where lot_id = l and op_type = 'compra_vehiculo')), 'ventas registradas'), '6a anular compra de un lote con ventas se rechaza');
end $$;

-- 7. Lote B con dos pagos: anular uno resta su monto; anular el último anula el lote.
do $$ declare l int := (select id from finance.lots where name = 'Auto prueba B'); t1 bigint; t2 bigint;
begin
  perform anotar(jsonb_build_array(jsonb_build_object('type','compra_vehiculo','entity','DES','amount',50000,'payment_method','efectivo','lot_id',l)));
  select min(id), max(id) into t1, t2 from finance.transactions where lot_id = l and op_type = 'compra_vehiculo' and reverses_id is null;
  perform anular(t2);
  perform chk((select purchase_cost from finance.lots where id = l) = 300000 and (select status from finance.lots where id = l) = 'abierto', '7a anular un pago resta su monto y el lote sigue abierto');
  perform anular(t1);
  perform chk((select status from finance.lots where id = l) = 'anulado', '7b anular el último pago anula el lote');
  perform chk(falla_con(format($q$select anotar('[{"type":"compra_vehiculo","entity":"DES","amount":1000,"payment_method":"efectivo","lot_id":%s}]')$q$, l), 'está anulado'), '7c no se puede sumar a un lote anulado');
end $$;

-- 8. Cuadre general: cada empresa suma cero.
select chk((select bool_and(s = 0) from (select a.entity, sum(p.amount) s from finance.postings p join finance.accounts a on a.id = p.account_id group by 1) x), '8a libro cuadrado');
