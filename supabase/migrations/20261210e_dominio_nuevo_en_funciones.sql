-- SV-0251: el dominio nuevo en los textos que arman las funciones de la base.
--
-- Qué pasa hoy (leído en producción el 10-12-2026 con pg_get_functiondef):
--   14 funciones de public escriben "autopartschile.cl" (23 veces) en textos que ven clientes
--   (cotizador, cierre, publicador y grupos de Facebook, recuperador de pagos, posts de redes)
--   o en links del panel (semáforo, alta de empleados). Los links funcionan porque el dominio
--   viejo redirige con 301 a la misma ruta, pero el cliente ve la marca antigua.
--   Ninguna de las 14 contiene todavía "desarmaduriasaravia.cl", así que el cambio se revierte exacto.
--
-- Qué hace:
--   Para cada función de la lista, toma su definición vigente (pg_get_functiondef), cambia
--   "autopartschile.cl" por "desarmaduriasaravia.cl" y la vuelve a crear con esa definición.
--   CREATE OR REPLACE conserva dueño, permisos, SECURITY DEFINER y search_path.
--   No cambia lógica, tablas ni datos. Si una función ya no trae el dominio viejo, la deja igual
--   (por ejemplo, cerrador_mensaje si antes se aplicó 20261209_cerrador_top5_sin_repetir.sql).
--   Se puede correr dos veces: la segunda no cambia nada.
--
-- Fuera de alcance (a propósito):
--   · Edge functions: aceptan el dominio viejo como origen permitido mientras redirige. Eso se queda.
--   · page_url en tablas: se mantiene por la restricción de la tabla.
--
-- Rollback: supabase/rollback/20261210e_dominio_nuevo_en_funciones_rollback.sql

do $$
declare
  nombres constant text[] := array[
    'cerrador_mensaje', 'cotizador_proponer', 'crm_ingest_quote_request', 'empleado_agregar',
    'grupos_aprobar_publicacion', 'grupos_auto_del_dia', 'grupos_cola_siguiente', 'grupos_compatibles_todos',
    'grupos_pedido_registrar', 'grupos_sugeridos', 'publicador_preparar', 'recuperador_pagos_revisar',
    'redes_post_desarme', 'semaforo_cuellos'];
  viejo constant text := 'autopartschile.cl';
  nuevo constant text := 'desarmaduriasaravia.cl';
  r record;
  def text;
  funciones int := 0;
  reemplazos int := 0;
  quedan text;
begin
  for r in
    select p.oid, p.proname
      from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
     where ns.nspname = 'public' and p.prokind = 'f' and p.proname = any (nombres)
     order by p.proname
  loop
    def := pg_get_functiondef(r.oid);
    continue when position(viejo in def) = 0;
    reemplazos := reemplazos + (length(def) - length(replace(def, viejo, ''))) / length(viejo);
    execute replace(def, viejo, nuevo);
    funciones := funciones + 1;
  end loop;

  select string_agg(p.proname, ', ' order by p.proname) into quedan
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
   where ns.nspname = 'public' and p.prokind = 'f' and position(viejo in pg_get_functiondef(p.oid)) > 0;

  raise notice 'Dominio nuevo: % funciones, % reemplazos. Siguen con el dominio viejo: %',
    funciones, reemplazos, coalesce(quedan, 'ninguna');
end $$;
