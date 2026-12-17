-- Pruebas de 20261217_equipamiento_y_textos.sql (se corre después de la migración del despiece, en la base desechable).
-- Esquema extra mínimo que existe en producción y no en 00_esquema_minimo.sql:
alter table public.products add column if not exists warranty text;
alter table public.vehiculos add column if not exists color text;
alter table public.vehiculos add column if not exists images jsonb;
create table if not exists public.agente_tareas (id bigserial primary key, agente text, accion text, entidad_tipo text, entidad_id text,
  requiere_aprobacion boolean, estado_aprobacion text, propuesta text, salida jsonb, created_at timestamptz default now());
create or replace function public.tarea_pendiente_existe(a text, b text, c text, d text) returns boolean language sql as $f$
  select exists (select 1 from agente_tareas where agente = a and accion = b and entidad_tipo = c and entidad_id = d and coalesce(estado_aprobacion,'pendiente') = 'pendiente') $f$;
create or replace function public._es_electrico(n text) returns boolean language sql immutable as $f$ select n ~* '(alternador|motor de partida|computador|sensor)' $f$;
-- Datos viejos que la migración debe corregir:
insert into public.products (sku, name, warranty, is_active, stock) values
  ('W-1','Alternador X','Sin garantía posventa (pieza eléctrica/electrónica). Venía funcionando en el vehículo y se prueba antes de la entrega.', false, 0),
  ('W-2','Sensor Y','Sin garantía posventa (eléctrico). Se prueba antes de la entrega.', false, 0),
  ('W-3','Espejo Z','Sin garantía posventa (espejo, carrocería). Se revisa antes de la entrega.', false, 0),
  ('W-4','Puerta','Garantía de funcionamiento 7 días', false, 0);
insert into public.agente_tareas (agente, accion, entidad_tipo, entidad_id, requiere_aprobacion, estado_aprobacion, propuesta, salida) values
  ('redes_sociales','proponer_post_desarme','vehiculo','999', true, 'pendiente',
   E'Post:\n\nEstamos sacando las piezas. Pregunta por la tuya.\n\nRepuestos originales, revisados, con garantía de funcionamiento de 7 días (excepto piezas eléctricas, que se prueban con video).',
   jsonb_build_object('texto', E'Estamos sacando las piezas. Pregunta por la tuya.\n\nRepuestos originales, revisados, con garantía de funcionamiento de 7 días (excepto piezas eléctricas, que se prueban con video).'));
