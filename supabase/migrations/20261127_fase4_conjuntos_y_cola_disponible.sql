-- APLICADO en producción el 28-11-2026 vía MCP (en partes; trigger con CREATE OR REPLACE TRIGGER). Probado en transacción revertida:
-- al vender SWK12M18-191 (block) quedaron no_disponible SWK12M18-100 y -112.
-- 1) grupos_cola_siguiente: antes de entregar una publicación al agente de Chrome, salta las de piezas vendidas, sin stock o borradas
--    (hoy no lo revisa: una pieza vendida en caja se seguiría publicando en Facebook).
-- 2) Conjuntos: piezas que son la misma pieza física vendida de distintas formas (motor con/sin accesorios/block, ECU sola/kit,
--    llanta c/u / juego, cuna / tren delantero) o listadas dos veces. metadata.conjunto = clave común; al venderse una (o quedar sin
--    stock), las demás pasan a no_disponible (y el trigger de ML las pausa).
do $$ declare def text; ancla text := 'update grupos_cola set estado = ''pendiente'', tomado_at = null where estado = ''publicando'' and tomado_at < now() - interval ''20 minutes'';'; begin
  def := pg_get_functiondef('public.grupos_cola_siguiente()'::regprocedure);
  if position(ancla in def) = 0 then raise exception 'ancla no encontrada'; end if;
  def := replace(def, ancla, ancla || E'\n  -- 27-11: nunca entregar al agente una pieza vendida, sin stock o borrada\n  update grupos_cola gc set estado = ''salteado'', terminado_at = now(), detalle = ''Ya no está disponible (vendida o sin stock): no se publica'' from products pr where pr.id = gc.product_id and gc.estado = ''pendiente'' and (pr.deleted_at is not null or pr.part_status in (''vendida'',''no_disponible'') or coalesce(pr.stock, 0) <= 0);');
  execute def;
end $$;

create or replace function public.conjunto_no_disponible() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.metadata ? 'conjunto'
     and (new.part_status in ('vendida','no_disponible') or coalesce(new.stock, 0) <= 0)
     and not (old.part_status in ('vendida','no_disponible') or coalesce(old.stock, 0) <= 0) then
    update products set part_status = 'no_disponible', stock = 0,
           metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('bloqueada_por_conjunto', new.sku, 'bloqueada_at', now())
     where metadata->>'conjunto' = new.metadata->>'conjunto' and id <> new.id and deleted_at is null
       and part_status not in ('vendida','no_disponible');
  end if;
  return null;
end $$;
drop trigger if exists trg_conjunto_no_disponible on public.products;
create trigger trg_conjunto_no_disponible after update of part_status, stock on public.products
for each row execute function public.conjunto_no_disponible();

-- Conjuntos detectados el 27-11 (mismo número de parte y mismo auto):
update products p set metadata = coalesce(p.metadata, '{}'::jsonb) || jsonb_build_object('conjunto', x.c)
from (values ('SWK12M18-112','SWK12M18-motor-K12M'),('SWK12M18-100','SWK12M18-motor-K12M'),('SWK12M18-191','SWK12M18-motor-K12M'),
             ('CELK10-005','CEL1523-ecu-76M30'),('SUZ-CELERIO-K10B-ECU-BCM-76M30-76MN1','CEL1523-ecu-76M30'),
             ('SCR1721-058','SCR1721-llantas-aro16'),('SCR1721-059','SCR1721-llantas-aro16'),
             ('SWK12M18-003','SWK12M18-cuna-tren-del'),('SWK12M18-051','SWK12M18-cuna-tren-del'),
             ('SWGLX-002','SWI1723-ecu-chapa-83P20'),('KIT-ECU-CHAPA-SWIFT-K12M-83P20','SWI1723-ecu-chapa-83P20'),
             ('SWK12M18-070','SWK12M18-chapa-del-der'),('SWK12M18-075','SWK12M18-chapa-del-der')) x(sku, c)
where p.sku = x.sku and p.deleted_at is null;

-- 28-11 (2): APLICADO. Regla de KITS además de conjuntos (función conjunto_no_disponible reemplazada):
--   metadata.kit_grupo en el kit, metadata.componente_de en sus partes sueltas (mismo valor).
--   Kit VENDIDO → partes no_disponible. Parte vendida/sin stock → solo el kit no_disponible (las otras partes siguen a la venta).
--   Probado en transacción revertida: compresor SWK12M18-002 vendido → solo SWK12M18-135 (kit) bloqueado;
--   kit CEL12-018 vendido → CEL12-023 y CEL12-032 bloqueados.
-- Kits marcados: SWK12M18-kit-ac (135 kit; 136, 002, 138, 137), CEL12-kit-ac (018; 023, 032), CEL0813-kit-ac (021; 013).
-- Conjunto agregado: SWK12M18-chapa-inmov-ecu (022, 023, 027, 187: misma chapa/llave/inmovilizador del Swift gris).
-- Papelera (reversible): DMAX-001/002/003, duplicados viejos (jul) de DMAX25BT-CONDENSADOR-AC / -RADIADOR-MOTOR / -INTERCOOLER.
