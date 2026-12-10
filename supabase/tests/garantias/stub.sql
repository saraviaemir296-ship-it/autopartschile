-- Entorno mínimo que imita Supabase para probar la migración en un Postgres local.
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
create table public.admins (user_id uuid primary key, email text, created_at timestamptz default now());
create function public.is_admin() returns boolean language sql stable security definer set search_path=public as
  $$ select exists (select 1 from public.admins where user_id = auth.uid()) $$;
grant execute on function public.is_admin() to anon, authenticated;
create table public.orders (id bigserial primary key, total numeric);
create table public.products (id bigserial primary key, name text, stock int default 1, price_sale numeric);
grant select on public.orders, public.products to anon, authenticated;
insert into public.admins(user_id, email) values ('11111111-1111-1111-1111-111111111111','emir@test');
insert into public.orders(total) values (100000);
insert into public.products(name, stock, price_sale) values ('Motor prueba', 1, 500000);
