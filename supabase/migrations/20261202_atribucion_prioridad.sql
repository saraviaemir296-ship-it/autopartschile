-- 02-12-2026 · Margen por auto: prioridad atribución revisada > pieza marcada vendida > lote elegido en caja.
-- Caso #228: la caja dice "SX4 rojo" y la pieza marcada vendida es SX40515-128 (SX4 azul): revisar en bodega.
-- (Mismo SQL aplicado con apply_migration "atribucion_prioridad".)
insert into public.venta_atribucion (tx_id, vehiculo_id, confianza, motivo) values
 (228, 35, 'alta', 'La caja dice "SX4 rojo"; la pieza marcada vendida es del SX4 azul (SX40515-128): revisar en bodega cuál cremallera queda')
on conflict (tx_id) do nothing;
-- margen_por_auto(): ver 20261202_atribucion_ventas_auto.sql; orden de prioridad del CTE tx_auto = 0 atribución, 1 pieza, 2 lote.
