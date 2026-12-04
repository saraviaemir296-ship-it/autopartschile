-- 04-12 (misión comercial, medición): registrar las búsquedas del catálogo web.
-- Hasta hoy search_logs tenía 0 filas: no se sabía qué buscan los clientes ni qué no encuentran.
-- El navegador (anon) solo puede INSERTAR filas de canal 'web', sin datos de cliente ni pedido,
-- con texto corto. No puede leer, cambiar ni borrar (la política de servicio existente sigue igual).
create policy "web_insert_busqueda" on public.search_logs
  for insert to anon, authenticated
  with check (
    channel = 'web'
    and customer_id is null and customer_phone is null and order_id is null and clicked_id is null
    and converted = false and session_id is null and result_ids is null
    and char_length(query_raw) between 2 and 100
    and results_count between 0 and 5000
    and pg_column_size(metadata) < 600
  );
