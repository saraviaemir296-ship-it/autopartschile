-- Seguridad y anti-scraping (02-12-2026)
-- 1) Informes internos: un cliente con cuenta podía pedir por la API el cierre del día (ventas) y el auditor semanal.
--    Solo los usa el cron (corre como dueño) y los triggers, así que se quita el permiso a todos los demás.
revoke execute on function public.cierre_del_dia(date) from public, anon, authenticated;
revoke execute on function public.auditor_semanal() from public, anon, authenticated;
revoke execute on function public.crm_review_message(uuid) from public, anon, authenticated;
revoke execute on function public.crm_schedule_review(uuid) from public, anon, authenticated;
revoke execute on function public.crm_messages_after() from public, anon, authenticated;
revoke execute on function public.crm_orders_after() from public, anon, authenticated;
revoke execute on function public.crm_payments_after() from public, anon, authenticated;
revoke execute on function public.crm_quotations_after() from public, anon, authenticated;
revoke execute on function public.crm_quote_items_after() from public, anon, authenticated;
revoke execute on function public.crm_reviews_on_conversation() from public, anon, authenticated;
revoke execute on function public.crm_reviews_on_task() from public, anon, authenticated;
revoke execute on function public.crm_tasks_after() from public, anon, authenticated;
grant execute on function public.cierre_del_dia(date), public.auditor_semanal(),
  public.crm_review_message(uuid), public.crm_schedule_review(uuid) to service_role;

-- 2) Base de conocimiento (compatibilidades, N° OEM de referencia, sinónimos, modelos): era legible por cualquiera
--    con la clave pública y no la usa ninguna página pública. Queda solo para el equipo.
--    part_catalog sigue pública porque la usa /vehiculo.html.
alter policy public_read_oem on public.oem_references using (public.is_staff());
alter policy public_read_synonyms on public.part_synonyms using (public.is_staff());
alter policy public_read_compatibility on public.product_compatibility using (public.is_staff());
alter policy public_read_vehicles on public.vehicles using (public.is_staff());

-- 3) Fotos: los archivos siguen públicos por su enlace (la web y Mercado Libre los necesitan),
--    pero ya no se puede pedir la lista completa del bucket para descargarlas todas de una vez.
alter policy product_images_public_read on storage.objects
  using (bucket_id = 'product-images' and (public.is_staff() or public.is_empleado()));

-- 4) Funciones auxiliares sin search_path fijo (aviso del asesor de seguridad de Supabase).
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and p.proname in ('rut_valido','wa_link','garantia_texto','tarea_pendiente_existe','es_electrica','stem_es','crm_selftest',
        'url_encode','crm_selftest_resenas','_es_electrico','_warranty_default','crm_selftest_automatizaciones','grupos_modelos',
        'txt_norm','catalog_terms','vehiculo_cumple','busqueda_variantes','nombre_es_pieza','fmt_clp','redondear_990')
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
  loop
    execute format('alter function %s set search_path = public, extensions', f.sig);
  end loop;
end $$;
