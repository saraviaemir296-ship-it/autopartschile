-- Esquema mínimo para probar la migración de cupones en un Postgres local desechable (nunca producción).
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create or replace function public.is_admin() returns boolean language sql stable as $$ select coalesce(current_setting('test.admin', true), '') = 'si' $$;
create table if not exists public.orders (id bigserial primary key, status text not null default 'pending', created_at timestamptz not null default now(), total numeric);
