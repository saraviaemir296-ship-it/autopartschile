-- 04-12: al venderse una pieza, además de marcar 'despublicar' lo ya aprobado/publicado,
-- se cierran las propuestas que aún no salían y se saca de la cola de grupos (evita publicar algo vendido).
create or replace function public.products_marcar_despublicar()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if (new.part_status in ('vendida','no_disponible') and old.part_status is distinct from new.part_status)
     or (coalesce(new.stock,0) <= 0 and coalesce(old.stock,0) > 0)
     or (new.deleted_at is not null and old.deleted_at is null) then
    update publicaciones set estado = 'despublicar' where product_id = new.id and estado in ('aprobada','publicada');
    update publicaciones set estado = 'despublicada', error = coalesce(error, 'Cerrada sin publicar: la pieza se vendió o quedó sin stock')
      where product_id = new.id and estado in ('borrador','pendiente_aprobacion');
    update grupos_cola set estado = 'salteado', detalle = 'Pieza vendida o sin stock antes de publicar', terminado_at = now()
      where product_id = new.id and estado = 'pendiente';
  end if;
  return new;
end $function$;
