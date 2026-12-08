-- Quitar "patente" de las descripciones públicas de products (pedido de Emir 08-12-2026:
-- "Patente no se coloca de forma pública"). EJECUTADO el 08-12-2026 con aprobación de Emir (1.609 + 4 filas).
-- No borra filas ni toca precios, stock ni compatibilidad: solo cambia la frase de confirmación.
-- Paso 1 (SELECT de control): select count(*) from products where description ilike '%tu patente%' or description ilike '%su patente%' or description ilike '%la patente%';
-- Paso 2:
update products set description =
 replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(description,
  'con tu patente o N° OEM', 'con el N° OEM de tu pieza'),
  'con tu patente o el N° de pieza', 'con el N° de parte de tu pieza'),
  'con tu patente o N° de pieza', 'con el N° de parte de tu pieza'),
  'con tu patente o número de pieza', 'con el número de parte de tu pieza'),
  'con tu patente o el número de motor', 'con el número de motor'),
  'confírmelo con su patente', 'confírmelo con el número de parte de su pieza'),
  'envíanos tu patente por WhatsApp', 'envíanos una foto de tu pieza por WhatsApp'),
  'mándanos tu patente por WhatsApp', 'mándanos una foto de tu pieza por WhatsApp'),
  'Confirma con tu patente antes', 'Confirma con el número de parte de tu pieza antes'),
  'por WhatsApp con la patente', 'por WhatsApp con una foto del padrón'),
  'con tu patente', 'con el número de parte de tu pieza')
where description ilike '%tu patente%' or description ilike '%su patente%' or description ilike '%la patente%';
