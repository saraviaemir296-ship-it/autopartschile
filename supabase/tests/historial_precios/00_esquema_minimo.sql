-- Esquema mínimo (stub) para probar 20261210d_historial_precios.sql en un Postgres local aislado.
-- price_history y avisos copian las columnas reales de producción al 10-12-2026; auth.uid()/auth.role() imitan a Supabase.
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role; exception when duplicate_object then null; end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid $$;
create or replace function auth.role() returns text language sql stable as
  $$ select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') $$;
create table products(id bigint primary key, sku text, name text, price_sale numeric, stock int default 1);
create table price_history(id bigserial primary key, product_id bigint, sku text, source text, price numeric,
  currency text default 'CLP', recorded_at timestamptz default now());
alter table price_history enable row level security;
create policy service_only_price_history on price_history using ((select auth.role()) = 'service_role');
create table avisos(id bigserial primary key, titulo text not null, texto text not null, url text not null default '/admin/equipo-ia.html',
  payload jsonb not null default '{}', status text not null default 'pendiente', attempts int not null default 0,
  run_after timestamptz not null default now(), dedupe_key text, last_error text, enviados int, created_at timestamptz not null default now(), processed_at timestamptz);
insert into products(id, sku, name, price_sale) values (1, 'CAJA-SX4', 'Caja de cambios SX4', 100000), (2, 'FOCO', 'Foco Swift', 49990), (3, 'SIN-PRECIO', 'Pieza sin precio', null);
