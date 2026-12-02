-- 02-12-2026 · Blindaje: nadie fuera del equipo lee datos internos.
-- Hallazgo: cualquiera puede crear cuenta de cliente en la web (apc-cuenta.js usa signUp) y el rol "authenticated" tenía
-- permiso de columna sobre products.price_cost/metadata/ubicacion_fisica y vehiculos.costo_compra/vin/patente/notas_internas,
-- con la política public_read_* (using true) para todos los roles. Un cliente registrado podía leer costos, VIN y notas.
-- La web pública y "Mi cuenta" leen con la clave anon (columnas públicas), así que no se rompen.

-- Piezas y autos: lectura pública solo como anon (sus columnas públicas); con sesión, solo el equipo.
alter policy public_read_products on public.products to anon;
create policy products_staff_read on public.products for select to authenticated using (public.is_staff());
alter policy public_read_vehiculos on public.vehiculos to anon;
create policy vehiculos_staff_read on public.vehiculos for select to authenticated using (public.is_staff());

-- Reglas de margen de precios: solo el equipo (no las usa la web).
alter policy public_read_pricing_rules on public.pricing_rules using (public.is_staff());

-- Cotizaciones de clientes (widget "alguien cotizó..."): solo los últimos 7 días, no todo el historial de demanda.
alter policy "Allow public read (for social proof widget)" on public.quote_events using (created_at > now() - interval '7 days');

-- Conocimiento de los agentes y ajustes internos: solo equipo o el servidor (sin sesión de usuario = service_role).
create or replace function public.conocimiento_para(p_agente text) returns text
language sql stable security definer set search_path to 'public' as $$
  select coalesce(string_agg('## ' || titulo || E'\n' || contenido, E'\n\n' order by orden), '')
    from conocimiento_agentes
   where activo and ('todos' = any(agentes) or p_agente = any(agentes))
     and (auth.uid() is null or public.is_staff());
$$;
create or replace function public.crm_setting(p_key text) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select value from public.crm_settings where key = p_key and (auth.uid() is null or public.is_staff());
$$;
