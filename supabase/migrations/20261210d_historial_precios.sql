-- SV-0015: historial automático de precios.
-- Cada vez que cambia products.price_sale (o se crea una pieza con precio) queda una fila en price_history
-- con el precio anterior, el nuevo, la variación, quién y cuándo. Si el precio sube o baja más de 30%,
-- se encola un aviso para revisar (puede ser un error de tipeo: 49.990 → 4.999).
--
-- Reglas:
--   * Solo registra. No modifica precios (trigger AFTER) y nunca bloquea el cambio: si el registro falla,
--     el UPDATE del precio sigue y solo queda un WARNING en el log.
--   * Idempotente: se puede correr dos veces.
--   * price_history tenía 0 filas y ningún código la usaba (revisado el 10-12-2026), así que se reutiliza.
-- Rollback: supabase/rollback/20261210d_historial_precios_rollback.sql
-- Pruebas: supabase/tests/historial_precios/run.sh (Postgres local desechable).

alter table public.price_history add column if not exists price_prev   numeric;
alter table public.price_history add column if not exists pct_change   numeric;
alter table public.price_history add column if not exists changed_by   uuid;
alter table public.price_history add column if not exists changed_role text;
alter table public.price_history add column if not exists alerta       boolean not null default false;
create index if not exists price_history_product_idx on public.price_history (product_id, recorded_at desc);

create or replace function public.products_price_history_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pct numeric;
  v_alerta boolean := false;
  v_rol text;
begin
  if tg_op = 'UPDATE' and new.price_sale is not distinct from old.price_sale then return null; end if;
  if tg_op = 'INSERT' and new.price_sale is null then return null; end if;

  begin
    if tg_op = 'UPDATE' and old.price_sale > 0 and new.price_sale is not null then
      v_pct := round((new.price_sale - old.price_sale) / old.price_sale * 100, 1);
      v_alerta := abs(v_pct) > 30;
    end if;
    -- Quién: el usuario del panel (auth.uid) y su rol; un proceso puede rotularse con set_config('app.price_source', 'nombre', true).
    v_rol := coalesce(nullif(current_setting('app.price_source', true), ''), auth.role(), session_user::text);

    insert into public.price_history (product_id, sku, source, price, price_prev, pct_change, changed_by, changed_role, alerta)
    values (new.id, new.sku, 'precio_venta', new.price_sale,
            case when tg_op = 'UPDATE' then old.price_sale end, v_pct, auth.uid(), v_rol, v_alerta);

    if v_alerta then
      begin  -- bloque propio: si el aviso falla, el historial igual queda
      insert into public.avisos (titulo, texto, url, dedupe_key)
      values ('Cambio de precio mayor a 30%',
              coalesce(new.sku, '#' || new.id) || ' · ' || left(coalesce(new.name, ''), 60) || ': $'
                || to_char(round(old.price_sale), 'FM999G999G999') || ' → $' || to_char(round(new.price_sale), 'FM999G999G999')
                || ' (' || case when v_pct > 0 then '+' else '' end || v_pct || '%). Revise que no sea un error de tipeo.',
              '/admin/productos.html',
              'precio-' || new.id || '-' || round(new.price_sale));
      exception when others then
        raise warning 'historial de precios: no se encoló el aviso de % (%)', new.id, sqlerrm;
      end;
    end if;
  exception when others then
    raise warning 'historial de precios: no se registró el cambio de % (%)', new.id, sqlerrm;
  end;
  return null;
end $$;

revoke all on function public.products_price_history_log() from public, anon, authenticated;

drop trigger if exists trg_products_price_history on public.products;
create trigger trg_products_price_history
  after insert or update of price_sale on public.products
  for each row execute function public.products_price_history_log();
