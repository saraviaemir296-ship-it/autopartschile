-- Rollback de 20261210d_historial_precios.sql (SV-0015).
-- Quita el trigger y la función. NO borra columnas ni filas de price_history: el historial ya registrado se conserva.
drop trigger if exists trg_products_price_history on public.products;
drop function if exists public.products_price_history_log();
