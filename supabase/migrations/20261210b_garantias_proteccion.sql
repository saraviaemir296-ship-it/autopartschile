-- Centro de garantías, fase 3: protección. PREPARADA, NO APLICADA (nivel B).
-- Requiere 20261210_garantias_postventa.sql. Agrega:
--  * Configuración: formulario abierto o cerrado (rollback no destructivo), MFA reciente para decisiones
--    y datos del vendedor para certificados.
--  * Matriz de responsabilidad A–L, que la registra una persona (nunca automática).
--  * Diagnósticos técnicos por categoría y actas de recepción, ambos de solo agregado.
--  * Reclamos SERNAC.
--  * Alertas de posible fraude: verificables y no concluyentes; no deciden nada.
--  * Lectura de la venta con su instantánea contractual (order_items.metadata.instantanea).
--  * Exportación íntegra del expediente.
-- Todo sigue sin mover dinero, stock ni pedidos.

begin;

-- ---------------------------------------------------------------- configuración
create table if not exists public.garantia_config (
  clave text primary key,
  valor jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.garantia_config enable row level security;
revoke all on public.garantia_config from anon, authenticated;
grant select on public.garantia_config to authenticated;
drop policy if exists gc_admin_sel on public.garantia_config;
create policy gc_admin_sel on public.garantia_config for select to authenticated using (public.is_admin());

insert into public.garantia_config(clave, valor) values
  ('formulario_abierto', 'true'),
  ('exigir_mfa_reciente', 'false'),          -- activar cuando Emir tenga MFA (TOTP) configurado en Supabase Auth
  ('mfa_ventana_segundos', '600'),
  ('vendedor_razon_social', '""'),           -- lo completa Emir; sin esto el certificado sale como BORRADOR
  ('vendedor_rut', '""'),
  ('mensaje_cerrado', '"El formulario está temporalmente cerrado. Escríbanos por WhatsApp al +56 9 5381 7335 o visítenos en Av. Lo Blanco 1072, La Pintana."')
on conflict (clave) do nothing;

create or replace function public.garantia_cfg(p_clave text)
returns jsonb language sql stable security definer set search_path = public as $$
  select valor from garantia_config where clave = p_clave
$$;
revoke all on function public.garantia_cfg(text) from public, anon, authenticated;

-- ---------------------------------------------------------------- verificación de decisión humana
-- Una sesión de admin por sí sola no prueba que decidió Emir. Con exigir_mfa_reciente=true la decisión
-- exige que la sesión haya verificado un segundo factor (aal2) hace menos de mfa_ventana_segundos:
-- Emir escribe el código de su app autenticadora justo antes de decidir. Un agente que solo tiene la
-- sesión abierta no puede generar ese código.
create or replace function public.garantia_exigir_decision_humana()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare j jsonb := coalesce(auth.jwt(), '{}'::jsonb); ventana int; reciente boolean;
begin
  if not garantia_es_admin_humano() then raise exception 'No autorizado'; end if;
  if coalesce((garantia_cfg('exigir_mfa_reciente'))::text, 'false') = 'true' then
    ventana := coalesce((garantia_cfg('mfa_ventana_segundos'))::text::int, 600);
    select exists (select 1 from jsonb_array_elements(coalesce(j->'amr','[]'::jsonb)) a
                    where a->>'method' in ('totp','phone','webauthn')
                      and (a->>'timestamp')::bigint >= extract(epoch from now())::bigint - ventana)
      into reciente;
    if coalesce(j->>'aal','') <> 'aal2' or not reciente then
      raise exception 'Esta decisión exige verificar su código de seguridad (MFA) en los últimos % minutos', ventana / 60;
    end if;
  end if;
  return jsonb_build_object('usuario', auth.uid(), 'sesion', j->>'session_id', 'aal', j->>'aal',
                            'metodos', j->'amr', 'at', now());
end $$;
revoke all on function public.garantia_exigir_decision_humana() from public, anon;
grant execute on function public.garantia_exigir_decision_humana() to authenticated;

alter table public.garantia_eventos add column if not exists verificacion jsonb;

-- Envoltorio para las decisiones: exige la verificación y la registra en el historial (definido más abajo).
-- Las decisiones ya no pueden tomarse por la función sin verificación.
create or replace function public.garantia_bloquear_decision_directa()
returns trigger language plpgsql as $$
begin
  if new.tipo = 'cambio_estado' and new.estado_nuevo in ('garantia_aprobada','cambio_autorizado','reparacion_autorizada',
       'devolucion_autorizada','rechazada_con_fundamento','reembolso_pendiente')
     and coalesce(current_setting('garantia.decision_verificada', true), '') <> 'si' then
    raise exception 'Las decisiones se registran con garantia_decidir (verificación humana)';
  end if;
  return new;
end $$;
drop trigger if exists garantia_bloquear_decision_directa on public.garantia_eventos;
create trigger garantia_bloquear_decision_directa before insert on public.garantia_eventos
  for each row execute function public.garantia_bloquear_decision_directa();

create or replace function public.garantia_decidir(p_id bigint, p_estado text, p_motivo text,
                                                   p_mensaje_cliente text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  v := garantia_exigir_decision_humana();
  perform set_config('garantia.decision_verificada', 'si', true);
  perform garantia_cambiar_estado(p_id, p_estado, p_motivo, p_mensaje_cliente);
  perform set_config('garantia.decision_verificada', '', true);
  insert into garantia_eventos(solicitud_id, actor, actor_tipo, tipo, detalle, visible_cliente, verificacion)
  values (p_id, auth.uid(), 'administrador', 'nota_interna',
          'Decisión verificada: ' || p_estado || ' (operación ' || gen_random_uuid() || ')', false, v);
end $$;
revoke all on function public.garantia_decidir(bigint, text, text, text) from public, anon;
grant execute on function public.garantia_decidir(bigint, text, text, text) to authenticated;

-- El reembolso y la aprobación de políticas también pasan por la verificación.
create or replace function public.garantia_reembolso_verificado(p_id bigint, p_accion text, p_monto numeric,
                                                                p_detalle text, p_medio text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  v := garantia_exigir_decision_humana();
  perform garantia_reembolso(p_id, p_accion, p_monto, p_detalle, p_medio);
  insert into garantia_eventos(solicitud_id, actor, actor_tipo, tipo, detalle, visible_cliente, verificacion)
  values (p_id, auth.uid(), 'administrador', 'nota_interna', 'Reembolso verificado: ' || p_accion, false, v);
end $$;
revoke all on function public.garantia_reembolso_verificado(bigint, text, numeric, text, text) from public, anon;
grant execute on function public.garantia_reembolso_verificado(bigint, text, numeric, text, text) to authenticated;
revoke execute on function public.garantia_reembolso(bigint, text, numeric, text, text) from authenticated;

-- mover a «aprobada» directamente queda bloqueado salvo desde garantia_politica_aprobar
create or replace function public.garantia_politica_mover_guardia()
returns trigger language plpgsql as $$
begin
  if new.estado = 'aprobada' and old.estado <> 'aprobada'
     and coalesce(current_setting('garantia.politica_verificada', true), '') <> 'si' then
    raise exception 'Aprobar una política exige garantia_politica_aprobar (verificación humana)';
  end if;
  return new;
end $$;
drop trigger if exists garantia_politicas_guardia_aprobacion on public.garantia_politicas;
create trigger garantia_politicas_guardia_aprobacion before update on public.garantia_politicas
  for each row execute function public.garantia_politica_mover_guardia();
create or replace function public.garantia_politica_aprobar(p_id bigint, p_confirmacion text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform garantia_exigir_decision_humana();
  perform set_config('garantia.politica_verificada', 'si', true);
  perform garantia_politica_mover(p_id, 'aprobada', p_confirmacion);
  perform set_config('garantia.politica_verificada', '', true);
end $$;
revoke all on function public.garantia_politica_aprobar(bigint, text) from public, anon;
grant execute on function public.garantia_politica_aprobar(bigint, text) to authenticated;

-- ---------------------------------------------------------------- formulario abierto o cerrado
-- Escenario B de reversión: se cierra el formulario sin borrar nada.
create or replace function public.garantia_formulario_estado()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('abierto', coalesce(garantia_cfg('formulario_abierto')::text, 'true') = 'true',
                            'mensaje', garantia_cfg('mensaje_cerrado') #>> '{}')
$$;
revoke all on function public.garantia_formulario_estado() from public;
grant execute on function public.garantia_formulario_estado() to anon, authenticated;

create or replace function public.garantia_config_fijar(p_clave text, p_valor jsonb, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform garantia_exigir_decision_humana();
  if p_clave not in ('formulario_abierto','exigir_mfa_reciente','mfa_ventana_segundos','vendedor_razon_social',
                     'vendedor_rut','mensaje_cerrado') then raise exception 'Clave no permitida'; end if;
  if p_clave = 'exigir_mfa_reciente' and p_valor::text = 'false'
     and coalesce(garantia_cfg('exigir_mfa_reciente')::text,'false') = 'true' then
    raise exception 'Desactivar el MFA se hace solo desde el panel de Supabase (no desde la web)';
  end if;
  if length(btrim(coalesce(p_motivo,''))) < 5 then raise exception 'Escriba el motivo'; end if;
  update garantia_config set valor = p_valor, updated_at = now(), updated_by = auth.uid() where clave = p_clave;
end $$;
revoke all on function public.garantia_config_fijar(text, jsonb, text) from public, anon;
grant execute on function public.garantia_config_fijar(text, jsonb, text) to authenticated;

-- ---------------------------------------------------------------- matriz de responsabilidad (A–L)
alter table public.garantia_solicitudes add column if not exists responsabilidad text
  check (responsabilidad in ('A_falla_propia','B_compatibilidad_saravia','C_identificacion_comprador',
    'D_mala_instalacion_acreditada','E_falla_externa_vehiculo','F_dano_transporte','G_manipulacion_posterior',
    'H_posible_sustitucion','I_defecto_informado','J_desgaste_normal','K_evidencia_insuficiente','L_compartida_o_no_determinada'));
alter table public.garantia_solicitudes add column if not exists responsabilidad_fundamento text;
alter table public.garantia_solicitudes add column if not exists categoria_pieza text;
alter table public.garantia_solicitudes add column if not exists sku text;
alter table public.garantia_solicitudes add column if not exists serie text;
alter table public.garantia_solicitudes add column if not exists taller text;
alter table public.garantia_solicitudes add column if not exists fecha_instalacion date;
alter table public.garantia_solicitudes add column if not exists medio_pago text;
-- finanzas ampliadas (solo registro)
alter table public.garantia_solicitudes add column if not exists reembolso_solicitado numeric(12,0);
alter table public.garantia_solicitudes add column if not exists valor_recuperable numeric(12,0);
alter table public.garantia_solicitudes add column if not exists perdida_estimada numeric(12,0);
alter table public.garantia_solicitudes add column if not exists perdida_confirmada numeric(12,0);
alter table public.garantia_solicitudes add column if not exists contracargo boolean not null default false;
-- SERNAC
alter table public.garantia_solicitudes add column if not exists sernac jsonb;
-- La responsabilidad la fija una persona y queda en el historial.
create or replace function public.garantia_fijar_responsabilidad(p_id bigint, p_resp text, p_fundamento text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not garantia_es_admin_humano() then raise exception 'No autorizado'; end if;
  if length(btrim(coalesce(p_fundamento,''))) < 20 then
    raise exception 'La clasificación exige un fundamento técnico (evidencia disponible y faltante)';
  end if;
  update garantia_solicitudes set responsabilidad = p_resp, responsabilidad_fundamento = btrim(p_fundamento) where id = p_id;
  insert into garantia_eventos(solicitud_id, actor, actor_tipo, tipo, detalle, visible_cliente)
  values (p_id, auth.uid(), 'administrador', 'nota_interna', 'Responsabilidad: ' || p_resp || '. ' || btrim(p_fundamento), false);
end $$;
revoke all on function public.garantia_fijar_responsabilidad(bigint, text, text) from public, anon;
grant execute on function public.garantia_fijar_responsabilidad(bigint, text, text) to authenticated;

-- ---------------------------------------------------------------- diagnósticos técnicos (solo agregado)
create table if not exists public.garantia_diagnosticos (
  id bigserial primary key,
  solicitud_id bigint not null references public.garantia_solicitudes(id),
  created_at timestamptz not null default now(),
  autor uuid not null,
  categoria text not null check (categoria in ('motor','caja_mecanica','caja_automatica','cvt','amt_ags',
                                               'ecu_bcm_abs','sensor_modulo','cremallera','carroceria','otro')),
  datos jsonb not null default '{}',     -- campos del formulario de la categoría
  hipotesis text,
  confianza text not null check (confianza in ('confirmado','probable','hipotesis','evidencia_insuficiente')),
  pruebas_realizadas text,               -- solo lo que efectivamente se hizo
  evidencia_faltante text
);
alter table public.garantia_diagnosticos enable row level security;
revoke all on public.garantia_diagnosticos from anon, authenticated;
grant select, insert on public.garantia_diagnosticos to authenticated;
grant usage on sequence public.garantia_diagnosticos_id_seq to authenticated;
drop policy if exists gd_sel on public.garantia_diagnosticos;
create policy gd_sel on public.garantia_diagnosticos for select to authenticated using (public.is_admin());
drop policy if exists gd_ins on public.garantia_diagnosticos;
create policy gd_ins on public.garantia_diagnosticos for insert to authenticated with check (public.is_admin() and autor = auth.uid());
drop trigger if exists garantia_diagnosticos_inmutables on public.garantia_diagnosticos;
create trigger garantia_diagnosticos_inmutables before update or delete on public.garantia_diagnosticos
  for each row execute function public.garantia_eventos_inmutables();

-- ---------------------------------------------------------------- actas de recepción (solo agregado)
create table if not exists public.garantia_actas (
  id bigserial primary key,
  solicitud_id bigint not null references public.garantia_solicitudes(id),
  created_at timestamptz not null default now(),
  receptor uuid not null,
  persona_entrega text not null check (length(persona_entrega) between 2 and 120),
  sku text, serie text,
  estado_observado text not null,
  componentes_recibidos text,
  embalaje text,
  danos_observables text,
  marcas_identificacion text,
  observaciones_cliente text,
  observaciones_saravia text,
  fotos_referencia text                     -- dónde están las fotos (sin subir archivos)
);
alter table public.garantia_actas enable row level security;
revoke all on public.garantia_actas from anon, authenticated;
grant select, insert on public.garantia_actas to authenticated;
grant usage on sequence public.garantia_actas_id_seq to authenticated;
drop policy if exists ga_sel on public.garantia_actas;
create policy ga_sel on public.garantia_actas for select to authenticated using (public.is_admin());
drop policy if exists ga_ins on public.garantia_actas;
create policy ga_ins on public.garantia_actas for insert to authenticated with check (public.is_admin() and receptor = auth.uid());
drop trigger if exists garantia_actas_inmutables on public.garantia_actas;
create trigger garantia_actas_inmutables before update or delete on public.garantia_actas
  for each row execute function public.garantia_eventos_inmutables();
-- Recibir la pieza no aprueba ni rechaza: solo registra y deja la pieza separada.
create or replace function public.garantia_acta_registrada()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform set_config('garantia.via_rpc', 'si', true);
  update garantia_solicitudes set pieza_devuelta_recibida_at = coalesce(pieza_devuelta_recibida_at, new.created_at),
         pieza_devuelta_estado = left(new.estado_observado, 500) where id = new.solicitud_id;
  perform set_config('garantia.via_rpc', '', true);
  insert into garantia_eventos(solicitud_id, actor, actor_tipo, tipo, detalle, visible_cliente)
  values (new.solicitud_id, new.receptor, 'administrador', 'evidencia',
          'Acta de recepción N° ' || new.id || ': pieza recibida y separada del inventario vendible', true);
  return new;
end $$;
drop trigger if exists garantia_acta_registrada on public.garantia_actas;
create trigger garantia_acta_registrada after insert on public.garantia_actas
  for each row execute function public.garantia_acta_registrada();

-- ---------------------------------------------------------------- venta y garantía al comprar
-- Devuelve las líneas del pedido con la instantánea contractual si existe. Si no existe, muestra la
-- ficha ACTUAL rotulada como «actual, no contractual» (no se reconstruyen contratos con datos de hoy).
create or replace function public.garantia_venta(p_order_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not garantia_es_admin_humano() then raise exception 'No autorizado'; end if;
  return (select jsonb_build_object(
    'pedido', jsonb_build_object('id', o.id, 'fecha', o.created_at, 'total', o.total, 'estado', o.status,
                                 'medio', o.payment_method, 'despacho', o.delivery_method, 'envio', o.shipped_at),
    'condiciones_aceptadas', case when o.notes ~ '^\s*\{' then (o.notes::jsonb)->'condiciones' end,
    'lineas', coalesce((select jsonb_agg(jsonb_build_object(
        'sku', i.sku, 'nombre', i.name, 'cantidad', i.quantity, 'precio', i.unit_price,
        'instantanea', i.metadata->'instantanea',
        'ficha_actual_no_contractual', case when not (coalesce(i.metadata,'{}'::jsonb) ? 'instantanea') then
            (select jsonb_build_object('condicion', p.condicion, 'garantia', p.warranty) from products p
              where p.id = i.product_id or (i.product_id is null and p.sku = i.sku) limit 1) end))
      from order_items i where i.order_id = o.id), '[]'::jsonb))
    from orders o where o.id = p_order_id);
end $$;
revoke all on function public.garantia_venta(bigint) from public, anon;
grant execute on function public.garantia_venta(bigint) to authenticated;

-- ---------------------------------------------------------------- alertas (no concluyentes)
create or replace function public.garantia_alertas(p_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s garantia_solicitudes; a jsonb := '[]'::jsonb;
begin
  if not garantia_es_admin_humano() then raise exception 'No autorizado'; end if;
  select * into s from garantia_solicitudes where id = p_id;
  if (select count(*) from garantia_solicitudes x where x.id <> s.id and x.estado <> 'cerrada'
        and ((s.cliente_telefono is not null and x.cliente_telefono = s.cliente_telefono)
          or (s.order_id is not null and x.order_id = s.order_id))) > 0 then
    a := a || jsonb_build_array('Hay otra solicitud abierta del mismo contacto o pedido (posible duplicado).');
  end if;
  if s.order_id is not null and not exists (select 1 from orders where id = s.order_id) then
    a := a || jsonb_build_array('El pedido vinculado no existe.');
  end if;
  if s.numero_orden_declarado is not null and s.order_id is null then
    a := a || jsonb_build_array('El número de orden declarado aún no se verifica contra un pedido real.');
  end if;
  if s.contracargo and s.reembolso_autorizado is not null then
    a := a || jsonb_build_array('Contracargo registrado y reembolso autorizado: riesgo de pago doble.');
  end if;
  if exists (select 1 from garantia_actas ac where ac.solicitud_id = s.id and s.serie is not null
               and ac.serie is not null and upper(ac.serie) <> upper(s.serie)) then
    a := a || jsonb_build_array('La serie de la pieza recibida no coincide con la registrada en la solicitud.');
  end if;
  if exists (select 1 from garantia_diagnosticos d where d.solicitud_id = s.id and d.confianza = 'confirmado')
     and exists (select 1 from garantia_diagnosticos d where d.solicitud_id = s.id and d.confianza = 'confirmado'
                   and d.hipotesis is distinct from (select hipotesis from garantia_diagnosticos d2 where d2.solicitud_id = s.id
                                                     and d2.confianza = 'confirmado' order by id limit 1)) then
    a := a || jsonb_build_array('Hay diagnósticos «confirmados» con conclusiones distintas.');
  end if;
  return jsonb_build_object('alertas', a, 'aviso', 'Una alerta no es prueba de fraude ni de culpa; requiere revisión humana.');
end $$;
revoke all on function public.garantia_alertas(bigint) from public, anon;
grant execute on function public.garantia_alertas(bigint) to authenticated;

-- ---------------------------------------------------------------- exportación íntegra
create or replace function public.garantia_exportar(p_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s garantia_solicitudes;
begin
  if not garantia_es_admin_humano() then raise exception 'No autorizado'; end if;
  select * into s from garantia_solicitudes where id = p_id;
  return jsonb_build_object(
    'exportado_at', now(), 'exportado_por', auth.uid(),
    'solicitud', to_jsonb(s) - 'codigo_hash' - 'idem_key',
    'venta', case when s.order_id is not null then garantia_venta(s.order_id) end,
    'eventos', (select jsonb_agg(to_jsonb(e) order by e.id) from garantia_eventos e where e.solicitud_id = p_id),
    'evidencias', (select jsonb_agg(to_jsonb(v) order by v.id) from garantia_evidencias v where v.solicitud_id = p_id),
    'diagnosticos', (select jsonb_agg(to_jsonb(d) order by d.id) from garantia_diagnosticos d where d.solicitud_id = p_id),
    'actas', (select jsonb_agg(to_jsonb(a) order by a.id) from garantia_actas a where a.solicitud_id = p_id),
    'alertas', garantia_alertas(p_id)->'alertas');
end $$;
revoke all on function public.garantia_exportar(bigint) from public, anon;
grant execute on function public.garantia_exportar(bigint) to authenticated;

-- Exportación de todo el módulo (escenario B: conservar y respaldar antes de cualquier cambio).
create or replace function public.garantia_exportar_todo()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not garantia_es_admin_humano() then raise exception 'No autorizado'; end if;
  return jsonb_build_object('exportado_at', now(),
    'expedientes', coalesce((select jsonb_agg(garantia_exportar(id) order by id) from garantia_solicitudes), '[]'::jsonb),
    'politicas', coalesce((select jsonb_agg(to_jsonb(p) order by version) from garantia_politicas p), '[]'::jsonb),
    'config', (select jsonb_object_agg(clave, valor) from garantia_config));
end $$;
revoke all on function public.garantia_exportar_todo() from public, anon;
grant execute on function public.garantia_exportar_todo() to authenticated;

commit;
