-- Fidelización: "Hacer una oferta" por repuesto + ofertas exclusivas para socios.
-- Aplicar en Supabase (proyecto zlyforhywunqhitrdreo) antes de publicar js/apc-oferta.js.

-- 1) Ofertas de clientes: reemplazado por 20261208_ofertas_ebay.sql (esta parte nunca se aplicó).

-- 2) Ofertas exclusivas para socios (cuenta o Tarjeta Saravia aprobada)
create table if not exists public.ofertas_socios (
  id bigint generated always as identity primary key,
  sku text not null,
  precio_socio integer not null check (precio_socio > 0),
  nivel text not null default 'cuenta' check (nivel in ('cuenta','tarjeta')),
  nota text check (nota is null or char_length(nota) <= 200),
  activa boolean not null default true,
  hasta date,
  created_at timestamptz not null default now()
);
create index if not exists ofertas_socios_sku_idx on public.ofertas_socios (sku) where activa;
alter table public.ofertas_socios enable row level security;

create or replace function public.es_socio_tarjeta() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from tarjeta_solicitudes
    where user_id = (select auth.uid()) and estado = 'aprobada' and codigo is not null);
$$;
revoke all on function public.es_socio_tarjeta() from public;
grant execute on function public.es_socio_tarjeta() to authenticated;

create policy socios_ver on public.ofertas_socios for select to authenticated
  using (activa and (hasta is null or hasta >= current_date)
         and (nivel = 'cuenta' or public.es_socio_tarjeta()));
create policy socios_admin on public.ofertas_socios for all to authenticated
  using (is_admin()) with check (is_admin());

-- Público: QUÉ repuestos tienen oferta de socio (sin el precio), para el aviso "🔒 Precio socio".
create or replace function public.ofertas_socios_skus()
returns table (sku text, nivel text)
language sql stable security definer set search_path = public as $$
  select distinct o.sku, o.nivel from ofertas_socios o
  where o.activa and (o.hasta is null or o.hasta >= current_date);
$$;
revoke all on function public.ofertas_socios_skus() from public;
grant execute on function public.ofertas_socios_skus() to anon, authenticated;
