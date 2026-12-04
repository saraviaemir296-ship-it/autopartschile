-- 04-12 (Emir): "Aumentar seguridad, no quiero robots".
-- Las 5 tablas donde el público puede escribir (cotizaciones, clics de cotizar, suscripción, tarjeta
-- y búsquedas) no tenían tope: un programa podía llenarlas en segundos (y las cotizaciones generan avisos).
-- Se agrega un tope por minuto y por hora a las inserciones anónimas. El uso real más alto medido fue
-- 2 por minuto; los topes quedan muy por encima de eso. El panel y las funciones del servidor
-- (service_role) no tienen tope. No borra ni modifica datos existentes.

create or replace function public.limitar_insercion_publica()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $f$
declare
  rol text := coalesce(nullif(current_setting('role', true), 'none'), '');
  rol_jwt text := coalesce(current_setting('request.jwt.claims', true)::json ->> 'role', '');
  por_minuto int := tg_argv[0]::int;
  por_hora int := tg_argv[1]::int;
  n int;
begin
  if rol not in ('anon', 'authenticated') and rol_jwt not in ('anon', 'authenticated') then
    return new;
  end if;
  -- La fecha la pone el servidor: un programa no puede esquivar el tope mandando una fecha vieja.
  new.created_at := now();
  execute format('select count(*) from %I.%I where created_at > now() - interval ''1 minute''', tg_table_schema, tg_table_name) into n;
  if n >= por_minuto then
    raise exception 'Demasiadas solicitudes seguidas. Intente en un minuto.' using errcode = '54000';
  end if;
  execute format('select count(*) from %I.%I where created_at > now() - interval ''1 hour''', tg_table_schema, tg_table_name) into n;
  if n >= por_hora then
    raise exception 'Demasiadas solicitudes. Intente más tarde.' using errcode = '54000';
  end if;
  return new;
end
$f$;

revoke all on function public.limitar_insercion_publica() from public, anon, authenticated;

create index if not exists quote_requests_created_at_idx on public.quote_requests (created_at desc);
create index if not exists newsletter_subscribers_created_at_idx on public.newsletter_subscribers (created_at desc);
create index if not exists tarjeta_solicitudes_created_at_idx on public.tarjeta_solicitudes (created_at desc);

drop trigger if exists limite_publico on public.quote_requests;
create trigger limite_publico before insert on public.quote_requests
  for each row execute function public.limitar_insercion_publica('6', '40');

drop trigger if exists limite_publico on public.newsletter_subscribers;
create trigger limite_publico before insert on public.newsletter_subscribers
  for each row execute function public.limitar_insercion_publica('6', '40');

drop trigger if exists limite_publico on public.tarjeta_solicitudes;
create trigger limite_publico before insert on public.tarjeta_solicitudes
  for each row execute function public.limitar_insercion_publica('6', '40');

drop trigger if exists limite_publico on public.quote_events;
create trigger limite_publico before insert on public.quote_events
  for each row execute function public.limitar_insercion_publica('30', '400');

drop trigger if exists limite_publico on public.search_logs;
create trigger limite_publico before insert on public.search_logs
  for each row execute function public.limitar_insercion_publica('60', '1500');
