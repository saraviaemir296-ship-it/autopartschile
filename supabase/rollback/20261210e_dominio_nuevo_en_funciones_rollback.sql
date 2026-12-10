-- ROLLBACK de 20261210e_dominio_nuevo_en_funciones.sql
-- Antes de la migración ninguna de estas 14 funciones contenía "desarmaduriasaravia.cl"
-- (verificado en producción el 10-12-2026), así que el reemplazo inverso deja la definición exacta de antes.
-- md5(pg_get_functiondef) vigentes el 10-12-2026, antes de aplicar:
--   cerrador_mensaje(uuid,integer)                 31848d9896421bfcd5e2a83c673176ff
--   cotizador_proponer(uuid)                       f3960b5c6f4229a122d08efc852d7549
--   crm_ingest_quote_request(bigint)               7537feb4b569b55ec19680975ab582ef
--   empleado_agregar(text,text)                    285046dd13ff12bff0ebb83f579721a1
--   grupos_aprobar_publicacion(bigint,bigint)      8678d597e5d0846906774942635439ce
--   grupos_auto_del_dia(boolean)                   28c14faa9fde58e79ff178bb47551198
--   grupos_cola_siguiente()                        c665ce5ec6f29f92dc42e93615f6138a
--   grupos_compatibles_todos(bigint,bigint)        50f4e9fecbbe0cdc416f63f35e964829
--   grupos_pedido_registrar(jsonb)                 15b09874bbdc4400e07cf597295bcb22
--   grupos_sugeridos(bigint,bigint)                e4d2ef35dafb08495240b8c6ca60ccfe
--   publicador_preparar(bigint)                    0715d5483d5fd33e56bcb489cba9aca0
--   recuperador_pagos_revisar()                    539db9b53efd72473c964f251349048c
--   redes_post_desarme(bigint)                     382ef3b416e976146f4804ce406bf945
--   semaforo_cuellos()                             1e0ed9270cee903c0882afb00d4ac60d
-- Ojo: si después se aplicó 20261209_cerrador_top5_sin_repetir.sql, cerrador_mensaje ya traía el dominio
-- nuevo por su cuenta; este rollback también se lo cambia al viejo (inofensivo: el viejo redirige).

do $$
declare
  nombres constant text[] := array[
    'cerrador_mensaje', 'cotizador_proponer', 'crm_ingest_quote_request', 'empleado_agregar',
    'grupos_aprobar_publicacion', 'grupos_auto_del_dia', 'grupos_cola_siguiente', 'grupos_compatibles_todos',
    'grupos_pedido_registrar', 'grupos_sugeridos', 'publicador_preparar', 'recuperador_pagos_revisar',
    'redes_post_desarme', 'semaforo_cuellos'];
  r record;
  def text;
  n int := 0;
begin
  for r in
    select p.oid from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
     where ns.nspname = 'public' and p.prokind = 'f' and p.proname = any (nombres)
  loop
    def := pg_get_functiondef(r.oid);
    continue when position('desarmaduriasaravia.cl' in def) = 0;
    execute replace(def, 'desarmaduriasaravia.cl', 'autopartschile.cl');
    n := n + 1;
  end loop;
  raise notice 'Rollback dominio: % funciones devueltas a autopartschile.cl', n;
end $$;
