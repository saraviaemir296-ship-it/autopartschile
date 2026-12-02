-- Seguridad (02-12-2026, segunda pasada).
-- 1) part_catalog: el sitio público solo usa sistema y orden. Los precios sugeridos y las reglas internas
--    (como_busca, solo_si, no_si) dejan de ser legibles sin sesión; el equipo los sigue viendo.
drop policy if exists part_catalog_read on public.part_catalog;
create policy part_catalog_anon_read on public.part_catalog for select to anon using (true);
create policy part_catalog_staff_read on public.part_catalog for select to authenticated using (public.is_staff());
revoke select on public.part_catalog from anon;
grant select (id, sistema, pieza, orden, por_lado, activo) on public.part_catalog to anon;

-- 2) Vistas internas: solo el servidor (service_role). v_inventario_vehiculo la usa la carpeta del auto (equipo con sesión).
revoke all on public.v_leads, public.v_ventas, public.v_oportunidades_wa, public.v_equipo_ia, public.v_demanda_sin_stock,
              public.v_aprobaciones_pendientes, public.v_repuestos, public.product_catalog_search
  from anon, authenticated;
revoke all on public.v_inventario_vehiculo from anon;

-- (is_staff/is_empleado siguen ejecutables sin sesión a propósito: las políticas de lectura de tablas públicas
--  como vehiculos las evalúan también para anon; quitarlas rompería el sitio. Devuelven false sin sesión.)

-- 3) Tablas internas sin políticas: además de RLS, sin permisos de tabla para anon ni authenticated.
revoke all on public.tmp_meli_jobs, public.tmp_ml_infr, public.meli_oauth_state, public.meli_sync_req, public.meli_account,
              public.agente_nonces, public.backup_precios_celerio_20261029, public.private_config, public.venta_atribucion,
              public.agent_errors, public.agent_handoffs, public.chat_history, public.grupos_pedidos
  from anon, authenticated;
