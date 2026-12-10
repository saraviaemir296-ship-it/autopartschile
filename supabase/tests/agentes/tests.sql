\set ON_ERROR_STOP 1
-- Entorno mínimo parecido a producción: tabla de tareas, productos y un ejecutor como el real
-- (descuenta 1 por ficha y marca la tarea ejecutada en el mismo UPDATE).
create table public.agente_tareas (id bigserial primary key, agente text, accion text, entidad_tipo text, entidad_id text,
  requiere_aprobacion boolean, estado_aprobacion text, propuesta_editada text, aprobado_por uuid, decidido_at timestamptz,
  entrada jsonb default '{}', salida jsonb default '{}', ejecutado_at timestamptz);
alter table public.products add column if not exists metadata jsonb default '{}';
alter table public.products add column if not exists part_status text;
create function public.fake_ejecutar() returns trigger language plpgsql as $$
begin
  if new.accion='marcar_vendida' and new.estado_aprobacion in ('aprobada','editada') and old.estado_aprobacion is distinct from new.estado_aprobacion then
    perform pg_sleep(coalesce(nullif(current_setting('test.espera', true),''),'0')::numeric);
    update products set stock = greatest(stock-1,0), metadata = coalesce(metadata,'{}') || jsonb_build_object('vendida_caja_tx', new.entidad_id::bigint)
     where id in (select (e)::bigint from jsonb_array_elements_text(new.salida->'product_ids') e);
    new.estado_aprobacion := 'ejecutada';
  end if; return new; end $$;
create trigger trg_agente_tareas_ejecutar before update on public.agente_tareas for each row execute function public.fake_ejecutar();
\i ../../migrations/20261210_agentes_identidad_y_ventas.sql
alter table public.agente_tareas enable row level security;
create policy agente_tareas_admin on public.agente_tareas for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, update on public.agente_tareas to authenticated;
grant select, update on public.products to authenticated;
insert into public.admins(user_id, email) values ('33333333-3333-3333-3333-333333333333','otro_admin@test') on conflict do nothing;
insert into public.products(id, name, stock) values (10,'Pieza A',1),(11,'Pieza B',1),(12,'Pieza C',3),(13,'Pieza D',1),(14,'Pieza E',1) on conflict do nothing;
insert into public.agente_tareas(id, accion, entidad_tipo, entidad_id, estado_aprobacion, entrada, salida) values
 (1,'marcar_vendida','finance_tx','500','pendiente','{"descripcion":"Soporte y foco trasero"}','{"product_ids":[10],"candidatos":[{"segmento":"soporte","unico":true},{"segmento":"foco trasero","unico":false}]}'),
 (2,'marcar_vendida','finance_tx','501','pendiente','{"descripcion":"Pieza B"}','{"product_ids":[11],"candidatos":[{"segmento":"b","unico":true}]}'),
 (3,'proponer_mensaje',null,null,'pendiente','{}','{}'),
 (4,'marcar_vendida','finance_tx','502','pendiente','{"descripcion":"2 cajas de cambio Celerio"}','{"product_ids":[12],"candidatos":[{"segmento":"cajas","unico":true}]}'),
 (5,'proponer_mensaje',null,null,'pendiente','{}','{}'),
 (6,'marcar_vendida','finance_tx','503','pendiente','{"descripcion":"Pieza D"}','{"product_ids":[13],"candidatos":[{"segmento":"d","unico":true}]}'),
 (7,'marcar_vendida','finance_tx','503','pendiente','{"descripcion":"Pieza D (duplicada)"}','{"product_ids":[13],"candidatos":[{"segmento":"d","unico":true}]}'),
 (8,'marcar_vendida','finance_tx','504','pendiente','{"descripcion":"Pieza E"}','{"product_ids":[14],"candidatos":[{"segmento":"e","unico":true}]}'),
 (9,'marcar_vendida','finance_tx','505','pendiente','{"descripcion":"Pieza E otra venta"}','{"product_ids":[14],"candidatos":[{"segmento":"e","unico":true}]}');
select setval('agente_tareas_id_seq', 20) \g /dev/null
create or replace function public.t_ok(c boolean, m text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FALLÓ: %', m; end if; raise notice 'OK  %', m; end $$;
create or replace function public.t_error(p_sql text, p_frag text) returns void language plpgsql as $$
begin begin execute p_sql; exception when others then
  if position(lower(p_frag) in lower(sqlerrm)) = 0 then raise exception 'FALLÓ: esperaba «%», vino «%»', p_frag, sqlerrm; end if;
  raise notice 'OK  error esperado: %', p_frag; return; end;
  raise exception 'FALLÓ: sin error (esperaba «%»)', p_frag; end $$;
grant execute on function public.t_ok(boolean,text), public.t_error(text,text) to public;

-- A. Sesión sin persona (como el 26-nov: SQL directo con privilegios de servicio)
select t_error($$update agente_tareas set estado_aprobacion='aprobada', aprobado_por='11111111-1111-1111-1111-111111111111' where id=2$$, 'solo puede ser el usuario');
select t_error($$update agente_tareas set estado_aprobacion='aprobada' where id=2$$, 'Sin una persona');
select t_error($$update agente_tareas set estado_aprobacion='rechazada' where id=3$$, 'Sin una persona');
select t_error($$update agente_tareas set estado_aprobacion='ejecutada' where id=3$$, 'Sin una persona');
update agente_tareas set estado_aprobacion='expirada' where id=3;
select t_ok((select aprobado_por is null and decidido_por_tipo='sistema' from agente_tareas where id=3), 'sin persona solo puede expirar (operación técnica), registrada como sistema y sin nombre');
select t_ok((select stock from products where id=11)=1, 'nada se descontó');

-- B. Usuario autenticado que no es admin
set role authenticated; set request.jwt.claim.sub='22222222-2222-2222-2222-222222222222';
select t_ok((select count(*) from agente_tareas)=0, 'un no-admin no ve tareas (RLS)');
update agente_tareas set estado_aprobacion='aprobada' where id=2;
reset role; reset request.jwt.claim.sub;
select t_ok((select estado_aprobacion='pendiente' from agente_tareas where id=2), 'un no-admin no puede actualizar (la fila no cambia)');
set role authenticated;

-- C. Admin humano
set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
select t_error($$update agente_tareas set estado_aprobacion='aprobada', aprobado_por='33333333-3333-3333-3333-333333333333' where id=2$$, 'solo puede ser el usuario');
select t_error($$update agente_tareas set estado_aprobacion='aprobada' where id=1$$, 'varias opciones');
select t_ok((select stock from products where id=10)=1, 'venta múltiple ambigua no se ejecuta a medias');
select t_error($$update agente_tareas set estado_aprobacion='aprobada' where id=4$$, '2 unidades');
select t_ok((select stock from products where id=12)=3, 'cantidad > 1 sin SKU por unidad no se ejecuta');
update agente_tareas set estado_aprobacion='aprobada' where id=2;
select t_ok((select estado_aprobacion='ejecutada' and aprobado_por='11111111-1111-1111-1111-111111111111' and decidido_por_tipo='humano' from agente_tareas where id=2), 'aprobación humana registra a la persona de la sesión');
select t_ok((select stock from products where id=11)=0, 'venta de una pieza única se ejecuta');
update agente_tareas set estado_aprobacion='rechazada' where id=5;
select t_ok((select aprobado_por='11111111-1111-1111-1111-111111111111' from agente_tareas where id=5), 'el rechazo humano queda con autor');

-- D. Autoría y repetición
set request.jwt.claim.sub='33333333-3333-3333-3333-333333333333';
select t_error($$update agente_tareas set aprobado_por='33333333-3333-3333-3333-333333333333' where id=2$$, 'no se modifica');
select t_error($$update agente_tareas set aprobado_por=null where id=2$$, 'no se modifica');
select t_error($$update agente_tareas set estado_aprobacion='pendiente' where id=2$$, 'ya está cerrada');
select t_error($$update agente_tareas set estado_aprobacion='aprobada' where id=5$$, 'ya está cerrada');
update agente_tareas set estado_aprobacion='aprobada' where id=6;
select t_error($$update agente_tareas set estado_aprobacion='aprobada' where id=7$$, 'otra tarea ejecutada para la venta');
select t_ok((select stock from products where id=13)=0, 'tarea duplicada de la misma venta no descuenta dos veces');
reset role; reset request.jwt.claim.sub;
\echo 'PRUEBAS DE AGENTES OK (secuenciales)'
