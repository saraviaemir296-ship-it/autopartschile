-- ESCENARIO A — Reversión SOLO si el módulo nunca recibió datos reales.
-- Requiere autorización escrita de Emir. Se niega a correr si existe UNA sola fila en cualquier tabla
-- del módulo (solicitudes, eventos, evidencias, diagnósticos, actas o políticas) o si el contador de folios avanzó.
-- Con datos reales se usa el ESCENARIO B (no destructivo); este archivo no sirve para eso.
begin;
do $$
declare n bigint;
begin
  select (select count(*) from garantia_solicitudes) + (select count(*) from garantia_eventos)
       + (select count(*) from garantia_evidencias) + (select count(*) from garantia_politicas)
       + coalesce((select count(*) from garantia_diagnosticos), 0) + coalesce((select count(*) from garantia_actas), 0)
       + coalesce((select sum(ultimo) from garantia_folios), 0)
    into n;
  if n > 0 then
    raise exception 'ESCENARIO A RECHAZADO: el módulo tiene % registros. Use el escenario B.', n;
  end if;
end $$;
drop function if exists public.garantia_exportar_todo(), public.garantia_exportar(bigint), public.garantia_alertas(bigint),
  public.garantia_venta(bigint), public.garantia_fijar_responsabilidad(bigint,text,text), public.garantia_config_fijar(text,jsonb,text),
  public.garantia_formulario_estado(), public.garantia_politica_aprobar(bigint,text), public.garantia_reembolso_verificado(bigint,text,numeric,text,text),
  public.garantia_decidir(bigint,text,text,text), public.garantia_exigir_decision_humana(), public.garantia_cfg(text),
  public.garantia_acta_registrada(), public.garantia_politica_mover_guardia(), public.garantia_bloquear_decision_directa(),
  public.garantia_fijar_compra(bigint,date,text,boolean,text), public.garantia_nuevo_codigo(), public.garantia_politica_mover(bigint,text,text),
  public.garantia_reembolso(bigint,text,numeric,text,text), public.garantia_agregar_nota(bigint,text,boolean),
  public.garantia_cambiar_estado(bigint,text,text,text), public.garantia_crear_admin(jsonb), public.garantia_estado_publico(text,text),
  public.garantia_crear_publica(jsonb), public.garantia_crear_publica_base(jsonb), public.garantia_plazos(date,text,boolean),
  public.garantia_siguiente_folio() cascade;
drop table if exists public.garantia_actas, public.garantia_diagnosticos, public.garantia_evidencias, public.garantia_eventos,
  public.garantia_politicas, public.garantia_solicitudes, public.garantia_folios, public.garantia_config cascade;
drop function if exists public.garantia_es_admin_humano(), public.garantia_eventos_inmutables(), public.garantia_evidencias_guardia(),
  public.garantia_solicitudes_guardia(), public.garantia_politicas_guardia();
commit;
