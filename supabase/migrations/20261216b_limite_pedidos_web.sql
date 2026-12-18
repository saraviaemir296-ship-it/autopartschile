-- SV-0220: tope a la creación de pedidos web (Webpay y Mercado Pago).
-- Crear un pedido reserva las piezas unos minutos (10 Webpay, 15 Mercado Pago). Sin tope, un programa
-- podía crear pedidos en serie y dejar "reservado" el inventario. Las funciones de pago llaman a
-- limite_pedido() ANTES de crear el cliente y el pedido; si devuelve un motivo, responden 429.
-- Uso real medido (19-06 a 16-12-2026, 46 pedidos web): máximo 5 en 10 minutos en total y 5 del mismo
-- cliente (reintentos). Los topes quedan bastante por encima.
--
-- Atómico: cada intento permitido queda anotado en pedido_intentos, y contar + anotar ocurre bajo un
-- candado por correo (pg_advisory_xact_lock). Así, 100 intentos simultáneos con el mismo correo no
-- pasan todos "viendo 0": pasan los primeros 8. Contar pedidos (orders) no servía para eso, porque el
-- pedido se crea después, en otra llamada.
-- Privacidad: se guarda md5 del correo normalizado, no el correo. Las filas de más de 1 día se borran
-- solas (no sirven para nada más).
-- Si esta migración no está aplicada, las funciones siguen como antes (fallan abiertas).
-- Este tope solo frena repeticiones con el mismo correo; no reemplaza un captcha (SV-0320).

create table if not exists public.pedido_intentos (
  id bigint generated always as identity primary key,
  email_hash text not null,
  created_at timestamptz not null default now()
);
create index if not exists pedido_intentos_hash_fecha_idx on public.pedido_intentos (email_hash, created_at desc);
create index if not exists pedido_intentos_fecha_idx on public.pedido_intentos (created_at);
alter table public.pedido_intentos enable row level security;
revoke all on public.pedido_intentos from public, anon, authenticated;
grant select, insert, update, delete on public.pedido_intentos to service_role;  -- update: lo exige el FOR UPDATE de la limpieza

create or replace function public.limite_pedido(p_email text)
returns text
language plpgsql
volatile
security invoker
set search_path = public
as $$
declare
  n int;
  h text := md5(lower(btrim(coalesce(p_email, ''))));
begin
  -- Con SECURITY INVOKER, current_user es el rol que llama: vía PostgREST con la clave de servicio
  -- (legacy o sb_secret_) es service_role. No depende del claim del JWT.
  if current_user not in ('service_role', 'postgres', 'supabase_admin') then
    raise exception 'no autorizado';
  end if;

  -- Candado por correo hasta el fin de esta transacción: contar y anotar no se pueden intercalar.
  perform pg_advisory_xact_lock(hashtextextended('limite_pedido:' || h, 0));

  -- Sin techo global a propósito: un total para toda la tienda permitiría que cualquiera, con
  -- correos inventados, dejara a todos los clientes sin poder pagar.

  select count(*) into n from public.pedido_intentos
   where email_hash = h and created_at > now() - interval '10 minutes';
  if n >= 8 then return 'correo'; end if;

  select count(*) into n from public.pedido_intentos
   where email_hash = h and created_at > now() - interval '1 hour';
  if n >= 20 then return 'correo_hora'; end if;

  insert into public.pedido_intentos (email_hash) values (h);
  -- Limpieza acotada (200 filas por llamada, saltando filas tomadas): nunca un barrido grande
  -- dentro del pago de un cliente, ni esperas entre llamadas simultáneas.
  delete from public.pedido_intentos where id in (
    select id from public.pedido_intentos
     where created_at < now() - interval '1 day'
     order by id limit 200
     for update skip locked);
  return null;
end $$;

revoke execute on function public.limite_pedido(text) from public, anon, authenticated;
grant execute on function public.limite_pedido(text) to service_role;
