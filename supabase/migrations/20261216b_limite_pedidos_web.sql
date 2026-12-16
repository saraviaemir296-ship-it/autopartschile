-- SV-0220: tope a la creación de pedidos web (Webpay y Mercado Pago).
-- Crear un pedido reserva las piezas unos minutos (10 Webpay, 15 Mercado Pago). Sin tope, un programa
-- podía crear pedidos en serie y dejar "reservado" el inventario. Las funciones de pago llaman a
-- limite_pedido() ANTES de crear el cliente y el pedido; si devuelve un motivo, responden 429.
-- Uso real medido (19-06 a 16-12-2026, 46 pedidos web): máximo 5 en 10 minutos en total y 5 del mismo
-- cliente (reintentos). Los topes quedan bastante por encima. Solo lee; no borra ni cambia datos.
-- Si esta migración no está aplicada, las funciones siguen como antes (fallan abiertas).

create index if not exists orders_created_at_idx on public.orders (created_at desc);

create or replace function public.limite_pedido(p_email text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  n int;
  e text := lower(btrim(coalesce(p_email, '')));
begin
  if not (coalesce(auth.role(), '') = 'service_role' or session_user in ('postgres', 'supabase_admin')) then
    raise exception 'no autorizado';
  end if;

  -- Techo global: acota cuántas reservas web pueden abrirse a la vez.
  select count(*) into n from public.orders
   where created_at > now() - interval '10 minutes' and payment_method in ('webpay', 'mercadopago');
  if n >= 40 then return 'global'; end if;

  -- Mismo correo (sin distinguir mayúsculas).
  select count(*) into n from public.orders o join public.customers c on c.id = o.customer_id
   where o.created_at > now() - interval '10 minutes' and o.payment_method in ('webpay', 'mercadopago')
     and lower(btrim(c.email)) = e;
  if n >= 8 then return 'correo'; end if;

  select count(*) into n from public.orders o join public.customers c on c.id = o.customer_id
   where o.created_at > now() - interval '1 hour' and o.payment_method in ('webpay', 'mercadopago')
     and lower(btrim(c.email)) = e;
  if n >= 20 then return 'correo_hora'; end if;

  return null;
end $$;

revoke execute on function public.limite_pedido(text) from public, anon, authenticated;
grant execute on function public.limite_pedido(text) to service_role;
