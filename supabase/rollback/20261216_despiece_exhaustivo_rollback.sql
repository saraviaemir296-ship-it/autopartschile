-- Rollback de 20261216_despiece_exhaustivo.sql. Antes de correrlo: las piezas TEÓRICAS creadas por el despiece nuevo
-- (metadata->>'existencia' = 'teorica', sin foto ni precio) se pueden revisar con:
--   select count(*) from products where metadata->>'existencia' = 'teorica';
-- No se borran aquí: borrar inventario es irreversible y lo decide Emir.
drop trigger if exists products_candado_existencia on public.products;
drop function if exists public.products_candado_existencia();
drop function if exists public.despiece_tareas(bigint);
drop function if exists public.etiqueta_marcar(bigint[]);
drop function if exists public.pieza_existencia(bigint, text, text);
-- generar_despiece / aplicar_despiece: volver a la versión del 02-12 (supabase/migrations/20261202_ingreso_auto_secciones.sql
-- y la definición original guardada en supabase/tests/despiece/00_esquema_minimo.sql). Reaplicarla desde ahí.
drop function if exists public.regla_faltantes(jsonb, jsonb, public.vehiculos);
drop function if exists public.regla_estado(jsonb, jsonb, public.vehiculos);
drop function if exists public.regla_clave(text, jsonb, public.vehiculos);
-- Piezas nuevas del catálogo: se desactivan (no se borran porque products.catalog_id puede apuntarlas).
update public.part_catalog set activo = false where id > 183;
update public.part_catalog set activo = false where id in (7,8,15,16,24,26,27,28,41,136,137,140,142,157,165);
-- Las columnas nuevas de vehiculos y part_catalog quedan (no estorban y conservan datos).
