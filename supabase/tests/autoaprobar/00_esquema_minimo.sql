-- Esquema mínimo para probar agente_autoaprobar() en un Postgres LOCAL y desechable (nunca producción).
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end $$;
create schema if not exists auth;
create table auth.users (id uuid primary key);
insert into auth.users values ('0f2893a4-734c-4470-b02f-45a98ff01222');
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create function public.is_admin() returns boolean language sql stable as $$ select false $$;
create table public.agente_reglas (id text primary key, agente text, accion text, descripcion text, activa boolean not null default true, actualizada_at timestamptz default now());
create function public.agente_regla_activa(p_id text) returns boolean language sql stable as
$$ select coalesce((select activa from agente_reglas where id = p_id), false) $$;
create table public.products (
  id bigint primary key, deleted_at timestamptz, is_active boolean not null default true, stock int, part_status text not null default 'desmontada',
  oem_number text, metadata jsonb not null default '{}', images jsonb not null default '[]', imagen_promocional_url text,
  precio_estado text, price_sale numeric);
create table public.agente_tareas (
  id bigserial primary key, agente text not null, accion text not null, entidad_tipo text, entidad_id text,
  entrada jsonb not null default '{}', salida jsonb not null default '{}', resultado text not null default 'ok',
  requiere_aprobacion boolean not null default false,
  estado_aprobacion text check (estado_aprobacion in ('pendiente','aprobada','editada','rechazada','ejecutada','expirada')),
  propuesta text, aprobado_por uuid references auth.users(id), decidido_at timestamptz, created_at timestamptz not null default now(),
  constraint agente_tareas_aprobacion_coherente check (
    (requiere_aprobacion = false and estado_aprobacion is null) or (requiere_aprobacion = true and estado_aprobacion is not null)),
  constraint agente_tareas_decision_humana check (
    estado_aprobacion is null or estado_aprobacion in ('pendiente','expirada') or (aprobado_por is not null and decidido_at is not null)));
