-- 03-12-2026 · Ventas anotadas por el equipo, clientes y talleres traídos, y venta del mes contra la meta.
-- Por qué: la caja (finance-bot) tiene un solo usuario autorizado y casi ninguna venta guarda quién compró
-- (2 de 89 en noviembre). El plan de comisión pide "venta anotada el mismo día con N° de ficha" y
-- "cliente traído con prueba"; sin esto, todo depende de que Emir anote por Telegram.
-- Flujo: el equipo anota la venta en Hoy → queda como propuesta para Emir (Centro de mando → Aprobaciones)
-- → al aprobar se anota en la caja igual que una venta web (registrar_venta_caja) → como siempre, el trigger
-- de la caja propone marcar la pieza vendida. Nada entra a la caja sin la aprobación de Emir.

-- 1) Clientes y talleres traídos: el primero que anota el teléfono se queda con el cliente.
create table if not exists public.prospectos (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  creado_por uuid not null,
  tipo text not null check (tipo in ('cliente', 'taller')),
  nombre text not null check (char_length(nombre) between 2 and 80),
  telefono text not null check (char_length(regexp_replace(telefono, '\D', '', 'g')) between 8 and 12),
  tel_norm text generated always as (right(regexp_replace(telefono, '\D', '', 'g'), 9)) stored,
  canal text not null check (canal in ('marketplace_propio', 'estado_whatsapp', 'grupos', 'taller_visita', 'taller_telefono', 'otro')),
  nota text check (nota is null or char_length(nota) <= 200)
);
create unique index if not exists prospectos_tel_unico on public.prospectos (tel_norm);
alter table public.prospectos enable row level security;
revoke all on public.prospectos from anon, authenticated;

-- 2) Ventas anotadas por el equipo.
create table if not exists public.ventas_equipo (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  fecha date not null default (now() at time zone 'America/Santiago')::date,
  creado_por uuid not null,
  product_id bigint references public.products(id) on delete set null,
  descripcion text not null check (char_length(descripcion) between 3 and 200),
  monto integer not null check (monto between 500 and 50000000),
  metodo text not null check (metodo in ('efectivo', 'transferencia', 'mercadopago')),
  origen text not null check (origen in ('local', 'whatsapp', 'web', 'mercadolibre', 'grupos', 'marketplace_propio', 'estado_whatsapp', 'taller', 'otro')),
  cliente_nombre text check (cliente_nombre is null or char_length(cliente_nombre) <= 80),
  cliente_telefono text check (cliente_telefono is null or char_length(regexp_replace(cliente_telefono, '\D', '', 'g')) between 8 and 12),
  tel_norm text generated always as (nullif(right(regexp_replace(coalesce(cliente_telefono, ''), '\D', '', 'g'), 9), '')) stored,
  prospecto_id bigint references public.prospectos(id) on delete set null,
  traido_por uuid,
  tarea_id bigint,
  finance_tx bigint,
  estado text not null default 'propuesta' check (estado in ('propuesta', 'en_caja', 'ya_estaba'))
);
create index if not exists ventas_equipo_fecha on public.ventas_equipo (fecha);
create index if not exists ventas_equipo_tel on public.ventas_equipo (tel_norm);
alter table public.ventas_equipo enable row level security;
revoke all on public.ventas_equipo from anon, authenticated;

-- 3) Ajustes (los decide Emir; se cambian en crm_settings).
insert into public.crm_settings (key, value, description) values
  ('meta_venta_mes', to_jsonb(13000000), 'Meta de venta del mes anotada en caja (plan de diciembre). La decide Emir.'),
  ('ventas_visibles_equipo', to_jsonb(true), 'Si es false, la venta del mes en Hoy la ve solo el administrador.')
on conflict (key) do nothing;

-- 4) Nombre corto de alguien del equipo.
create or replace function public.staff_nombre(p uuid) returns text
language sql stable security definer set search_path to 'public' as $$
  select coalesce(
    (select nullif(trim(nombre), '') from empleados where user_id = p),
    case when exists (select 1 from admins where user_id = p) then 'Emir' end,
    (select nullif(trim(full_name), '') from crm_staff where user_id = p and full_name not like '%@%'),
    'Equipo');
$$;

-- 5) Anotar un cliente o taller traído (prueba con la hora del sistema).
create or replace function public.prospecto_anotar(p_tipo text, p_nombre text, p_telefono text, p_canal text, p_nota text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare tn text := right(regexp_replace(coalesce(p_telefono, ''), '\D', '', 'g'), 9); x prospectos; nid bigint;
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  if char_length(tn) < 8 then raise exception 'Falta el teléfono (con él se prueba que el cliente es tuyo)'; end if;
  select * into x from prospectos where tel_norm = tn;
  if x.id is not null then
    raise exception 'Ese teléfono ya lo anotó % el %', public.staff_nombre(x.creado_por), to_char(x.created_at at time zone 'America/Santiago', 'DD-MM HH24:MI');
  end if;
  insert into prospectos (creado_por, tipo, nombre, telefono, canal, nota)
  values (auth.uid(), p_tipo, trim(p_nombre), trim(p_telefono), p_canal, nullif(trim(p_nota), ''))
  returning id into nid;
  return jsonb_build_object('id', nid);
end $$;

create or replace function public.prospectos_lista(p_dias integer default 30) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', x.id, 'fecha', x.created_at, 'tipo', x.tipo, 'nombre', x.nombre, 'telefono', x.telefono, 'canal', x.canal, 'nota', x.nota,
      'quien', public.staff_nombre(x.creado_por), 'mio', x.creado_por = auth.uid(),
      'compras', (select count(*) from ventas_equipo v where v.prospecto_id = x.id),
      'total', (select coalesce(sum(v.monto), 0) from ventas_equipo v where v.prospecto_id = x.id)) order by x.created_at desc)
    from prospectos x where x.created_at > now() - make_interval(days => greatest(p_dias, 1))), '[]'::jsonb);
end $$;

-- 6) Anotar una venta: queda como propuesta para Emir.
create or replace function public.venta_equipo_anotar(p_product_id bigint, p_descripcion text, p_monto integer, p_metodo text, p_origen text,
  p_cliente_nombre text default null, p_cliente_telefono text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare pr products; pros prospectos; v ventas_equipo; tn text; d text; cuenta text; tid bigint; txid bigint; quien text;
  hoy date := (now() at time zone 'America/Santiago')::date;
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  if p_product_id is not null then
    select * into pr from products where id = p_product_id and deleted_at is null;
    if pr.id is null then raise exception 'No encontré esa pieza'; end if;
    d := concat_ws(' · ', trim(concat_ws(' ', pr.sku, pr.name)), nullif(trim(p_descripcion), ''));
  else
    d := nullif(trim(p_descripcion), '');
  end if;
  d := left(d, 200);
  if d is null or char_length(d) < 3 then raise exception 'Escribe qué se vendió o elige la pieza'; end if;
  if p_monto is null or p_monto < 500 then raise exception 'Falta el monto'; end if;
  if exists (select 1 from ventas_equipo where fecha = hoy and monto = p_monto and product_id is not distinct from p_product_id
             and created_at > now() - interval '15 minutes') then
    raise exception 'Esa venta ya está anotada (misma pieza y monto hace menos de 15 minutos)';
  end if;
  tn := nullif(right(regexp_replace(coalesce(p_cliente_telefono, ''), '\D', '', 'g'), 9), '');
  if tn is not null then
    -- Cliente traído: alguien del equipo anotó ese teléfono ANTES (cliente: 30 días; taller: 90 días).
    select * into pros from prospectos x where x.tel_norm = tn
      and x.created_at > now() - case when x.tipo = 'taller' then interval '90 days' else interval '30 days' end;
  end if;
  insert into ventas_equipo (creado_por, product_id, descripcion, monto, metodo, origen, cliente_nombre, cliente_telefono, prospecto_id, traido_por)
  values (auth.uid(), p_product_id, d, p_monto, p_metodo, p_origen, nullif(trim(p_cliente_nombre), ''), nullif(trim(p_cliente_telefono), ''), pros.id, pros.creado_por)
  returning * into v;

  -- ¿Emir ya la anotó por Telegram hoy con el mismo monto? Entonces solo se liga (sin propuesta, sin doble registro).
  select t.id into txid from finance.transactions t join finance.postings p on p.transaction_id = t.id join finance.accounts a on a.id = p.account_id
   where t.op_type in ('venta', 'venta_credito') and a.type = 'income' and -p.amount = p_monto and t.occurred_on = hoy
     and not exists (select 1 from finance.transactions r where r.reverses_id = t.id)
     and not exists (select 1 from ventas_equipo x where x.finance_tx = t.id)
   order by t.id limit 1;
  if txid is not null then
    update ventas_equipo set estado = 'ya_estaba', finance_tx = txid where id = v.id;
    return jsonb_build_object('id', v.id, 'estado', 'ya_estaba', 'traido_por', case when pros.id is not null then public.staff_nombre(pros.creado_por) end);
  end if;

  cuenta := case p_metodo when 'efectivo' then 'DES-CAJA' when 'mercadopago' then 'DES-MP' else 'DES-BANCO' end;
  quien := public.staff_nombre(auth.uid());
  insert into agente_tareas (agente, accion, entidad_tipo, entidad_id, requiere_aprobacion, estado_aprobacion, salida, propuesta)
  values ('finanzas', 'registrar_venta_caja', 'venta_equipo', v.id::text, true, 'pendiente',
          jsonb_build_object('venta_equipo_id', v.id, 'total', p_monto, 'metodo', p_metodo, 'cuenta', cuenta, 'fecha', hoy,
                             'descripcion', left('Venta ' || d, 180), 'product_id', p_product_id, 'anotada_por', quien),
          quien || ' anotó una venta: "' || d || '" · ' || fmt_clp(p_monto) || ' · ' || p_metodo
          || coalesce(' · cliente ' || v.cliente_nombre, '')
          || '. Al aprobar se anota en la caja (' || cuenta || ') contra Ventas de repuestos y se propone marcar la pieza vendida.'
          || case when p_metodo <> 'efectivo' then ' Apruébala solo si viste el comprobante.' else '' end
          || ' Si ya la anotaste por Telegram, recházala.')
  returning id into tid;
  update ventas_equipo set tarea_id = tid where id = v.id;
  perform notificar('🧾 Venta anotada por ' || quien, left(d, 70) || ' · ' || fmt_clp(p_monto) || '. ¿La paso a la caja?',
                    '/admin/equipo-ia.html#aprobaciones', 'venta_equipo:' || v.id);
  return jsonb_build_object('id', v.id, 'estado', 'propuesta', 'traido_por', case when pros.id is not null then public.staff_nombre(pros.creado_por) end);
end $$;

create or replace function public.ventas_equipo_lista(p_dias integer default 7) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', v.id, 'fecha', v.created_at, 'descripcion', v.descripcion, 'monto', v.monto, 'metodo', v.metodo, 'origen', v.origen,
      'cliente', v.cliente_nombre, 'quien', public.staff_nombre(v.creado_por),
      'traido_por', case when v.traido_por is not null then public.staff_nombre(v.traido_por) end,
      'estado', case when v.estado = 'ya_estaba' then 'ya estaba en caja'
                     when v.finance_tx is not null then 'en caja'
                     when t.estado_aprobacion = 'rechazada' then 'rechazada'
                     else 'esperando a Emir' end) order by v.created_at desc)
    from (select * from ventas_equipo where created_at > now() - make_interval(days => greatest(p_dias, 1)) order by created_at desc limit 60) v
    left join agente_tareas t on t.id = v.tarea_id), '[]'::jsonb);
end $$;

-- 7) Venta del mes contra la meta (fuente: la caja; lo anotado por el equipo cuenta cuando Emir lo aprueba).
create or replace function public.ventas_resumen() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare hoy date := (now() at time zone 'America/Santiago')::date; ini date; fin date; meta numeric; vis boolean;
  mes_t numeric; mes_n int; hoy_t numeric; hoy_n int; ayer_t numeric; ayer_n int; dias int; pend_n int; pend_t numeric; trai_n int; trai_t numeric;
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  vis := coalesce((select (value #>> '{}')::boolean from crm_settings where key = 'ventas_visibles_equipo'), true);
  if not vis and not public.is_admin() then return jsonb_build_object('oculto', true); end if;
  ini := date_trunc('month', hoy)::date; fin := (date_trunc('month', hoy) + interval '1 month')::date;
  meta := coalesce((select (value #>> '{}')::numeric from crm_settings where key = 'meta_venta_mes'), 13000000);
  with v as (
    select t.id, t.occurred_on d, sum(p.amount) m
      from finance.transactions t join finance.postings p on p.transaction_id = t.id join finance.accounts a on a.id = p.account_id
     where t.op_type in ('venta', 'venta_credito') and a.is_money and p.amount > 0
       and t.occurred_on >= least(ini, hoy - 1) and t.occurred_on <= hoy
       and not exists (select 1 from finance.transactions r where r.reverses_id = t.id)
     group by 1, 2)
  select coalesce(sum(m) filter (where d >= ini), 0), count(*) filter (where d >= ini),
         coalesce(sum(m) filter (where d = hoy), 0), count(*) filter (where d = hoy),
         coalesce(sum(m) filter (where d = hoy - 1), 0), count(*) filter (where d = hoy - 1)
    into mes_t, mes_n, hoy_t, hoy_n, ayer_t, ayer_n from v;
  select count(*) into dias from generate_series(hoy, fin - 1, interval '1 day') g where extract(isodow from g) < 7;
  select count(*), coalesce(sum(x.monto), 0) into pend_n, pend_t from ventas_equipo x join agente_tareas t on t.id = x.tarea_id
   where x.finance_tx is null and t.estado_aprobacion = 'pendiente';
  select count(*), coalesce(sum(x.monto), 0) into trai_n, trai_t from ventas_equipo x
   where x.traido_por is not null and x.fecha >= ini and (x.finance_tx is not null);
  return jsonb_build_object('mes', to_char(hoy, 'MM-YYYY'), 'mes_total', mes_t, 'mes_n', mes_n, 'hoy_total', hoy_t, 'hoy_n', hoy_n,
    'ayer_total', ayer_t, 'ayer_n', ayer_n, 'meta', meta, 'falta', greatest(meta - mes_t, 0), 'dias_restantes', dias,
    'por_dia', case when dias > 0 then ceil(greatest(meta - mes_t, 0) / dias) else 0 end,
    'pendientes_n', pend_n, 'pendientes_total', pend_t, 'traidas_n', trai_n, 'traidas_total', trai_t);
end $$;

-- 8) Al aprobar la propuesta, se anota en la caja (misma rama que el pedido web) y se liga la venta del equipo.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.agente_tareas_ejecutar'::regproc);
  if position('venta_equipo' in d) > 0 then return; end if;
  if position('new.accion = ''registrar_venta_caja'' and new.entidad_tipo = ''order'' then' in d) = 0
     or position('new.salida := new.salida || jsonb_build_object(''finance_tx'', txid);' in d) = 0 then
    raise exception 'agente_tareas_ejecutar cambió: revisar antes de aplicar';
  end if;
  d := replace(d, 'new.accion = ''registrar_venta_caja'' and new.entidad_tipo = ''order'' then',
                  'new.accion = ''registrar_venta_caja'' and new.entidad_tipo in (''order'', ''venta_equipo'') then');
  d := replace(d, 'new.salida := new.salida || jsonb_build_object(''finance_tx'', txid);',
                  'new.salida := new.salida || jsonb_build_object(''finance_tx'', txid);
      if new.entidad_tipo = ''venta_equipo'' then update ventas_equipo set estado = ''en_caja'', finance_tx = txid where id = new.entidad_id::bigint; end if;');
  execute d;
end $$;

-- 9) Permisos: solo usuarios con sesión (y cada función verifica is_staff); nadie anónimo.
do $$
declare r record;
begin
  for r in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('prospecto_anotar', 'prospectos_lista', 'venta_equipo_anotar', 'ventas_equipo_lista', 'ventas_resumen') loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated, service_role', r.sig);
  end loop;
  -- staff_nombre es interna (la llaman las funciones de arriba).
  revoke execute on function public.staff_nombre(uuid) from public, anon, authenticated;
  grant execute on function public.staff_nombre(uuid) to service_role;
end $$;
