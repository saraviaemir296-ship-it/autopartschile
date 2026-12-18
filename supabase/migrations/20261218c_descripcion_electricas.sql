-- 20261218c: texto legal de piezas eléctricas también en la DESCRIPCIÓN guardada (aprobado por Emir 18-12).
-- Las descripciones de piezas eléctricas decían "venía funcionando ... y se prueba antes de la entrega" y
-- "sin garantía posventa". Contradicen la corrección legal del 10-12 y la regla de no usar "garantía" en eléctricas.
-- Cada oración con "se prueba antes de la entrega" se cambia por:
--   "Pieza eléctrica/electrónica usada: su estado y las pruebas realizadas se informan antes de la compra."
-- y se quitan los restos "Sin garantía posventa (...)", "Garantía:" y "Condición: pieza eléctrica, sin garantía posventa."
-- Solo piezas eléctricas (warranty con "eléctric"). Respaldo exacto en metadata.description_previa.
-- Reversión: supabase/rollback/20261218c_descripcion_electricas_rollback.sql

create or replace function public._desc_electrica_legal(d text) returns text language sql immutable as $f$
  select regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
    d,
    '(\s*)([^.\n[:space:]][^.\n]*?)?se prueba antes de la entrega[^.\n]*\.?', '\1Pieza eléctrica/electrónica usada: su estado y las pruebas realizadas se informan antes de la compra.', 'gi'),
    '(se informan antes de la compra\.)\s*desde la entrega\.', '\1', 'g'),
    '\s*Sin garantía posventa \(pieza eléctrica\)\.', '', 'g'),
    '(Pieza eléctrica/electrónica usada: su estado y las pruebas realizadas se informan antes de la compra\.)(\s*Pieza eléctrica/electrónica usada: su estado y las pruebas realizadas se informan antes de la compra\.)+', '\1', 'g'),
    '(se informan antes de la compra\.)\.', '\1', 'g'),
    'Sin garantía posventa \(eléctrico\)\.\s*(Pieza eléctrica/electrónica usada:)', '\1', 'g'),
    'Garantía: (Sin garantía posventa \(pieza eléctrica/electrónica\)\.\s*)?(Pieza eléctrica/electrónica usada:)', '\2', 'g'),
    'Condición: pieza (eléctrica/electrónica|eléctrica|electrónica), sin garantía posventa\.\s*(Pieza eléctrica/electrónica usada:)', '\2', 'g')
$f$;

do $$
declare n int;
begin
  update public.products p set
    metadata = coalesce(p.metadata, '{}'::jsonb) || jsonb_build_object('description_previa', p.description),
    description = public._desc_electrica_legal(p.description)
  where p.description ilike '%se prueba antes de la entrega%'
    and p.warranty ilike '%eléctric%'
    and not (coalesce(p.metadata, '{}'::jsonb) ? 'description_previa');
  get diagnostics n = row_count;
  raise notice 'descripciones eléctricas corregidas: %', n;
end $$;

drop function public._desc_electrica_legal(text);
