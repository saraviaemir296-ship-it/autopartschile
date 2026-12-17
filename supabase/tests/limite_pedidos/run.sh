#!/usr/bin/env bash
# Prueba de limite_pedido() (SV-0220), incluida una ráfaga simultánea, en un Postgres LOCAL y desechable (nunca producción).
# Uso: PGHOST=/var/tmp PGPORT=5498 PGUSER=postgres bash supabase/tests/limite_pedidos/run.sh
set -euo pipefail
cd "$(dirname "$0")"
TMPD=$(mktemp -d); trap 'rm -rf "$TMPD"' EXIT
P="psql -q -At -v ON_ERROR_STOP=1"
S="env PGOPTIONS=-cclient_min_messages=warning $P"
$S -c "drop database if exists limite_test" -c "create database limite_test" >/dev/null
$S -d limite_test >/dev/null <<'SQL'
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;  -- como en Supabase
end $$;
alter role service_role bypassrls;  -- otras suites del mismo clúster lo crean sin bypassrls; en Supabase lo tiene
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
declare r text; i int;
begin
  -- 1) Primer intento: pasa y queda anotado (como md5, nunca el correo).
  r := limite_pedido('cliente@correo.cl');
  if r is not null then raise exception 'FALLA: primer intento devolvió %', r; end if;
  if exists (select 1 from pedido_intentos where email_hash like '%@%') then raise exception 'FALLA: se guardó el correo en claro'; end if;
  raise notice 'OK: el primer intento pasa y se guarda solo el md5 del correo';
  -- 2) Uso real máximo medido (5 en 10 min del mismo cliente): pasa.
  for i in 1..4 loop r := limite_pedido('cliente@correo.cl'); end loop;
  if r is not null then raise exception 'FALLA: 5 intentos (uso real) devolvió %', r; end if;
  raise notice 'OK: 5 intentos en 10 min del mismo cliente (máximo real) se permiten';
  -- 3) Pasan 8; el 9.º del mismo correo se rechaza, también con mayúsculas y espacios.
  for i in 1..3 loop r := limite_pedido('cliente@correo.cl'); end loop;
  if r is not null then raise exception 'FALLA: el 8.º intento devolvió %', r; end if;
  r := limite_pedido('  Cliente@Correo.CL ');
  if r is distinct from 'correo' then raise exception 'FALLA: el 9.º intento devolvió %', r; end if;
  if (select count(*) from pedido_intentos) <> 8 then raise exception 'FALLA: el rechazo se anotó como intento'; end if;
  raise notice 'OK: pasan 8 en 10 min; el 9.º se rechaza (sin distinguir mayúsculas) y no se anota';
  -- 4) Otro correo no se ve afectado.
  r := limite_pedido('otro@correo.cl');
  if r is not null then raise exception 'FALLA: otro correo quedó bloqueado (%)', r; end if;
  raise notice 'OK: el tope de un correo no bloquea a otro';
  -- 5) Intentos de hace más de 10 min no cuentan para el tope corto.
  update pedido_intentos set created_at = now() - interval '20 minutes';
  r := limite_pedido('cliente@correo.cl');
  if r is not null then raise exception 'FALLA: intentos de hace 20 min cuentan para el tope de 10 (%)', r; end if;
  raise notice 'OK: intentos de hace más de 10 minutos no cuentan para el tope corto';
  -- 6) 20 del mismo correo en la última hora: se rechaza.
  delete from pedido_intentos;
  insert into pedido_intentos(email_hash, created_at) select md5('cliente@correo.cl'), now() - interval '30 minutes' from generate_series(1,20);
  r := limite_pedido('cliente@correo.cl');
  if r is distinct from 'correo_hora' then raise exception 'FALLA: 20 en la hora devolvió %', r; end if;
  raise notice 'OK: 20 intentos del mismo correo en una hora se rechazan';
  -- 7) Sin techo global: 40 intentos de otros correos no bloquean a un cliente nuevo.
  delete from pedido_intentos;
  insert into pedido_intentos(email_hash) select md5('bot' || g || '@x.cl') from generate_series(1,40) g;
  r := limite_pedido('nuevo@correo.cl');
  if r is not null then raise exception 'FALLA: intentos de otros correos bloquean a un cliente nuevo (%)', r; end if;
  raise notice 'OK: muchos intentos de otros correos no bloquean a un cliente nuevo (sin techo global)';
  -- 8) Limpieza: filas de más de 1 día se borran solas.
  insert into pedido_intentos(email_hash, created_at) values (md5('viejo@x.cl'), now() - interval '2 days');
  r := limite_pedido('nuevo@correo.cl');
  if exists (select 1 from pedido_intentos where created_at < now() - interval '1 day') then raise exception 'FALLA: no se borraron las filas viejas'; end if;
  raise notice 'OK: las filas de más de 1 día se borran solas';
  delete from pedido_intentos;
end $$;
SQL
# 8b) Humo de concurrencia: 30 intentos simultáneos con el mismo correo -> pasan 8 (la prueba fuerte es 8c).
for i in $(seq 1 30); do
  ( $P -d limite_test -c "select coalesce(limite_pedido('rafaga@correo.cl'), 'ok')" > "$TMPD/r$i" 2>&1 ) &
done
wait
ok=$(cat "$TMPD"/r* | grep -cx ok || true); rech=$(cat "$TMPD"/r* | grep -cx correo || true)
[ "$ok" = "8" ] && [ "$rech" = "22" ] && echo "OK: 30 intentos simultáneos del mismo correo: pasan 8 y se rechazan 22 (atómico)" || { echo "FALLA: ráfaga simultánea dejó pasar $ok (rechazados $rech)"; cat "$TMPD"/r* | sort | uniq -c; exit 1; }
# 8c) Candado determinista (la ráfaga de arriba es solo humo: sin candado suele pasar igual porque las
#     llamadas duran microsegundos). A toma el correo y no confirma; B con el mismo correo debe ESPERAR
#     (lock timeout), y B con otro correo no debe esperar.
( $P -d limite_test -c "begin" -c "select limite_pedido('candado@correo.cl')" -c "select pg_sleep(2)" -c "commit" >/dev/null 2>&1 ) &
sleep 0.5
out=$($P -d limite_test -c "set lock_timeout = '400ms'" -c "select limite_pedido('candado@correo.cl')" 2>&1 || true)
echo "$out" | grep -q "lock timeout" || { echo "FALLA: el mismo correo no esperó el candado: $out"; exit 1; }
otro=$($P -d limite_test -c "set lock_timeout = '400ms'" -c "select coalesce(limite_pedido('libre@correo.cl'), 'ok')" 2>&1 || true)
[ "$otro" = "ok" ] || { echo "FALLA: otro correo quedó esperando: $otro"; exit 1; }
wait
echo "OK: con el correo tomado por otra transacción, la segunda espera; otro correo pasa sin esperar"
# 9) Permisos: anon y authenticated no pueden ejecutarla; service_role sí.
for rol in anon authenticated; do
  # Debe fallar por el REVOKE de la migración, no por el chequeo interno de rol.
  out=$($P -d limite_test -c "set role $rol; select limite_pedido('a@b.cl')" 2>&1 || true)
  echo "$out" | grep -q "permission denied for function limite_pedido" || { echo "FALLA: $rol no recibió 'permission denied': $out"; exit 1; }
done
echo "OK: anon y authenticated no pueden ejecutar limite_pedido"
$P -d limite_test -c "grant usage on schema public to service_role" >/dev/null
r=$($P -d limite_test -c "set test.role = 'service_role'; set role service_role; select coalesce(limite_pedido('a@b.cl'), 'permitido')")
[ "$r" = "permitido" ] && echo "OK: service_role (funciones de pago) puede ejecutarla" || { echo "FALLA: service_role recibió $r"; exit 1; }
$P -c "drop database limite_test" >/dev/null
