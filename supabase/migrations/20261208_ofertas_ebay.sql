-- "Hacer una oferta" estilo eBay (Mejor oferta).
-- El cliente oferta -> Emir acepta / rechaza / contraoferta -> el cliente paga con Webpay o Mercado Pago
-- al precio acordado desde /oferta?t=<token>. Cada respuesta vence en 48 h. Máximo 3 ofertas por pieza y teléfono.
-- Solo agrega tablas y funciones nuevas; no toca datos existentes.
-- Reemplaza a 20261020_fidelizacion_ofertas.sql (parte "ofertas_clientes"), que nunca se aplicó.

create table if not exists public.ofertas_config (
  id int primary key default 1 check (id = 1),
  minimo_pct int not null default 80 check (minimo_pct between 1 and 99),
  auto_aceptar_pct int check (auto_aceptar_pct is null or auto_aceptar_pct between 1 and 99),
  horas_vigencia int not null default 48 check (horas_vigencia between 1 and 240),
  max_ofertas_por_pieza int not null default 3 check (max_ofertas_por_pieza between 1 and 10),
  updated_at timestamptz not null default now()
);
insert into public.ofertas_config (id) values (1) on conflict (id) do nothing;
alter table public.ofertas_config enable row level security;

create table if not exists public.ofertas_clientes (
  id bigint generated always as identity primary key,
  token uuid not null unique default gen_random_uuid(),
  sku text not null,
  product_name text,
  precio_publicado integer,
  monto integer not null check (monto > 0),
  nombre text not null check (char_length(nombre) between 2 and 100),
  telefono text not null check (char_length(telefono) between 8 and 30),
  email text check (email is null or char_length(email) <= 120),
  mensaje text check (mensaje is null or char_length(mensaje) <= 500),
  user_id uuid references auth.users(id) on delete set null,
  estado text not null default 'pendiente'
    check (estado in ('pendiente','aceptada','rechazada','contraoferta','comprada')),
  contraoferta integer check (contraoferta is null or contraoferta > 0),
  precio_final integer check (precio_final is null or precio_final > 0),
  respuesta text check (respuesta is null or char_length(respuesta) <= 300),
  expira_at timestamptz,
  created_at timestamptz not null default now(),
  revisado_at timestamptz
);
create index if not exists ofertas_clientes_estado_idx on public.ofertas_clientes (estado, created_at desc);
create index if not exists ofertas_clientes_tel_sku_idx on public.ofertas_clientes (telefono, sku);
alter table public.ofertas_clientes enable row level security;

-- Reglas de estado (se aplican también a lo que haga el admin).
create or replace function public.ofertas_clientes_reglas() returns trigger
language plpgsql security definer set search_path = public as $$
declare cfg record;
begin
  select * into cfg from ofertas_config where id = 1;
  if tg_op = 'UPDATE' and new.estado is distinct from old.estado then
    new.revisado_at := now();
    if new.estado = 'aceptada' then
      new.precio_final := coalesce(new.precio_final, case when old.estado = 'contraoferta' then old.contraoferta end, new.monto);
      new.expira_at := now() + make_interval(hours => cfg.horas_vigencia);
    elsif new.estado = 'contraoferta' then
      if new.contraoferta is null then raise exception 'Falta el monto de la contraoferta'; end if;
      new.precio_final := null;
      new.expira_at := now() + make_interval(hours => cfg.horas_vigencia);
    elsif new.estado = 'rechazada' then
      new.precio_final := null;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.ofertas_clientes_reglas() from public;
drop trigger if exists trg_ofertas_clientes_reglas on public.ofertas_clientes;
create trigger trg_ofertas_clientes_reglas before update on public.ofertas_clientes
  for each row execute function public.ofertas_clientes_reglas();

-- Admin (usuarios con is_admin) ve y responde todo.
drop policy if exists ofertas_admin on public.ofertas_clientes;
create policy ofertas_admin on public.ofertas_clientes for all to authenticated
  using (is_admin()) with check (is_admin());
drop policy if exists ofertas_config_admin on public.ofertas_config;
create policy ofertas_config_admin on public.ofertas_config for all to authenticated
  using (is_admin()) with check (is_admin());

-- Estado efectivo (vencida si pasó expira_at sin comprar).
create or replace function public.oferta_estado_efectivo(o public.ofertas_clientes) returns text
language sql stable as $$
  select case when o.estado in ('aceptada','contraoferta') and o.expira_at is not null and o.expira_at < now()
              then 'vencida' else o.estado end;
$$;

-- Cliente: crear oferta (sin cuenta). Devuelve el token para seguirla.
create or replace function public.oferta_crear(p_sku text, p_monto int, p_nombre text, p_telefono text,
  p_email text default null, p_mensaje text default null)
returns table (token uuid, estado text, precio_final int, minimo int)
language plpgsql security definer set search_path = public as $$
declare p record; cfg record; minimo_v int; n_pieza int; n_hora int; tel text; r public.ofertas_clientes;
begin
  select * into cfg from ofertas_config where id = 1;
  select name, price_sale, is_active, deleted_at, stock into p from products where sku = p_sku limit 1;
  if not found or not p.is_active or p.deleted_at is not null or coalesce(p.stock, 0) <= 0 then
    raise exception 'Este repuesto no está disponible para ofertas';
  end if;
  if p.price_sale is null or p.price_sale <= 0 then raise exception 'Este repuesto no tiene precio publicado'; end if;
  minimo_v := ceil(p.price_sale * cfg.minimo_pct / 100.0 / 1000.0) * 1000; -- redondeado a miles, igual que el sitio
  if p_monto is null or p_monto >= p.price_sale then raise exception 'La oferta debe ser menor al precio publicado'; end if;
  if p_monto < minimo_v then raise exception 'La oferta mínima para este repuesto es $%', to_char(minimo_v, 'FM999G999G999'); end if;
  tel := regexp_replace(coalesce(p_telefono, ''), '[^0-9+]', '', 'g');
  if char_length(tel) < 8 then raise exception 'Escriba un WhatsApp válido'; end if;
  select count(*) into n_pieza from ofertas_clientes o where o.telefono = tel and o.sku = p_sku;
  if n_pieza >= cfg.max_ofertas_por_pieza then
    raise exception 'Ya hizo % ofertas por este repuesto. Escríbanos por WhatsApp', cfg.max_ofertas_por_pieza;
  end if;
  select count(*) into n_hora from ofertas_clientes o where o.telefono = tel and o.created_at > now() - interval '1 hour';
  if n_hora >= 5 then raise exception 'Demasiadas ofertas seguidas. Inténtelo más tarde'; end if;

  insert into ofertas_clientes (sku, product_name, precio_publicado, monto, nombre, telefono, email, mensaje, user_id)
  values (p_sku, p.name, round(p.price_sale), p_monto, left(trim(p_nombre), 100), tel,
          nullif(left(trim(coalesce(p_email, '')), 120), ''), nullif(left(trim(coalesce(p_mensaje, '')), 500), ''), auth.uid())
  returning * into r;

  -- Aceptación automática (si Emir la activó en el panel).
  if cfg.auto_aceptar_pct is not null and p_monto >= ceil(p.price_sale * cfg.auto_aceptar_pct / 100.0) then
    update ofertas_clientes set estado = 'aceptada', respuesta = 'Aceptada automáticamente' where id = r.id returning * into r;
  end if;

  insert into avisos (titulo, texto, url, dedupe_key)
  values (case when r.estado = 'aceptada' then 'Oferta aceptada automáticamente' else 'Nueva oferta' end,
          '$' || to_char(p_monto, 'FM999G999G999') || ' por ' || p.name || ' (publicado $' || to_char(round(p.price_sale), 'FM999G999G999') || ') · ' || left(trim(p_nombre), 40),
          '/admin/ofertas.html', 'oferta-' || r.id);

  return query select r.token, r.estado, r.precio_final, minimo_v;
end $$;

-- Cliente: ver su oferta con el token.
create or replace function public.oferta_ver(p_token uuid)
returns table (sku text, product_name text, slug text, imagen text, precio_publicado int, monto int, contraoferta int,
               precio_final int, estado text, expira_at timestamptz, disponible boolean, respuesta text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select o.sku, o.product_name, p.slug, p.images->>0, o.precio_publicado, o.monto, o.contraoferta, o.precio_final,
         public.oferta_estado_efectivo(o), o.expira_at,
         coalesce(p.is_active and p.deleted_at is null and p.stock > 0, false), o.respuesta, o.created_at
  from ofertas_clientes o left join products p on p.sku = o.sku
  where o.token = p_token;
$$;

-- Cliente: responder a la contraoferta de Emir.
create or replace function public.oferta_responder(p_token uuid, p_acepta boolean)
returns text
language plpgsql security definer set search_path = public as $$
declare o public.ofertas_clientes;
begin
  select * into o from ofertas_clientes where token = p_token for update;
  if not found then raise exception 'Oferta no encontrada'; end if;
  if public.oferta_estado_efectivo(o) <> 'contraoferta' then raise exception 'Esta contraoferta ya no está vigente'; end if;
  update ofertas_clientes set estado = case when p_acepta then 'aceptada' else 'rechazada' end,
         respuesta = case when p_acepta then 'Cliente aceptó la contraoferta' else 'Cliente rechazó la contraoferta' end
   where id = o.id;
  insert into avisos (titulo, texto, url, dedupe_key)
  values (case when p_acepta then 'Contraoferta aceptada' else 'Contraoferta rechazada' end,
          coalesce(o.product_name, o.sku) || ' · $' || to_char(o.contraoferta, 'FM999G999G999') || ' · ' || o.nombre,
          '/admin/ofertas.html', 'oferta-resp-' || o.id);
  return case when p_acepta then 'aceptada' else 'rechazada' end;
end $$;

revoke all on function public.oferta_crear(text, int, text, text, text, text) from public;
revoke all on function public.oferta_ver(uuid) from public;
revoke all on function public.oferta_responder(uuid, boolean) from public;
-- % mínimo público (el sitio lo muestra en el botón)
create or replace function public.ofertas_minimo_pct() returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select minimo_pct from ofertas_config where id = 1), 80);
$$;
grant execute on function public.ofertas_minimo_pct() to anon, authenticated;
grant execute on function public.oferta_crear(text, int, text, text, text, text) to anon, authenticated;
grant execute on function public.oferta_ver(uuid) to anon, authenticated;
grant execute on function public.oferta_responder(uuid, boolean) to anon, authenticated;
grant select, update on public.ofertas_clientes to authenticated;
grant select, update on public.ofertas_config to authenticated;
