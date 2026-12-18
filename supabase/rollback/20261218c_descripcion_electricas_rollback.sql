-- Revierte 20261218c: restaura la descripción exacta guardada en metadata.description_previa.
update public.products
   set description = metadata->>'description_previa',
       metadata = metadata - 'description_previa'
 where metadata ? 'description_previa';
