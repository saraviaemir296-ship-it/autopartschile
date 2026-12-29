-- Cupones de descuento en el checkout web (pedido de Emir 29-12-2026: "activa cupones de descuento en el sitio web").
-- El descuento se calcula SOLO en el servidor (webpay-create-transaction / mp-create-preference) sobre el valor
-- de los productos; el despacho no se descuenta. El navegador solo consulta si el código es válido.
-- Un cupón no se suma a una oferta aceptada ("Hacer una oferta"): si el carrito trae una, el cupón no aplica.
--
-- Revertir:
--   drop function if exists public.cupon_consultar(text, text);
--   drop function if exists public.cupon_usos(text);
--   drop function if exists public.cupon_crear(text, int, int, timestamptz, text, text);
--   alter table public.orders drop column if exists cupon_codigo, drop column if exists descuento;
--   drop table if exists public.cupones;

create table if not exists public.cupones (
  codigo      text primary key check (codigo = upper(codigo) and codigo ~ '^[A-Z0-9-]{4,32}$'),
  porcentaje  int  not null check (porcentaje between 1 and 30),
  usos_max    int  not null default 1 check (usos_max between 1 and 1000),
  vence_at    timestamptz,
  email       text check (email is null or email = lower(btrim(email))), -- si está, solo ese cliente lo puede usar
  activo      boolean not null default true,
  nota        text,
  creado_por  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);
alter table public.cupones enable row level security;
-- Sin políticas: el público no lee ni escribe la tabla. Las funciones de pago usan service role.
revoke all on public.cupones from anon, authenticated;

alter table public.orders add column if not exists cupon_codigo text;
alter table public.orders add column if not exists descuento numeric not null default 0 check (descuento >= 0);
create index if not exists orders_cupon_codigo_idx on public.orders (cupon_codigo) where cupon_codigo is not null;

-- Usos de un cupón: pedidos pagados o en revisión, más los pendientes de los últimos 30 minutos
-- (pago en curso), y los pendientes con un pago de Mercado Pago ya iniciado. Un pedido cancelado libera el uso.
create or replace function public.cupon_usos(p_codigo text)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from public.orders o
   where o.cupon_codigo = upper(btrim(p_codigo))
     and (o.status in ('completed', 'processing')
          or (o.status = 'pending' and (o.created_at > now() - interval '30 minutes' or o.mp_payment_id is not null)));
$$;
revoke all on function public.cupon_usos(text) from public, anon, authenticated;

-- Consulta pública para mostrar el descuento en el checkout. No revela nada si el código no sirve
-- (ni si existe para otro email). La validación que cuenta es la del servidor de pago.
create or replace function public.cupon_consultar(p_codigo text, p_email text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c public.cupones; k text := upper(btrim(coalesce(p_codigo, '')));
begin
  if k !~ '^[A-Z0-9-]{4,32}$' then return jsonb_build_object('valido', false); end if;
  select * into c from public.cupones where codigo = k;
  if not found or not c.activo or (c.vence_at is not null and c.vence_at <= now())
     or (c.email is not null and c.email is distinct from lower(btrim(coalesce(p_email, ''))))
     or public.cupon_usos(k) >= c.usos_max then
    return jsonb_build_object('valido', false);
  end if;
  return jsonb_build_object('valido', true, 'codigo', c.codigo, 'porcentaje', c.porcentaje);
end $$;
revoke all on function public.cupon_consultar(text, text) from public;
grant execute on function public.cupon_consultar(text, text) to anon, authenticated;

-- Crear cupón: solo administradores (Emir). Devuelve el código creado.
create or replace function public.cupon_crear(p_codigo text, p_porcentaje int, p_usos_max int default 1,
                                              p_vence_at timestamptz default null, p_nota text default null,
                                              p_email text default null)
returns text language plpgsql security definer set search_path = public as $$
declare k text := upper(btrim(coalesce(p_codigo, '')));
begin
  if not public.is_admin() then raise exception 'no autorizado'; end if;
  -- Sin código: se genera uno aleatorio difícil de adivinar (SAR- + 8 caracteres sin 0/O/1/I/L).
  if k = '' then
    select 'SAR-' || string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
      into k from generate_series(1, 8);
  end if;
  insert into public.cupones (codigo, porcentaje, usos_max, vence_at, nota, email)
  values (k, p_porcentaje, coalesce(p_usos_max, 1), p_vence_at, left(p_nota, 300), nullif(lower(btrim(coalesce(p_email, ''))), ''));
  return k;
end $$;
revoke all on function public.cupon_crear(text, int, int, timestamptz, text, text) from public, anon;
grant execute on function public.cupon_crear(text, int, int, timestamptz, text, text) to authenticated;
