-- Centro de garantías y devoluciones (fase 2: mínimo funcional).
-- PREPARADA, NO APLICADA. Aplicar en producción requiere aprobación explícita de Emir (nivel B).
--
-- Principios:
--  * Tablas mínimas y nuevas; no modifica orders, products, customers ni pagos.
--  * Sin archivos en Storage en esta fase (cuota de Supabase excedida): las evidencias se registran
--    como referencia (ej. "foto enviada por WhatsApp el 10-dic") y no se suben.
--  * El cliente no necesita cuenta: crea la solicitud con una RPC pública que devuelve un folio y un
--    código secreto; solo se guarda el hash del código.
--  * El historial es de solo agregado: no se editan ni borran eventos.
--  * Ninguna función ejecuta pagos, reembolsos, cambios de stock ni mensajes.
--  * Los plazos legales se calculan al crear la solicitud y los estados internos no los cambian.
--  * Las decisiones (aprobar, rechazar, autorizar) exigen una sesión humana de administrador
--    (auth.uid() no nulo, que esté en admins) y un motivo escrito. service_role no decide.

begin;

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- folios GAR-AAAA-NNNN
create table if not exists public.garantia_folios (
  anio int primary key,
  ultimo int not null default 0
);
alter table public.garantia_folios enable row level security;
revoke all on public.garantia_folios from anon, authenticated;

create or replace function public.garantia_siguiente_folio()
returns text language plpgsql security definer set search_path = public as $$
declare a int := extract(year from (now() at time zone 'America/Santiago'))::int; n int;
begin
  insert into garantia_folios(anio, ultimo) values (a, 1)
  on conflict (anio) do update set ultimo = garantia_folios.ultimo + 1
  returning ultimo into n;
  return 'GAR-' || a || '-' || lpad(n::text, 4, '0');
end $$;
revoke all on function public.garantia_siguiente_folio() from public, anon, authenticated;

-- ---------------------------------------------------------------- solicitudes
create table if not exists public.garantia_solicitudes (
  id bigserial primary key,
  folio text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  canal text not null default 'web' check (canal in
    ('web','whatsapp','mercadolibre','marketplace','local','transferencia','webpay','mercadopago','telefono','otro')),
  creada_por uuid,                     -- null = el propio cliente desde el formulario público
  -- cliente (datos mínimos)
  cliente_nombre text not null check (length(cliente_nombre) between 2 and 120),
  cliente_telefono text check (cliente_telefono is null or length(cliente_telefono) between 8 and 20),
  cliente_email text check (cliente_email is null or length(cliente_email) <= 160),
  -- qué compró (nada de esto es obligatorio para el cliente)
  numero_orden_declarado text check (numero_orden_declarado is null or length(numero_orden_declarado) <= 40),
  order_id bigint references public.orders(id),    -- vínculo verificado por un administrador
  product_id bigint references public.products(id),
  pieza_descripcion text check (pieza_descripcion is null or length(pieza_descripcion) <= 300),
  vehiculo text check (vehiculo is null or length(vehiculo) <= 120),
  fecha_compra date,
  fecha_recepcion date,                -- cuando el cliente recibió la pieza (base de plazos)
  -- qué pide
  motivo text not null check (motivo in
    ('no_funciona','no_compatible','distinto_a_lo_informado','retracto','cambio_voluntario','llego_danado','otro')),
  descripcion text not null check (length(descripcion) between 5 and 2000),
  preferencia text check (preferencia in ('cambio','reparacion','devolucion_dinero','no_sabe')),
  -- clasificación (la hace un administrador; nunca automática)
  tipo_derecho text not null default 'por_determinar' check (tipo_derecho in
    ('por_determinar','garantia_legal','garantia_voluntaria','garantia_particular','retracto',
     'cambio_voluntario','error_del_vendedor','no_aplica')),
  condicion_al_comprar text not null default 'no_informada'
    check (condicion_al_comprar in ('no_informada','nuevo','usado','reacondicionado')),
  garantia_texto_al_comprar text,      -- copia del texto de garantía vigente en la ficha al comprar
  confirmacion_escrita_enviada boolean, -- null = no verificado (afecta el plazo de retracto)
  -- plazos legales: se fijan una vez y no dependen del estado interno
  retracto_hasta date,
  garantia_legal_hasta date,
  -- estado
  estado text not null default 'recibida' check (estado in (
    'recibida','pendiente_antecedentes','en_evaluacion','pendiente_recepcion_fisica','repuesto_recibido',
    'en_diagnostico','pendiente_decision','garantia_aprobada','cambio_autorizado','reparacion_autorizada',
    'devolucion_autorizada','reembolso_pendiente','rechazada_con_fundamento','en_revision','cerrada')),
  -- control financiero (solo registro; nada ejecuta pagos)
  precio_venta numeric(12,0) check (precio_venta is null or precio_venta >= 0),
  costo_pieza numeric(12,0) check (costo_pieza is null or costo_pieza >= 0),
  costos_caso numeric(12,0) not null default 0 check (costos_caso >= 0),
  reembolso_propuesto numeric(12,0) check (reembolso_propuesto is null or reembolso_propuesto >= 0),
  reembolso_autorizado numeric(12,0) check (reembolso_autorizado is null or reembolso_autorizado >= 0),
  reembolso_autorizado_por uuid,
  reembolso_autorizado_at timestamptz,
  reembolso_pagado numeric(12,0) check (reembolso_pagado is null or reembolso_pagado >= 0),
  reembolso_pagado_registrado_por uuid,
  reembolso_pagado_at timestamptz,
  reembolso_medio text check (reembolso_medio is null or length(reembolso_medio) <= 80),
  -- pieza devuelta: nunca vuelve sola al inventario vendible
  pieza_devuelta_recibida_at timestamptz,
  pieza_devuelta_estado text check (pieza_devuelta_estado is null or length(pieza_devuelta_estado) <= 500),
  -- seguimiento del cliente
  codigo_hash text not null,           -- sha256 del código secreto entregado al cliente
  idem_key text unique,                -- idempotencia del envío público
  constraint contacto_minimo check (cliente_telefono is not null or cliente_email is not null)
);
create index if not exists garantia_solicitudes_estado_idx on public.garantia_solicitudes(estado);
create index if not exists garantia_solicitudes_tel_idx on public.garantia_solicitudes(cliente_telefono, created_at);

-- ---------------------------------------------------------------- historial (solo agregado)
create table if not exists public.garantia_eventos (
  id bigserial primary key,
  solicitud_id bigint not null references public.garantia_solicitudes(id),
  created_at timestamptz not null default now(),
  actor uuid,                          -- null = cliente o sistema
  actor_tipo text not null check (actor_tipo in ('cliente','administrador','sistema')),
  tipo text not null check (tipo in ('creacion','cambio_estado','nota_interna','mensaje_cliente',
                                     'evidencia','reembolso','vinculo','correccion')),
  estado_anterior text,
  estado_nuevo text,
  detalle text not null check (length(detalle) between 1 and 2000),
  visible_cliente boolean not null default false
);
create index if not exists garantia_eventos_sol_idx on public.garantia_eventos(solicitud_id, created_at);

-- ---------------------------------------------------------------- evidencias (referencias, sin archivos)
create table if not exists public.garantia_evidencias (
  id bigserial primary key,
  solicitud_id bigint not null references public.garantia_solicitudes(id),
  created_at timestamptz not null default now(),
  registrada_por uuid,
  tipo text not null check (tipo in ('foto','video','boleta_factura','informe_taller','chat','otro')),
  origen text not null check (length(origen) between 2 and 300),  -- ej. "WhatsApp 10-dic 15:02"
  descripcion text check (descripcion is null or length(descripcion) <= 1000),
  anulada boolean not null default false,
  anulada_motivo text
);

-- ---------------------------------------------------------------- políticas versionadas
create table if not exists public.garantia_politicas (
  id bigserial primary key,
  version int not null unique,
  created_at timestamptz not null default now(),
  creada_por uuid,
  estado text not null default 'borrador' check (estado in
    ('borrador','pendiente_revision','aprobada','publicada','historica')),
  resumen_cambios text not null check (length(resumen_cambios) between 5 and 2000),
  contenido text not null check (length(contenido) between 20 and 100000),
  aprobada_por uuid,
  aprobada_at timestamptz,
  publicada_at timestamptz
);
create unique index if not exists garantia_politicas_una_publicada
  on public.garantia_politicas((true)) where estado = 'publicada';

-- ---------------------------------------------------------------- protección
create or replace function public.garantia_es_admin_humano()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (select 1 from admins where user_id = auth.uid())
$$;
revoke all on function public.garantia_es_admin_humano() from public, anon;
grant execute on function public.garantia_es_admin_humano() to authenticated;

create or replace function public.garantia_eventos_inmutables()
returns trigger language plpgsql as $$
begin
  raise exception 'El historial de garantías es de solo agregado (no se edita ni se borra)';
end $$;
drop trigger if exists garantia_eventos_inmutables on public.garantia_eventos;
create trigger garantia_eventos_inmutables before update or delete on public.garantia_eventos
  for each row execute function public.garantia_eventos_inmutables();

create or replace function public.garantia_evidencias_guardia()
returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Las evidencias no se borran; se anulan con motivo';
  end if;
  if new.solicitud_id <> old.solicitud_id or new.tipo <> old.tipo or new.origen <> old.origen
     or coalesce(new.descripcion,'') <> coalesce(old.descripcion,'') or old.anulada then
    raise exception 'Una evidencia solo puede anularse (una vez), no modificarse';
  end if;
  if new.anulada and length(coalesce(new.anulada_motivo,'')) < 5 then
    raise exception 'Anular una evidencia exige motivo';
  end if;
  return new;
end $$;
drop trigger if exists garantia_evidencias_guardia on public.garantia_evidencias;
create trigger garantia_evidencias_guardia before update or delete on public.garantia_evidencias
  for each row execute function public.garantia_evidencias_guardia();

-- La fila de solicitud: estado, plazos, reembolsos y código solo cambian por las RPC de abajo.
create or replace function public.garantia_solicitudes_guardia()
returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Las solicitudes de garantía no se borran; se cierran';
  end if;
  if coalesce(current_setting('garantia.via_rpc', true), '') <> 'si' then
    if new.estado is distinct from old.estado
       or new.folio is distinct from old.folio
       or new.codigo_hash is distinct from old.codigo_hash
       or new.retracto_hasta is distinct from old.retracto_hasta
       or new.garantia_legal_hasta is distinct from old.garantia_legal_hasta
       or new.reembolso_autorizado is distinct from old.reembolso_autorizado
       or new.reembolso_autorizado_por is distinct from old.reembolso_autorizado_por
       or new.reembolso_pagado is distinct from old.reembolso_pagado
       or new.reembolso_pagado_registrado_por is distinct from old.reembolso_pagado_registrado_por
       or new.fecha_recepcion is distinct from old.fecha_recepcion
       or new.condicion_al_comprar is distinct from old.condicion_al_comprar
       or new.confirmacion_escrita_enviada is distinct from old.confirmacion_escrita_enviada
       or new.creada_por is distinct from old.creada_por
       or new.idem_key is distinct from old.idem_key
       or new.created_at is distinct from old.created_at then
      raise exception 'Este campo solo cambia mediante su función con registro en el historial';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists garantia_solicitudes_guardia on public.garantia_solicitudes;
create trigger garantia_solicitudes_guardia before update or delete on public.garantia_solicitudes
  for each row execute function public.garantia_solicitudes_guardia();

create or replace function public.garantia_politicas_guardia()
returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.estado <> 'borrador' then raise exception 'Solo se borran borradores'; end if;
    return old;
  end if;
  if coalesce(current_setting('garantia.via_rpc', true), '') <> 'si' then
    if new.estado is distinct from old.estado or new.aprobada_por is distinct from old.aprobada_por
       or new.aprobada_at is distinct from old.aprobada_at or new.publicada_at is distinct from old.publicada_at
       or new.version is distinct from old.version then
      raise exception 'El estado de una política solo cambia mediante su función';
    end if;
    if old.estado <> 'borrador' and (new.contenido is distinct from old.contenido
       or new.resumen_cambios is distinct from old.resumen_cambios) then
      raise exception 'Solo se edita el texto de un borrador; cree una versión nueva';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists garantia_politicas_guardia on public.garantia_politicas;
create trigger garantia_politicas_guardia before update or delete on public.garantia_politicas
  for each row execute function public.garantia_politicas_guardia();

-- ---------------------------------------------------------------- RLS
alter table public.garantia_solicitudes enable row level security;
alter table public.garantia_eventos enable row level security;
alter table public.garantia_evidencias enable row level security;
alter table public.garantia_politicas enable row level security;

revoke all on public.garantia_solicitudes, public.garantia_eventos, public.garantia_evidencias,
              public.garantia_politicas from anon;
revoke all on public.garantia_solicitudes, public.garantia_eventos, public.garantia_evidencias,
              public.garantia_politicas from authenticated;
grant select, update on public.garantia_solicitudes to authenticated;
grant select on public.garantia_eventos to authenticated;
grant select, insert, update on public.garantia_evidencias to authenticated;
grant select, insert, update, delete on public.garantia_politicas to authenticated;
grant usage on sequence public.garantia_evidencias_id_seq, public.garantia_politicas_id_seq to authenticated;

drop policy if exists gs_admin_sel on public.garantia_solicitudes;
create policy gs_admin_sel on public.garantia_solicitudes for select to authenticated using (public.is_admin());
drop policy if exists gs_admin_upd on public.garantia_solicitudes;
create policy gs_admin_upd on public.garantia_solicitudes for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists ge_admin_sel on public.garantia_eventos;
create policy ge_admin_sel on public.garantia_eventos for select to authenticated using (public.is_admin());
drop policy if exists gv_admin_sel on public.garantia_evidencias;
create policy gv_admin_sel on public.garantia_evidencias for select to authenticated using (public.is_admin());
drop policy if exists gv_admin_ins on public.garantia_evidencias;
create policy gv_admin_ins on public.garantia_evidencias for insert to authenticated
  with check (public.is_admin() and registrada_por = auth.uid());
drop policy if exists gv_admin_upd on public.garantia_evidencias;
create policy gv_admin_upd on public.garantia_evidencias for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists gp_admin_sel on public.garantia_politicas;
create policy gp_admin_sel on public.garantia_politicas for select to authenticated using (public.is_admin());
drop policy if exists gp_admin_ins on public.garantia_politicas;
create policy gp_admin_ins on public.garantia_politicas for insert to authenticated
  with check (public.is_admin() and estado = 'borrador' and creada_por = auth.uid()
              and aprobada_por is null and publicada_at is null);
drop policy if exists gp_admin_upd on public.garantia_politicas;
create policy gp_admin_upd on public.garantia_politicas for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists gp_admin_del on public.garantia_politicas;
create policy gp_admin_del on public.garantia_politicas for delete to authenticated using (public.is_admin());

-- ---------------------------------------------------------------- funciones auxiliares
create or replace function public.garantia_plazos(p_recepcion date, p_condicion text, p_confirmacion boolean,
  out retracto_hasta date, out garantia_legal_hasta date)
language sql immutable as $$
  select
    case when p_recepcion is null then null
         when p_confirmacion is false then p_recepcion + 90   -- sin confirmación escrita: art. 3 bis
         else p_recepcion + 10 end,
    case when p_recepcion is not null and p_condicion = 'nuevo'
         then (p_recepcion + interval '6 months')::date end
$$;

-- ---------------------------------------------------------------- código secreto de seguimiento
-- 10 caracteres de un alfabeto sin confusiones (sin 0/O, 1/I/L): ~49 bits.
create or replace function public.garantia_nuevo_codigo()
returns text language plpgsql volatile set search_path = public, extensions as $$
declare alfabeto text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; b bytea := gen_random_bytes(10); c text := ''; i int;
begin
  for i in 0..9 loop c := c || substr(alfabeto, (get_byte(b, i) % 31) + 1, 1); end loop;
  return c;
end $$;
revoke all on function public.garantia_nuevo_codigo() from public, anon, authenticated;

-- ---------------------------------------------------------------- RPC pública: crear solicitud
-- No pide cuenta, no exige fotos ni datos técnicos. Responde igual exista o no la orden declarada
-- (no revela pedidos de terceros). El vínculo con la orden lo verifica un administrador.
create or replace function public.garantia_crear_publica_base(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_nombre text := btrim(coalesce(p->>'nombre',''));
  v_tel text := nullif(regexp_replace(coalesce(p->>'telefono',''), '[^0-9+]', '', 'g'), '');
  v_email text := nullif(lower(btrim(coalesce(p->>'email',''))), '');
  v_motivo text := coalesce(p->>'motivo','otro');
  v_desc text := btrim(coalesce(p->>'descripcion',''));
  v_idem text := nullif(btrim(coalesce(p->>'idem_key','')), '');
  v_rec date;
  v_codigo text;
  v_folio text;
  v_id bigint;
  r record;
begin
  if v_idem is not null and (length(v_idem) < 16 or length(v_idem) > 64) then
    raise exception 'idem_key inválida';
  end if;
  -- reintento del mismo envío: no duplica; no se puede devolver el código (solo hay hash)
  if v_idem is not null then
    select folio into v_folio from garantia_solicitudes where idem_key = v_idem;
    if found then return jsonb_build_object('folio', v_folio, 'duplicado', true); end if;
  end if;
  if length(v_nombre) < 2 or length(v_nombre) > 120 then raise exception 'Indique su nombre'; end if;
  if v_tel is null and v_email is null then raise exception 'Indique un teléfono o un correo'; end if;
  if v_tel is not null and (length(v_tel) < 8 or length(v_tel) > 20) then raise exception 'Teléfono inválido'; end if;
  if v_email is not null and (length(v_email) > 160 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'Correo inválido';
  end if;
  if length(v_desc) < 5 or length(v_desc) > 2000 then raise exception 'Cuéntenos brevemente qué pasó'; end if;
  begin v_rec := nullif(p->>'fecha_recepcion','')::date;
  exception when others then raise exception 'Fecha inválida'; end;
  if v_rec is not null and (v_rec > current_date or v_rec < current_date - 3650) then
    raise exception 'Fecha inválida';
  end if;
  -- anti-abuso: por contacto y global
  if (select count(*) from garantia_solicitudes
       where creada_por is null and created_at > now() - interval '24 hours'
         and ((v_tel is not null and cliente_telefono = v_tel) or (v_email is not null and cliente_email = v_email))) >= 3 then
    raise exception 'Ya recibimos sus solicitudes. Le contactaremos; también puede escribirnos por WhatsApp.';
  end if;
  if (select count(*) from garantia_solicitudes where creada_por is null
       and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'Demasiadas solicitudes en este momento. Intente más tarde o escríbanos por WhatsApp.';
  end if;

  v_codigo := garantia_nuevo_codigo();
  v_folio := garantia_siguiente_folio();
  select * into r from garantia_plazos(v_rec, 'no_informada', null);

  perform set_config('garantia.via_rpc', 'si', true);
  insert into garantia_solicitudes(folio, canal, cliente_nombre, cliente_telefono, cliente_email,
      numero_orden_declarado, pieza_descripcion, vehiculo, fecha_compra, fecha_recepcion, motivo,
      descripcion, preferencia, retracto_hasta, codigo_hash, idem_key)
  values (v_folio, 'web', v_nombre, v_tel, v_email,
      nullif(left(btrim(coalesce(p->>'numero_orden','')), 40), ''),
      nullif(left(btrim(coalesce(p->>'pieza','')), 300), ''),
      nullif(left(btrim(coalesce(p->>'vehiculo','')), 120), ''),
      null, v_rec,
      case when v_motivo in ('no_funciona','no_compatible','distinto_a_lo_informado','retracto',
                             'cambio_voluntario','llego_danado','otro') then v_motivo else 'otro' end,
      v_desc,
      case when p->>'preferencia' in ('cambio','reparacion','devolucion_dinero','no_sabe') then p->>'preferencia' end,
      r.retracto_hasta,
      encode(digest(v_codigo, 'sha256'), 'hex'), v_idem)
  returning id into v_id;
  insert into garantia_eventos(solicitud_id, actor_tipo, tipo, estado_nuevo, detalle, visible_cliente)
  values (v_id, 'cliente', 'creacion', 'recibida', 'Solicitud recibida desde el sitio web', true);
  perform set_config('garantia.via_rpc', '', true);
  return jsonb_build_object('folio', v_folio, 'codigo', v_codigo);
end $$;
revoke all on function public.garantia_crear_publica_base(jsonb) from public, anon, authenticated;

-- Punto de entrada público. Si existe la configuración (fase 3) respeta el interruptor
-- formulario_abierto: así se puede cerrar el formulario sin borrar nada.
create or replace function public.garantia_crear_publica(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare abierto text; msg text;
begin
  if to_regclass('public.garantia_config') is not null then
    execute $q$select valor::text, (select valor #>> '{}' from garantia_config where clave = 'mensaje_cerrado')
               from garantia_config where clave = 'formulario_abierto'$q$ into abierto, msg;
    if coalesce(abierto, 'true') <> 'true' then
      raise exception '%', coalesce(msg, 'Formulario cerrado. Escríbanos por WhatsApp al +56 9 5381 7335.');
    end if;
  end if;
  return garantia_crear_publica_base(p);
end $$;
revoke all on function public.garantia_crear_publica(jsonb) from public;
grant execute on function public.garantia_crear_publica(jsonb) to anon, authenticated;

-- ---------------------------------------------------------------- RPC pública: consultar estado
-- Exige folio + código secreto (el número de orden por sí solo no basta). Solo muestra eventos
-- marcados como visibles para el cliente; nunca notas internas, montos de costo ni márgenes.
create or replace function public.garantia_estado_publico(p_folio text, p_codigo text)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare s garantia_solicitudes;
begin
  select * into s from garantia_solicitudes
   where folio = upper(btrim(coalesce(p_folio,'')))
     and codigo_hash = encode(digest(upper(btrim(coalesce(p_codigo,''))), 'sha256'), 'hex');
  if not found then
    return jsonb_build_object('encontrada', false);
  end if;
  return jsonb_build_object(
    'encontrada', true,
    'folio', s.folio,
    'estado', s.estado,
    'creada', s.created_at,
    'actualizada', s.updated_at,
    'pieza', s.pieza_descripcion,
    'retracto_hasta', s.retracto_hasta,
    'garantia_legal_hasta', s.garantia_legal_hasta,
    'eventos', coalesce((select jsonb_agg(jsonb_build_object('fecha', e.created_at, 'detalle', e.detalle,
                                                             'estado', e.estado_nuevo) order by e.created_at)
                           from garantia_eventos e where e.solicitud_id = s.id and e.visible_cliente), '[]'::jsonb));
end $$;
revoke all on function public.garantia_estado_publico(text, text) from public;
grant execute on function public.garantia_estado_publico(text, text) to anon, authenticated;

-- ---------------------------------------------------------------- RPC admin: solicitud manual
create or replace function public.garantia_crear_admin(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb; v_id bigint; v_codigo text; v_folio text; v_canal text := coalesce(p->>'canal','otro'); r record;
  v_rec date := nullif(p->>'fecha_recepcion','')::date;
  v_cond text := coalesce(nullif(p->>'condicion_al_comprar',''), 'no_informada');
begin
  if not garantia_es_admin_humano() then raise exception 'No autorizado'; end if;
  v_codigo := garantia_nuevo_codigo();
  v_folio := garantia_siguiente_folio();
  select * into r from garantia_plazos(v_rec, v_cond, (p->>'confirmacion_escrita_enviada')::boolean);
  perform set_config('garantia.via_rpc', 'si', true);
  insert into garantia_solicitudes(folio, canal, creada_por, cliente_nombre, cliente_telefono, cliente_email,
      numero_orden_declarado, order_id, product_id, pieza_descripcion, vehiculo, fecha_compra, fecha_recepcion,
      motivo, descripcion, preferencia, condicion_al_comprar, confirmacion_escrita_enviada,
      precio_venta, retracto_hasta, garantia_legal_hasta, codigo_hash)
  values (v_folio, v_canal, auth.uid(), btrim(p->>'nombre'),
      nullif(regexp_replace(coalesce(p->>'telefono',''), '[^0-9+]', '', 'g'), ''),
      nullif(lower(btrim(coalesce(p->>'email',''))), ''),
      nullif(btrim(coalesce(p->>'numero_orden','')), ''),
      nullif(p->>'order_id','')::bigint, nullif(p->>'product_id','')::bigint,
      nullif(btrim(coalesce(p->>'pieza','')), ''), nullif(btrim(coalesce(p->>'vehiculo','')), ''),
      nullif(p->>'fecha_compra','')::date, v_rec,
      coalesce(p->>'motivo','otro'), btrim(p->>'descripcion'), nullif(p->>'preferencia',''),
      v_cond, (p->>'confirmacion_escrita_enviada')::boolean,
      nullif(p->>'precio_venta','')::numeric, r.retracto_hasta, r.garantia_legal_hasta,
      encode(digest(v_codigo, 'sha256'), 'hex'))
  returning id into v_id;
  insert into garantia_eventos(solicitud_id, actor, actor_tipo, tipo, estado_nuevo, detalle, visible_cliente)
  values (v_id, auth.uid(), 'administrador', 'creacion', 'recibida',
          'Solicitud registrada por canal ' || v_canal, true);
  perform set_config('garantia.via_rpc', '', true);
  return jsonb_build_object('id', v_id, 'folio', v_folio, 'codigo', v_codigo);
end $$;
revoke all on function public.garantia_crear_admin(jsonb) from public, anon;
grant execute on function public.garantia_crear_admin(jsonb) to authenticated;

-- ---------------------------------------------------------------- RPC admin: cambio de estado
create or replace function public.garantia_cambiar_estado(p_id bigint, p_estado text, p_motivo text,
                                                          p_mensaje_cliente text default null)
returns void language plpgsql security definer set search_path = public as $$
declare s garantia_solicitudes;
  decisiones text[] := array['garantia_aprobada','cambio_autorizado','reparacion_autorizada',
                             'devolucion_autorizada','rechazada_con_fundamento','reembolso_pendiente'];
begin
  if not garantia_es_admin_humano() then raise exception 'No autorizado'; end if;
  select * into s from garantia_solicitudes where id = p_id for update;
  if not found then raise exception 'Solicitud no existe'; end if;
  if s.estado = p_estado then raise exception 'La solicitud ya está en ese estado'; end if;
  if s.estado = 'cerrada' and p_estado <> 'en_revision' then
    raise exception 'Una solicitud cerrada solo puede reabrirse a «en revisión»';
  end if;
  if length(btrim(coalesce(p_motivo,''))) < 5 then raise exception 'Escriba el motivo del cambio'; end if;
  if p_estado = 'rechazada_con_fundamento' and length(btrim(p_motivo)) < 30 then
    raise exception 'Un rechazo exige un fundamento concreto (al menos 30 caracteres)';
  end if;
  if p_estado = any(decisiones) and s.tipo_derecho = 'por_determinar' then
    raise exception 'Antes de decidir, clasifique el derecho aplicable (garantía legal, voluntaria, retracto…)';
  end if;
  if p_estado = 'reembolso_pendiente' and s.reembolso_propuesto is null then
    raise exception 'Registre primero el monto de reembolso propuesto';
  end if;
  perform set_config('garantia.via_rpc', 'si', true);
  update garantia_solicitudes set estado = p_estado where id = p_id;
  insert into garantia_eventos(solicitud_id, actor, actor_tipo, tipo, estado_anterior, estado_nuevo, detalle, visible_cliente)
  values (p_id, auth.uid(), 'administrador', 'cambio_estado', s.estado, p_estado, btrim(p_motivo), false);
  if length(btrim(coalesce(p_mensaje_cliente,''))) > 0 then
    insert into garantia_eventos(solicitud_id, actor, actor_tipo, tipo, estado_nuevo, detalle, visible_cliente)
    values (p_id, auth.uid(), 'administrador', 'mensaje_cliente', p_estado, left(btrim(p_mensaje_cliente), 2000), true);
  end if;
  perform set_config('garantia.via_rpc', '', true);
end $$;
revoke all on function public.garantia_cambiar_estado(bigint, text, text, text) from public, anon;
grant execute on function public.garantia_cambiar_estado(bigint, text, text, text) to authenticated;

-- ---------------------------------------------------------------- RPC admin: nota
create or replace function public.garantia_agregar_nota(p_id bigint, p_texto text, p_visible_cliente boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not garantia_es_admin_humano() then raise exception 'No autorizado'; end if;
  if not exists (select 1 from garantia_solicitudes where id = p_id) then raise exception 'Solicitud no existe'; end if;
  insert into garantia_eventos(solicitud_id, actor, actor_tipo, tipo, detalle, visible_cliente)
  values (p_id, auth.uid(), 'administrador',
          case when p_visible_cliente then 'mensaje_cliente' else 'nota_interna' end,
          left(btrim(p_texto), 2000), coalesce(p_visible_cliente, false));
end $$;
revoke all on function public.garantia_agregar_nota(bigint, text, boolean) from public, anon;
grant execute on function public.garantia_agregar_nota(bigint, text, boolean) to authenticated;

-- ---------------------------------------------------------------- RPC admin: datos de la compra y plazos
-- Corregir la fecha de recepción, la condición o la confirmación escrita recalcula los plazos legales
-- y queda en el historial. Cambiar el estado interno nunca los toca.
create or replace function public.garantia_fijar_compra(p_id bigint, p_fecha_recepcion date, p_condicion text,
                                                        p_confirmacion boolean, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare s garantia_solicitudes; r record;
begin
  if not garantia_es_admin_humano() then raise exception 'No autorizado'; end if;
  if length(btrim(coalesce(p_motivo,''))) < 5 then raise exception 'Escriba de dónde sale el dato'; end if;
  if p_condicion not in ('no_informada','nuevo','usado','reacondicionado') then raise exception 'Condición inválida'; end if;
  select * into s from garantia_solicitudes where id = p_id for update;
  if not found then raise exception 'Solicitud no existe'; end if;
  select * into r from garantia_plazos(p_fecha_recepcion, p_condicion, p_confirmacion);
  perform set_config('garantia.via_rpc', 'si', true);
  update garantia_solicitudes set fecha_recepcion = p_fecha_recepcion, condicion_al_comprar = p_condicion,
         confirmacion_escrita_enviada = p_confirmacion, retracto_hasta = r.retracto_hasta,
         garantia_legal_hasta = r.garantia_legal_hasta where id = p_id;
  insert into garantia_eventos(solicitud_id, actor, actor_tipo, tipo, detalle, visible_cliente)
  values (p_id, auth.uid(), 'administrador', 'correccion',
          format('Recepción %s, condición %s, confirmación escrita %s (antes: %s, %s, %s). Fuente: %s',
                 coalesce(p_fecha_recepcion::text,'—'), p_condicion, coalesce(p_confirmacion::text,'sin verificar'),
                 coalesce(s.fecha_recepcion::text,'—'), s.condicion_al_comprar,
                 coalesce(s.confirmacion_escrita_enviada::text,'sin verificar'), btrim(p_motivo)), false);
  perform set_config('garantia.via_rpc', '', true);
end $$;
revoke all on function public.garantia_fijar_compra(bigint, date, text, boolean, text) from public, anon;
grant execute on function public.garantia_fijar_compra(bigint, date, text, boolean, text) to authenticated;

-- ---------------------------------------------------------------- RPC admin: reembolso (solo registro)
-- Autorizar = decisión humana registrada. Registrar pagado = anotar un pago que Emir hizo por fuera.
-- Ninguna de las dos mueve dinero. No se puede autorizar ni registrar dos veces.
create or replace function public.garantia_reembolso(p_id bigint, p_accion text, p_monto numeric,
                                                     p_detalle text, p_medio text default null)
returns void language plpgsql security definer set search_path = public as $$
declare s garantia_solicitudes;
begin
  if not garantia_es_admin_humano() then raise exception 'No autorizado'; end if;
  select * into s from garantia_solicitudes where id = p_id for update;
  if not found then raise exception 'Solicitud no existe'; end if;
  if p_monto is null or p_monto <= 0 then raise exception 'Monto inválido'; end if;
  if length(btrim(coalesce(p_detalle,''))) < 5 then raise exception 'Escriba el detalle'; end if;
  if s.precio_venta is not null and p_monto > s.precio_venta + s.costos_caso then
    raise exception 'El monto supera lo pagado por la pieza más los costos registrados del caso';
  end if;
  perform set_config('garantia.via_rpc', 'si', true);
  if p_accion = 'autorizar' then
    if s.reembolso_autorizado is not null then raise exception 'El reembolso ya fue autorizado'; end if;
    update garantia_solicitudes set reembolso_autorizado = p_monto, reembolso_autorizado_por = auth.uid(),
           reembolso_autorizado_at = now() where id = p_id;
  elsif p_accion = 'registrar_pagado' then
    if s.reembolso_autorizado is null then raise exception 'Primero debe autorizarse el reembolso'; end if;
    if s.reembolso_pagado is not null then raise exception 'Este reembolso ya está registrado como pagado'; end if;
    if p_monto > s.reembolso_autorizado then raise exception 'El pago no puede superar lo autorizado'; end if;
    update garantia_solicitudes set reembolso_pagado = p_monto, reembolso_pagado_registrado_por = auth.uid(),
           reembolso_pagado_at = now(), reembolso_medio = left(p_medio, 80) where id = p_id;
  else
    raise exception 'Acción inválida';
  end if;
  insert into garantia_eventos(solicitud_id, actor, actor_tipo, tipo, detalle, visible_cliente)
  values (p_id, auth.uid(), 'administrador', 'reembolso',
          p_accion || ' $' || p_monto::bigint || ': ' || btrim(p_detalle), false);
  perform set_config('garantia.via_rpc', '', true);
end $$;
revoke all on function public.garantia_reembolso(bigint, text, numeric, text, text) from public, anon;
grant execute on function public.garantia_reembolso(bigint, text, numeric, text, text) to authenticated;

-- ---------------------------------------------------------------- RPC admin: políticas
-- Aprobar exige escribir la frase exacta «APRUEBO VERSION N» desde una sesión humana de admin.
create or replace function public.garantia_politica_mover(p_id bigint, p_estado text, p_confirmacion text default null)
returns void language plpgsql security definer set search_path = public as $$
declare pol garantia_politicas;
begin
  if not garantia_es_admin_humano() then raise exception 'No autorizado'; end if;
  select * into pol from garantia_politicas where id = p_id for update;
  if not found then raise exception 'Versión no existe'; end if;
  perform set_config('garantia.via_rpc', 'si', true);
  if p_estado = 'pendiente_revision' and pol.estado = 'borrador' then
    update garantia_politicas set estado = 'pendiente_revision' where id = p_id;
  elsif p_estado = 'borrador' and pol.estado = 'pendiente_revision' then
    update garantia_politicas set estado = 'borrador' where id = p_id;
  elsif p_estado = 'aprobada' and pol.estado = 'pendiente_revision' then
    if coalesce(p_confirmacion,'') <> 'APRUEBO VERSION ' || pol.version then
      raise exception 'Para aprobar escriba exactamente: APRUEBO VERSION %', pol.version;
    end if;
    update garantia_politicas set estado = 'aprobada', aprobada_por = auth.uid(), aprobada_at = now() where id = p_id;
  elsif p_estado = 'publicada' and pol.estado = 'aprobada' then
    update garantia_politicas set estado = 'historica' where estado = 'publicada';
    update garantia_politicas set estado = 'publicada', publicada_at = now() where id = p_id;
  else
    raise exception 'Transición no permitida: % → %', pol.estado, p_estado;
  end if;
  perform set_config('garantia.via_rpc', '', true);
end $$;
revoke all on function public.garantia_politica_mover(bigint, text, text) from public, anon;
grant execute on function public.garantia_politica_mover(bigint, text, text) to authenticated;

commit;

-- Reversión: supabase/rollback/20261210_garantias_postventa_rollback.sql (solo con aprobación).
