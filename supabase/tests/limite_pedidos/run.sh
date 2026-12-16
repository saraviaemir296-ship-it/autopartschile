#!/usr/bin/env bash
# Prueba de limite_pedido() (SV-0220) en un Postgres LOCAL y desechable (nunca producción).
# Uso: PGHOST=/var/tmp PGPORT=5498 PGUSER=postgres bash supabase/tests/limite_pedidos/run.sh
set -euo pipefail
cd "$(dirname "$0")"
P="psql -q -At -v ON_ERROR_STOP=1"
S="env PGOPTIONS=-cclient_min_messages=warning $P"
$S -c "drop database if exists limite_test" -c "create database limite_test" >/dev/null
$S -d limite_test >/dev/null <<'SQL'
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;
create schema auth;
create function auth.role() returns text language sql stable as $$ select nullif(current_setting('test.role', true), '') $$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.role() to anon, authenticated, service_role;
create table public.customers (id bigint generated always as identity primary key, email text unique);
create table public.orders (id bigint generated always as identity primary key, customer_id bigint references public.customers(id),
  payment_method text, status text default 'pending', created_at timestamptz default now());
SQL
$S -d limite_test -f ../../migrations/20261216b_limite_pedidos_web.sql >/dev/null
$S -d limite_test -f ../../migrations/20261216b_limite_pedidos_web.sql >/dev/null   # idempotente
$P -d limite_test <<'SQL' 2>&1 | sed 's/^.*NOTICE:  //'
do $$
declare r text;
begin
  insert into customers(email) values ('cliente@correo.cl'), ('otro@correo.cl');
  -- 1) Sin pedidos: pasa.
  r := limite_pedido('cliente@correo.cl');
  if r is not null then raise exception 'FALLA: sin pedidos devolvió %', r; end if;
  raise notice 'OK: sin pedidos previos se permite';
  -- 2) Uso real máximo medido (5 en 10 min, mismo cliente): pasa.
  insert into orders(customer_id, payment_method) select 1, 'webpay' from generate_series(1,5);
  r := limite_pedido('cliente@correo.cl');
  if r is not null then raise exception 'FALLA: 5 pedidos (uso real) devolvió %', r; end if;
  raise notice 'OK: 5 pedidos en 10 min del mismo cliente (máximo real) se permiten';
  -- 3) 8 del mismo correo en 10 min: se rechaza, también con mayúsculas y espacios.
  insert into orders(customer_id, payment_method) select 1, 'mercadopago' from generate_series(1,3);
  r := limite_pedido('  Cliente@Correo.CL ');
  if r is distinct from 'correo' then raise exception 'FALLA: 8 pedidos del mismo correo devolvió %', r; end if;
  raise notice 'OK: 8 pedidos del mismo correo en 10 min se rechazan (sin distinguir mayúsculas)';
  -- 4) Otro correo no se ve afectado por el tope del primero.
  r := limite_pedido('otro@correo.cl');
  if r is not null then raise exception 'FALLA: otro correo quedó bloqueado (%)', r; end if;
  raise notice 'OK: el tope de un correo no bloquea a otro';
  -- 5) Pedidos viejos (más de 1 hora) no cuentan.
  update orders set created_at = now() - interval '2 hours';
  r := limite_pedido('cliente@correo.cl');
  if r is not null then raise exception 'FALLA: pedidos de hace 2 horas cuentan (%)', r; end if;
  raise notice 'OK: pedidos de hace más de una hora no cuentan';
  -- 6) 20 del mismo correo en la última hora (repartidos): se rechaza.
  insert into orders(customer_id, payment_method, created_at) select 1, 'webpay', now() - interval '30 minutes' from generate_series(1,20);
  r := limite_pedido('cliente@correo.cl');
  if r is distinct from 'correo_hora' then raise exception 'FALLA: 20 en la hora devolvió %', r; end if;
  raise notice 'OK: 20 pedidos del mismo correo en una hora se rechazan';
  -- 7) Sin techo global: 40 pedidos web de otros correos no bloquean a un cliente nuevo.
  delete from orders;
  insert into customers(email) select 'bot' || g || '@x.cl' from generate_series(1,40) g;
  insert into orders(customer_id, payment_method) select id, 'webpay' from customers where email like 'bot%';
  r := limite_pedido('nuevo@correo.cl');
  if r is not null then raise exception 'FALLA: pedidos de otros correos bloquean a un cliente nuevo (%)', r; end if;
  raise notice 'OK: muchos pedidos de otros correos no bloquean a un cliente nuevo (sin techo global)';
  -- 8) Pedidos que no son web (caja, CRM) no cuentan.
  delete from orders;
  insert into orders(customer_id, payment_method) select 1, 'transferencia' from generate_series(1,8);
  r := limite_pedido('cliente@correo.cl');
  if r is not null then raise exception 'FALLA: pedidos no web cuentan (%)', r; end if;
  raise notice 'OK: pedidos que no son Webpay ni Mercado Pago no cuentan';
end $$;
SQL
# 9) Permisos: anon y authenticated no pueden ejecutarla; service_role sí.
for rol in anon authenticated; do
  if $P -d limite_test -c "set role $rol; select limite_pedido('a@b.cl')" >/dev/null 2>&1; then echo "FALLA: $rol pudo ejecutar limite_pedido"; exit 1; fi
done
echo "OK: anon y authenticated no pueden ejecutar limite_pedido"
$P -d limite_test -c "grant usage on schema public to service_role; grant select on public.orders, public.customers to service_role" >/dev/null
r=$($P -d limite_test -c "set test.role = 'service_role'; set role service_role; select coalesce(limite_pedido('a@b.cl'), 'permitido')")
[ "$r" = "permitido" ] && echo "OK: service_role (funciones de pago) puede ejecutarla" || { echo "FALLA: service_role recibió $r"; exit 1; }
$P -c "drop database limite_test" >/dev/null
