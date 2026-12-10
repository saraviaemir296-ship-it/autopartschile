-- Reversión del centro de garantías. BORRA los datos de garantías: solo con aprobación escrita de Emir
-- y después de exportar las tablas garantia_*.
begin;
drop function if exists public.garantia_fijar_compra(bigint,date,text,boolean,text), public.garantia_nuevo_codigo(),
  public.garantia_politica_mover(bigint,text,text), public.garantia_reembolso(bigint,text,numeric,text,text),
  public.garantia_agregar_nota(bigint,text,boolean), public.garantia_cambiar_estado(bigint,text,text,text),
  public.garantia_crear_admin(jsonb), public.garantia_estado_publico(text,text), public.garantia_crear_publica(jsonb),
  public.garantia_plazos(date,text,boolean), public.garantia_es_admin_humano(), public.garantia_siguiente_folio();
drop table if exists public.garantia_evidencias, public.garantia_eventos, public.garantia_politicas,
  public.garantia_solicitudes, public.garantia_folios;
commit;
