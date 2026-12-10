\set ON_ERROR_STOP 1
-- entorno mínimo: tabla de tareas y productos con disparadores parecidos a los de producción
create table public.agente_tareas (id bigserial primary key, agente text, accion text, entidad_tipo text, entidad_id text,
  requiere_aprobacion boolean, estado_aprobacion text, propuesta_editada text, aprobado_por uuid, decidido_at timestamptz,
  salida jsonb default '{}', ejecutado_at timestamptz);
alter table public.products add column if not exists metadata jsonb default '{}';
create function public.fake_ejecutar() returns trigger language plpgsql as $$
begin
  if new.accion='marcar_vendida' and new.estado_aprobacion in ('aprobada','editada') then
    update products set stock = greatest(stock-1,0), metadata = coalesce(metadata,'{}') || jsonb_build_object('vendida_caja_tx', new.entidad_id::bigint)
     where id in (select (e)::bigint from jsonb_array_elements_text(new.salida->'product_ids') e);
    new.estado_aprobacion := 'ejecutada';
  end if; return new; end $$;
create trigger trg_agente_tareas_ejecutar before update on public.agente_tareas for each row execute function public.fake_ejecutar();
\i ../../migrations/20261210_agentes_identidad_y_ventas.sql
grant select, update on public.agente_tareas to authenticated;
grant select, update on public.products to authenticated;
insert into public.products(id, name, stock) values (10,'Pieza A',1),(11,'Pieza B',1) on conflict do nothing;
insert into public.agente_tareas(accion, entidad_tipo, entidad_id, estado_aprobacion, salida) values
 ('marcar_vendida','finance_tx','500','pendiente','{"product_ids":[10],"candidatos":[{"segmento":"a","unico":true},{"segmento":"foco trasero","unico":false}]}'),
 ('marcar_vendida','finance_tx','501','pendiente','{"product_ids":[11],"candidatos":[{"segmento":"b","unico":true}]}'),
 ('proponer_mensaje',null,null,'pendiente','{}');
create or replace function public.t_ok(c boolean, m text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FALLÓ: %', m; end if; raise notice 'OK  %', m; end $$;
create or replace function public.t_error(p_sql text, p_frag text) returns void language plpgsql as $$
begin begin execute p_sql; exception when others then
  if position(lower(p_frag) in lower(sqlerrm)) = 0 then raise exception 'FALLÓ: esperaba «%», vino «%»', p_frag, sqlerrm; end if;
  raise notice 'OK  error esperado: %', p_frag; return; end;
  raise exception 'FALLÓ: sin error (esperaba «%»)', p_frag; end $$;
grant execute on function public.t_ok(boolean,text), public.t_error(text,text) to public;

-- sesión sin usuario (SQL directo / agente) como el 26-nov
select t_error($$update agente_tareas set estado_aprobacion='aprobada', aprobado_por='11111111-1111-1111-1111-111111111111' where id=2$$, 'solo puede ser el usuario');
select t_error($$update agente_tareas set estado_aprobacion='aprobada' where id=2$$, 'requiere una persona');
update agente_tareas set estado_aprobacion='rechazada' where id=3;
select t_ok((select aprobado_por is null and decidido_por_tipo='sistema' from agente_tareas where id=3), 'rechazo sin persona queda como sistema, sin nombre');
select t_ok((select stock from products where id=11)=1, 'nada se descontó');

-- no-admin autenticado
set role authenticated; set request.jwt.claim.sub='22222222-2222-2222-2222-222222222222';
select t_error($$update agente_tareas set estado_aprobacion='aprobada' where id=2$$, 'Solo un administrador');
-- admin humano
set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
select t_error($$update agente_tareas set estado_aprobacion='aprobada' where id=1$$, 'varias opciones');
select t_ok((select stock from products where id=10)=1, 'venta múltiple ambigua no se ejecuta a medias');
update agente_tareas set estado_aprobacion='aprobada' where id=2;
select t_ok((select estado_aprobacion='ejecutada' and aprobado_por='11111111-1111-1111-1111-111111111111' and decidido_por_tipo='humano' from agente_tareas where id=2), 'aprobación humana registra a la persona real');
select t_ok((select stock from products where id=11)=0, 'venta de una pieza única se ejecuta');
reset role; reset request.jwt.claim.sub;
-- repetir la misma venta
update agente_tareas set estado_aprobacion='pendiente' where id=2;
set role authenticated; set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
select t_error($$update agente_tareas set estado_aprobacion='aprobada' where id=2$$, 'ya fue descontada');
reset role;
\echo 'PRUEBAS DE AGENTES OK'
