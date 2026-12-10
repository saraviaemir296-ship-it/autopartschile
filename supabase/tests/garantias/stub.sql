-- Entorno mínimo que imita Supabase para probar la migración en un Postgres local.
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create or replace function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $$;
grant usage on schema auth, public to anon, authenticated;
grant execute on function auth.jwt() to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
create table public.admins (user_id uuid primary key, email text, created_at timestamptz default now());
create function public.is_admin() returns boolean language sql stable security definer set search_path=public as
  $$ select exists (select 1 from public.admins where user_id = auth.uid()) $$;
grant execute on function public.is_admin() to anon, authenticated;
create table public.orders (id bigserial primary key, total numeric, created_at timestamptz default now(), status text default 'paid', payment_method text, delivery_method text, shipped_at timestamptz, notes text);
create table public.order_items (id bigserial primary key, order_id bigint references public.orders(id), product_id bigint, sku text, name text, quantity int, unit_price numeric, metadata jsonb);
create table public.products (id bigserial primary key, name text, stock int default 1, price_sale numeric, sku text, condicion text, warranty text);
grant select on public.orders, public.products, public.order_items to anon, authenticated;
insert into public.admins(user_id, email) values ('11111111-1111-1111-1111-111111111111','emir@test');
insert into public.orders(total, notes) values (100000, '{"condiciones":{"version":"2026-12-09-provisional","aceptadas":true}}');
insert into public.products(name, stock, price_sale, sku, warranty) values ('Motor prueba', 1, 500000, 'MOT-1', 'Garantía de funcionamiento 7 días'), ('Módulo ABS', 1, 120000, 'CIAZ-ABS', 'Sin garantía posventa. Se prueba en el auto del cliente: si no funciona, se devuelve el dinero dentro de 3 días.');
insert into public.order_items(order_id, product_id, sku, name, quantity, unit_price, metadata) values (1, 1, 'MOT-1', 'Motor prueba', 1, 100000, '{"instantanea":{"condicion":"usado","garantia":"Garantía de funcionamiento 7 días"}}'), (1, 2, 'CIAZ-ABS', 'Módulo ABS', 1, 0, null);
