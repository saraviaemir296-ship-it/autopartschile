-- =====================================================================================
-- P0 (10-dic-2026): RESERVA CENTRAL PROVISIONAL DE STOCK — NO APLICADA EN PRODUCCIÓN.
-- Aplicarla requiere autorización expresa de Emir (migración en producción + cambio financiero).
--
-- Problema que ataca (comprobado en producción el 10-dic-2026):
--   * El stock solo se descuenta cuando el pago se confirma. Crear el pago no reserva nada:
--     dos clientes (o un cliente web y una venta por WhatsApp) pueden pagar la misma pieza única.
--   * Pedidos #37 y #38 (Mercado Pago, mismo airbag, dos clientes distintos, 28 h de diferencia)
--     quedaron "pending" con links de pago sin vencimiento.
--   * try_decrement_product_stock trabaja ítem por ítem: un pedido de 2 piezas puede quedar a medias.
--
-- Qué agrega (solo aditivo, no borra ni cambia datos existentes):
--   1. Tabla stock_reservations (una fila por pieza y pedido/canal), con estados explícitos.
--   2. stock_disponible(product_id): stock menos lo reservado por otros, 0 si hay reserva manual.
--   3. reservar_stock_pedido(order_id, canal, minutos): todo o nada, bloqueo de filas en orden de id.
--   4. descontar_stock_pedido(order_id): descuento de stock todo o nada al confirmar el pago,
--      respetando reservas vigentes de OTROS pedidos (si la reserva propia venció y otro la tomó,
--      no descuenta: devuelve las piezas faltantes para registrar la incidencia financiera).
--   5. liberar_reserva_pedido(order_id, estado, motivo) y reservar_manual(...) para WhatsApp/local.
--   6. reserva_en_revision(order_id, motivo): pago incierto => sigue bloqueando hasta resolverse.
--   7. marcar_reservas_vencidas(): solo rotula; la disponibilidad ya ignora reservas vencidas.
--
-- Reglas:
--   * Una reserva bloquea si estado = 'en_revision', o estado = 'activa' y expires_at > now().
--   * Una reserva vencida deja de bloquear, pero NO se borra: si el pago llega tarde,
--     descontar_stock_pedido decide con el estado real del stock y de las otras reservas.
--   * Todas las funciones son SECURITY DEFINER con search_path fijo y SOLO service_role puede
--     ejecutarlas (las Edge Functions de pago usan service_role). anon y authenticated no.
--
-- Rollback: drop function ... (las 8) y drop table public.stock_reservations; no toca otras tablas.
-- =====================================================================================

create table if not exists public.stock_reservations (
  id          bigint generated always as identity primary key,
  product_id  bigint not null references public.products(id),
  order_id    bigint references public.orders(id) on delete restrict,
  canal       text   not null check (canal in ('webpay','mercadopago','transferencia','whatsapp','presencial','marketplace','otro')),
  cantidad    integer not null check (cantidad > 0 and cantidad <= 99),
  estado      text   not null default 'activa'
              check (estado in ('activa','en_revision','confirmada','liberada','expirada','cancelada')),
  expires_at  timestamptz not null,
  creada_por  text,
  motivo      text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Un pedido no puede tener dos reservas vivas de la misma pieza.
create unique index if not exists stock_reservations_vivas_por_pedido
  on public.stock_reservations (order_id, product_id)
  where estado in ('activa','en_revision') and order_id is not null;
create index if not exists stock_reservations_vivas_por_producto
  on public.stock_reservations (product_id)
  where estado in ('activa','en_revision');

alter table public.stock_reservations enable row level security;
revoke all on public.stock_reservations from public, anon, authenticated;
grant select, insert, update on public.stock_reservations to service_role;

-- Cantidad que OTROS tienen tomada (reservas vigentes o en revisión). p_excluir_pedido = pedido propio.
create or replace function public.stock_reservado_por_otros(p_product_id bigint, p_excluir_pedido bigint)
returns integer language sql stable security definer set search_path to 'public' as $$
  select coalesce(sum(s.cantidad), 0)::int
    from public.stock_reservations s
   where s.product_id = p_product_id
     -- ojo: las reservas manuales tienen order_id null y SIEMPRE cuentan como de otro.
     and (p_excluir_pedido is null or s.order_id is null or s.order_id <> p_excluir_pedido)
     and (s.estado = 'en_revision' or (s.estado = 'activa' and s.expires_at > now()));
$$;

create or replace function public.stock_disponible(p_product_id bigint)
returns integer language plpgsql stable security definer set search_path to 'public' as $$
declare p record;
begin
  select stock, is_active, deleted_at, reservado_para, reservado_hasta into p
    from public.products where id = p_product_id;
  if not found or p.is_active is not true or p.deleted_at is not null then return 0; end if;
  if p.reservado_para is not null and (p.reservado_hasta is null or p.reservado_hasta > now()) then return 0; end if;
  if p.stock is null then return 99; end if;
  return greatest(p.stock - public.stock_reservado_por_otros(p_product_id, null), 0);
end $$;

-- Reserva todas las piezas de un pedido o ninguna.
create or replace function public.reservar_stock_pedido(p_order_id bigint, p_canal text, p_minutos integer)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  r record; p record;
  v_falta text[] := '{}';
  v_hasta timestamptz;
  v_estado text;
begin
  if p_minutos is null or p_minutos < 1 or p_minutos > 1440 then
    raise exception 'minutos de reserva fuera de rango: %', p_minutos;
  end if;
  select status into v_estado from public.orders where id = p_order_id for update;
  if not found then raise exception 'pedido % no existe', p_order_id; end if;
  if v_estado <> 'pending' then
    return jsonb_build_object('ok', false, 'motivo', 'pedido_no_pendiente', 'estado', v_estado);
  end if;

  -- Idempotente: si el pedido ya tiene reservas vivas, no crea otras.
  select max(expires_at) into v_hasta from public.stock_reservations
   where order_id = p_order_id and estado in ('activa','en_revision');
  if v_hasta is not null then
    return jsonb_build_object('ok', true, 'idempotente', true, 'expires_at', v_hasta);
  end if;

  -- 1) Bloquear las filas de producto SIEMPRE en orden de id (evita deadlocks entre pedidos).
  perform 1 from public.products
   where id in (select product_id from public.order_items where order_id = p_order_id and product_id is not null)
   order by id for update;

  -- 2) Verificar todo antes de escribir nada.
  for r in
    select oi.product_id, min(oi.sku) as sku, sum(oi.quantity)::int as qty
      from public.order_items oi
     where oi.order_id = p_order_id and oi.product_id is not null
     group by oi.product_id order by oi.product_id
  loop
    select stock, is_active, deleted_at, reservado_para, reservado_hasta into p
      from public.products where id = r.product_id;
    if p.is_active is not true or p.deleted_at is not null
       or (p.reservado_para is not null and (p.reservado_hasta is null or p.reservado_hasta > now()))
       or (p.stock is not null and p.stock - public.stock_reservado_por_otros(r.product_id, p_order_id) < r.qty) then
      v_falta := v_falta || r.sku;
    end if;
  end loop;

  if not exists (select 1 from public.order_items where order_id = p_order_id and product_id is not null) then
    return jsonb_build_object('ok', false, 'motivo', 'pedido_sin_items');
  end if;
  if coalesce(array_length(v_falta, 1), 0) > 0 then
    return jsonb_build_object('ok', false, 'motivo', 'sin_disponibilidad', 'no_disponibles', to_jsonb(v_falta));
  end if;

  -- 3) Escribir todas las reservas (misma transacción: todo o nada).
  v_hasta := now() + make_interval(mins => p_minutos);
  insert into public.stock_reservations (product_id, order_id, canal, cantidad, estado, expires_at, creada_por)
  select oi.product_id, p_order_id, p_canal, sum(oi.quantity)::int, 'activa', v_hasta, 'checkout'
    from public.order_items oi
   where oi.order_id = p_order_id and oi.product_id is not null
   group by oi.product_id;

  return jsonb_build_object('ok', true, 'expires_at', v_hasta);
end $$;

-- Al confirmar un pago: descuenta el stock de TODAS las piezas o de ninguna.
-- ok=false con 'no_disponibles' => pago aprobado sin stock asignable: registrar incidencia financiera.
create or replace function public.descontar_stock_pedido(p_order_id bigint)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare r record; p record; v_falta text[] := '{}';
begin
  if exists (select 1 from public.stock_reservations where order_id = p_order_id and estado = 'confirmada') then
    return jsonb_build_object('ok', true, 'idempotente', true);
  end if;

  perform 1 from public.products
   where id in (select product_id from public.order_items where order_id = p_order_id and product_id is not null)
   order by id for update;

  for r in
    select oi.product_id, min(oi.sku) as sku, sum(oi.quantity)::int as qty
      from public.order_items oi
     where oi.order_id = p_order_id and oi.product_id is not null
     group by oi.product_id order by oi.product_id
  loop
    select stock into p from public.products where id = r.product_id;
    if p.stock is not null and p.stock - public.stock_reservado_por_otros(r.product_id, p_order_id) < r.qty then
      v_falta := v_falta || r.sku;
    end if;
  end loop;

  if coalesce(array_length(v_falta, 1), 0) > 0 then
    -- La reserva propia se cancela (NO queda 'en_revision'): si quedara bloqueando, le quitaría la
    -- pieza al comprador que sí la tiene asignada. La incidencia financiera vive en el pedido.
    update public.stock_reservations set estado = 'cancelada', updated_at = now(),
           motivo = 'Pago confirmado sin stock asignable: ' || array_to_string(v_falta, ', ')
     where order_id = p_order_id and estado in ('activa','en_revision','expirada');
    return jsonb_build_object('ok', false, 'motivo', 'pagado_sin_stock', 'no_disponibles', to_jsonb(v_falta));
  end if;

  update public.products pr
     set stock = pr.stock - x.qty, updated_at = now()
    from (select product_id, sum(quantity)::int qty from public.order_items
           where order_id = p_order_id and product_id is not null group by product_id) x
   where pr.id = x.product_id and pr.stock is not null;

  update public.stock_reservations set estado = 'confirmada', updated_at = now()
   where order_id = p_order_id and estado in ('activa','en_revision','expirada');
  if not found then
    -- Pedido pagado que nunca tuvo reserva (pedidos anteriores a esta migración): dejar rastro.
    insert into public.stock_reservations (product_id, order_id, canal, cantidad, estado, expires_at, creada_por, motivo)
    select product_id, p_order_id, 'otro', sum(quantity)::int, 'confirmada', now(), 'descontar_stock_pedido', 'sin reserva previa'
      from public.order_items where order_id = p_order_id and product_id is not null group by product_id;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.liberar_reserva_pedido(p_order_id bigint, p_estado text, p_motivo text)
returns integer language plpgsql security definer set search_path to 'public' as $$
declare n integer;
begin
  if p_estado not in ('liberada','expirada','cancelada') then
    raise exception 'estado de liberación no permitido: %', p_estado;
  end if;
  update public.stock_reservations set estado = p_estado, motivo = p_motivo, updated_at = now()
   where order_id = p_order_id and estado in ('activa','en_revision');
  get diagnostics n = row_count;
  return n;
end $$;

-- Pago incierto (Mercado Pago 'in_process'/'pending' con pago ya iniciado, Webpay sin respuesta clara):
-- la reserva pasa a 'en_revision' y sigue bloqueando aunque venza el plazo, hasta resolver el estado real.
-- Solo si la pieza sigue libre para este pedido (si otro ya la tomó, no se fuerza: devuelve false).
create or replace function public.reserva_en_revision(p_order_id bigint, p_motivo text)
returns boolean language plpgsql security definer set search_path to 'public' as $$
declare r record; p record;
begin
  perform 1 from public.products
   where id in (select product_id from public.stock_reservations where order_id = p_order_id and estado in ('activa','en_revision'))
   order by id for update;
  for r in select product_id, cantidad from public.stock_reservations
            where order_id = p_order_id and estado in ('activa','en_revision') loop
    select stock into p from public.products where id = r.product_id;
    if p.stock is not null and p.stock - public.stock_reservado_por_otros(r.product_id, p_order_id) < r.cantidad then
      return false;
    end if;
  end loop;
  update public.stock_reservations set estado = 'en_revision', motivo = p_motivo, updated_at = now()
   where order_id = p_order_id and estado in ('activa','en_revision');
  return found;
end $$;

-- Reserva desde WhatsApp / venta presencial / Marketplace (sin pedido web), mismas reglas.
create or replace function public.reservar_manual(p_product_id bigint, p_cantidad integer, p_canal text,
                                                  p_minutos integer, p_responsable text, p_motivo text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_id bigint; v_hasta timestamptz;
begin
  if p_minutos is null or p_minutos < 1 or p_minutos > 10080 then raise exception 'minutos fuera de rango'; end if;
  if coalesce(trim(p_responsable), '') = '' then raise exception 'falta responsable'; end if;
  perform 1 from public.products where id = p_product_id for update;
  if not found then raise exception 'producto % no existe', p_product_id; end if;
  if public.stock_disponible(p_product_id) < p_cantidad then
    return jsonb_build_object('ok', false, 'motivo', 'sin_disponibilidad');
  end if;
  v_hasta := now() + make_interval(mins => p_minutos);
  insert into public.stock_reservations (product_id, order_id, canal, cantidad, estado, expires_at, creada_por, motivo)
  values (p_product_id, null, p_canal, p_cantidad, 'activa', v_hasta, p_responsable, p_motivo)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'reserva_id', v_id, 'expires_at', v_hasta);
end $$;

-- Solo rotula reservas vencidas cuyo pedido ya terminó o no existe; nunca toca stock.
create or replace function public.marcar_reservas_vencidas()
returns integer language plpgsql security definer set search_path to 'public' as $$
declare n integer;
begin
  update public.stock_reservations s set estado = 'expirada', updated_at = now()
   where s.estado = 'activa' and s.expires_at < now()
     and (s.order_id is null or exists (select 1 from public.orders o where o.id = s.order_id and o.status in ('cancelled','pending')));
  get diagnostics n = row_count;
  return n;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'stock_reservado_por_otros(bigint,bigint)', 'stock_disponible(bigint)',
    'reservar_stock_pedido(bigint,text,integer)', 'descontar_stock_pedido(bigint)',
    'liberar_reserva_pedido(bigint,text,text)', 'reserva_en_revision(bigint,text)', 'reservar_manual(bigint,integer,text,integer,text,text)',
    'marcar_reservas_vencidas()']
  loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
