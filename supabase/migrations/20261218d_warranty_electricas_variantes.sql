-- 20261218d: complemento de 20261217 (aprobado por Emir 18-12). Variantes del texto viejo de garantía en piezas eléctricas
-- que 20261217 no cubría por no ser frase exacta. Respaldo en metadata.warranty_previa (lo restaura el rollback de 20261217).
update public.products
   set metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('warranty_previa', warranty),
       warranty = 'Pieza eléctrica/electrónica usada: su estado y las pruebas realizadas se informan antes de la compra.'
 where not (coalesce(metadata, '{}'::jsonb) ? 'warranty_previa')
   and (warranty = 'Sin garantía posventa (pieza eléctrica). Se vende funcionando y se prueba antes de la entrega.'
        or (warranty ~* '^se prueba antes de la entrega\.?$' and public._es_electrico(name)));
