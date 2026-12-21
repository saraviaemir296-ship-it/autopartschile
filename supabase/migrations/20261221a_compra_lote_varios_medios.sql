-- SV-0342 · Compra de un vehículo pagada con varios medios en un solo lote.
-- Antes: cada operación compra_vehiculo / compra_mercaderia creaba un lote nuevo. Una compra
-- pagada mitad transferencia y mitad efectivo quedaba en dos lotes (o se anotaba a mano).
-- Ahora una operación de compra puede:
--   * llevar "lot_id": suma su monto al costo de un lote abierto que ya existe; o
--   * llevar "mismo_lote": true: suma su monto al lote de la compra anterior del MISMO mensaje.
-- Al anular una de esas compras se resta su monto del costo; el lote solo se anula cuando no
-- le queda ninguna compra vigente. Las ventas del lote siguen bloqueando la anulación.
-- Reversible: volver a aplicar las definiciones anteriores de estas 4 funciones (ver git).

create or replace function finance._build_core(op jsonb)
 returns jsonb
 language plpgsql
 stable
 set search_path to ''
as $function$
declare
  t text := lower(coalesce(op->>'type',''));
  e text := upper(coalesce(op->>'entity',''));
  pm text := lower(op->>'payment_method');
  cat text := nullif(lower(op->>'category'),'');
  amt bigint; d date; raw numeric;
  p jsonb := '[]'; w jsonb := '[]';
  m finance.accounts; x finance.accounts; m2 finance.accounts;
  l finance.lots; lot_id int := nullif(op->>'lot_id','')::int;
  cogs bigint := 0; recognized bigint; interest bigint := 0;
  lot_new jsonb := null; rev_default text; est bigint;
  join_prev boolean := coalesce((op->>'mismo_lote')::boolean, false);
begin
  if jsonb_typeof(op->'amount') is distinct from 'number' then
    perform finance._err('monto ausente o no numérico');
  end if;
  raw := (op->>'amount')::numeric;
  if raw <> trunc(raw) then perform finance._err('el monto en pesos no puede tener decimales'); end if;
  if raw <= 0 then perform finance._err('el monto debe ser mayor que cero'); end if;
  if raw > 100000000 then perform finance._err('monto sobre $100.000.000: regístralo manualmente para evitar errores de tipeo'); end if;
  amt := raw::bigint;

  begin
    d := coalesce(nullif(op->>'date','')::date, finance._today());
  exception when others then perform finance._err('fecha inválida (usa AAAA-MM-DD)');
  end;
  if d > finance._today() then perform finance._err('la fecha no puede ser futura'); end if;
  if d < finance._today() - 400 then perform finance._err('fecha con más de 400 días de antigüedad'); end if;
  if d <> finance._today() then w := w || to_jsonb(format('Fecha distinta a hoy: %s', to_char(d,'DD-MM-YYYY'))); end if;

  if not exists (select 1 from finance.entities where code = e) then
    perform finance._err('falta indicar la empresa: DES (desarmaduría), GRU (grúas) o PER (personal)');
  end if;
  rev_default := case e when 'DES' then 'ventas' when 'GRU' then 'servicios' when 'SCD' then 'ventas' else 'otros_ingresos' end;

  if join_prev and t not in ('compra_vehiculo','compra_mercaderia') then
    perform finance._err('"mismo_lote" solo sirve para compras de vehículo o mercadería');
  end if;
  if join_prev and lot_id is not null then
    perform finance._err('usa "lot_id" o "mismo_lote", no ambos');
  end if;

  if lot_id is not null then
    select * into l from finance.lots where id = lot_id;
    if not found then perform finance._err(format('no existe el lote #%s', lot_id)); end if;
    if l.status <> 'abierto' then perform finance._err(format('el lote #%s está %s', lot_id, l.status)); end if;
    if l.entity <> e then perform finance._err('el lote pertenece a otra empresa'); end if;
  end if;

  if t in ('venta','ingreso','venta_credito') then
    x := finance._cat_acct(e,'revenue',cat,rev_default);
    if cat is not null and x.category <> cat then w := w || to_jsonb(format('Categoría "%s" no existe; usé "%s".', cat, x.category)); end if;
    if t = 'venta_credito' then
      if coalesce(op->>'counterparty','') = '' then perform finance._err('una venta a crédito necesita el nombre del cliente'); end if;
      m := finance._acct(e,'receivable');
    else
      m := finance._money(e, pm);
    end if;
    p := p || finance._p(m, amt) || finance._p(x, -amt);
    if lot_id is not null then
      select coalesce(sum(po.amount),0) into recognized
        from finance.postings po join finance.transactions tx on tx.id = po.transaction_id
        join finance.accounts a on a.id = po.account_id
       where tx.lot_id = l.id and a.role = 'cogs';
      if l.estimated_value is null then
        w := w || to_jsonb(format('Lote #%s sin valor estimado de repuestos: no se calculó costo de venta.', l.id));
      else
        cogs := least(round(amt::numeric * l.purchase_cost / l.estimated_value)::bigint, greatest(l.purchase_cost - recognized, 0));
        if cogs > 0 then
          p := p || finance._p(finance._acct(e,'cogs'), cogs) || finance._p(finance._acct(e,'inventory'), -cogs);
        end if;
        if recognized + cogs >= l.purchase_cost then
          w := w || to_jsonb(format('El lote #%s ya recuperó todo su costo: desde aquí las ventas son margen completo.', l.id));
        end if;
      end if;
    elsif e = 'DES' and coalesce(cat, rev_default) = 'ventas' then
      w := w || to_jsonb('Venta sin lote asociado: su costo no se descuenta y el margen quedará sobreestimado.'::text);
    end if;

  elsif t = 'cobro_cxc' then
    m := finance._money(e, pm);
    p := p || finance._p(m, amt) || finance._p(finance._acct(e,'receivable'), -amt);

  elsif t = 'prestamo_otorgado' then
    if coalesce(op->>'counterparty','') = '' then perform finance._err('indica a quién le prestaste'); end if;
    m := finance._money(e, pm);
    p := p || finance._p(finance._acct(e,'receivable'), amt) || finance._p(m, -amt);

  elsif t = 'gasto' then
    x := finance._cat_acct(e,'expense',cat,'otros');
    if cat is not null and x.category <> cat then w := w || to_jsonb(format('Categoría "%s" no existe en %s; usé "otros".', cat, e)); end if;
    m := finance._money(e, pm);
    p := p || finance._p(x, amt) || finance._p(m, -amt);

  elsif t = 'compra_credito' then
    if coalesce(op->>'counterparty','') = '' then perform finance._err('una compra a crédito necesita el nombre del proveedor'); end if;
    x := finance._cat_acct(e,'expense',cat,'otros');
    if cat is not null and x.category <> cat then w := w || to_jsonb(format('Categoría "%s" no existe en %s; usé "otros".', cat, e)); end if;
    p := p || finance._p(x, amt) || finance._p(finance._acct(e,'payable'), -amt);

  elsif t = 'pago_cxp' then
    m := finance._money(e, pm);
    p := p || finance._p(finance._acct(e,'payable'), amt) || finance._p(m, -amt);

  elsif t in ('compra_vehiculo','compra_mercaderia') then
    if e <> 'DES' then perform finance._err('las compras de inventario son de la desarmaduría (DES)'); end if;
    if lot_id is not null then
      -- Otro pago de un lote que ya existe: no se crea lote, se suma al costo.
      if l.kind <> (case t when 'compra_vehiculo' then 'vehiculo' else 'mercaderia' end) then
        perform finance._err(format('el lote #%s es de tipo %s', l.id, l.kind));
      end if;
      w := w || to_jsonb(format('Se suma $%s al costo del lote #%s "%s" (queda en $%s).', amt, l.id, l.name, l.purchase_cost + amt));
    elsif join_prev then
      w := w || to_jsonb('Se suma al lote de la compra anterior de este mismo mensaje.'::text);
    else
      if coalesce(op->>'lot_name','') = '' then perform finance._err('indica qué vehículo o mercadería compraste (ej. "Suzuki Ciaz 2016")'); end if;
      est := nullif(op->>'estimated_value','')::numeric::bigint;
      if est is not null and est <= 0 then perform finance._err('valor estimado inválido'); end if;
      if est is null then
        w := w || to_jsonb('Sin valor estimado de repuestos: no podré calcular el costo de lo que vendas de este lote hasta que lo indiques.'::text);
      elsif est < amt then
        w := w || to_jsonb('El valor estimado de repuestos es menor que lo que pagaste: el lote se proyecta con pérdida.'::text);
      end if;
      lot_new := jsonb_build_object('name', op->>'lot_name',
        'kind', case t when 'compra_vehiculo' then 'vehiculo' else 'mercaderia' end,
        'estimated_value', est);
    end if;
    if pm = 'credito_proveedor' then
      if coalesce(op->>'counterparty','') = '' then perform finance._err('indica el proveedor de la compra a crédito'); end if;
      m := finance._acct(e,'payable');
    else
      m := finance._money(e, pm);
    end if;
    p := p || finance._p(finance._acct(e,'inventory'), amt) || finance._p(m, -amt);

  elsif t = 'prestamo_recibido' then
    if coalesce(op->>'counterparty','') = '' then perform finance._err('indica quién te prestó'); end if;
    m := finance._money(e, pm);
    p := p || finance._p(m, amt) || finance._p(finance._acct(e,'debt'), -amt);

  elsif t = 'pago_deuda' then
    interest := coalesce(nullif(op->>'interest','')::numeric::bigint, 0);
    if interest < 0 or interest > amt then perform finance._err('interés inválido'); end if;
    m := finance._money(e, pm);
    p := p || finance._p(finance._acct(e,'debt'), amt - interest);
    if interest > 0 then p := p || finance._p(finance._acct(e,'expense','intereses'), interest); end if;
    p := p || finance._p(m, -amt);
    if amt - interest = 0 then p := (select jsonb_agg(x2) from jsonb_array_elements(p) x2 where (x2->>'amount')::bigint <> 0); end if;

  elsif t in ('retiro','aporte') then
    if e = 'PER' then perform finance._err('indica de qué negocio sale (retiro) o a cuál entra (aporte): DES, GRU o SCD'); end if;
    m := finance._money(e, pm);
    if lower(coalesce(op->>'to_payment_method', pm)) = 'tarjeta_credito' then perform finance._err('medio personal inválido'); end if;
    m2 := finance._money('PER', coalesce(op->>'to_payment_method', pm));
    if t = 'retiro' then
      p := p || finance._p(finance._acct(e,'draws'), amt) || finance._p(m, -amt)
             || finance._p(m2, amt) || finance._p(finance._acct('PER','personal_equity'), -amt);
    else
      p := p || finance._p(m, amt) || finance._p(finance._acct(e,'capital'), -amt)
             || finance._p(finance._acct('PER','personal_equity'), amt) || finance._p(m2, -amt);
    end if;

  elsif t = 'transferencia' then
    m := finance._money(e, pm);
    m2 := finance._money(e, op->>'to_payment_method');
    if m.id = m2.id then perform finance._err('origen y destino de la transferencia son la misma cuenta'); end if;
    p := p || finance._p(m2, amt) || finance._p(m, -amt);

  else
    perform finance._err(format('tipo de operación no soportado: "%s"', t));
  end if;

  if exists (
    select 1 from finance.transactions tx
     where tx.op_type = t and tx.reverses_id is null and tx.created_at > now() - interval '15 minutes'
       and exists (select 1 from finance.postings po join finance.accounts a on a.id = po.account_id
                    where po.transaction_id = tx.id and a.entity = e and abs(po.amount) = amt)) then
    w := w || to_jsonb('⚠️ Ya registraste una operación igual hace menos de 15 minutos. ¿Es un duplicado?'::text);
  end if;
  if amt >= 3000000 then w := w || to_jsonb('Monto alto: revisa los ceros.'::text); end if;

  if exists (select 1 from jsonb_array_elements(p) x3 group by x3->>'entity' having sum((x3->>'amount')::bigint) <> 0) then
    perform finance._err('asiento descuadrado (error interno)');
  end if;

  return jsonb_build_object(
    'type', t, 'entity', e, 'amount', amt, 'date', d,
    'payment_method', pm, 'category', cat,
    'description', coalesce(nullif(op->>'description',''), t),
    'counterparty', nullif(op->>'counterparty',''),
    'job_ref', nullif(op->>'job_ref',''),
    'lot_id', lot_id, 'lot_new', lot_new, 'lot_join_prev', join_prev, 'cogs', cogs,
    'postings', p, 'warnings', w);
end $function$;

-- "mismo_lote" necesita una compra que cree lote o apunte a uno, antes y en el mismo mensaje.
create or replace function finance.preview_ops(ops jsonb)
 returns jsonb
 language plpgsql
 stable
 set search_path to ''
as $function$
declare o jsonb; b jsonb; res jsonb := '[]'; hay_lote boolean := false;
begin
  if jsonb_typeof(ops) is distinct from 'array' or jsonb_array_length(ops) = 0 then perform finance._err('no hay operaciones'); end if;
  if jsonb_array_length(ops) > 10 then perform finance._err('máximo 10 operaciones por mensaje'); end if;
  for o in select * from jsonb_array_elements(ops) loop
    b := finance.build_postings(o);
    if coalesce((b->>'lot_join_prev')::boolean, false) and not hay_lote then
      perform finance._err('"mismo_lote" va después de la primera compra del vehículo en el mismo mensaje');
    end if;
    if b->>'type' in ('compra_vehiculo','compra_mercaderia') then hay_lote := true; end if;
    res := res || jsonb_build_array(b);
  end loop;
  return res;
end $function$;

-- Una compra sobre un lote existente suma su monto al costo del lote.
create or replace function finance._insert_tx(b jsonb, p_draft uuid, p_idx integer, p_user bigint, p_reverses bigint default null::bigint)
 returns bigint
 language plpgsql
 set search_path to ''
as $function$
declare tx_id bigint; v_lot int := nullif(b->>'lot_id','')::int; pr jsonb; v_st text;
begin
  if jsonb_typeof(b->'lot_new') = 'object' then
    insert into finance.lots(entity,name,kind,purchase_cost,estimated_value,purchased_on)
    values (b->>'entity', b->'lot_new'->>'name', b->'lot_new'->>'kind', (b->>'amount')::bigint,
            nullif(b->'lot_new'->>'estimated_value','')::bigint, (b->>'date')::date)
    returning id into v_lot;
  elsif b->>'type' in ('compra_vehiculo','compra_mercaderia') and v_lot is not null and p_reverses is null then
    select status into v_st from finance.lots where id = v_lot for update;
    if v_st is distinct from 'abierto' then perform finance._err(format('el lote #%s ya no está abierto', v_lot)); end if;
    update finance.lots set purchase_cost = purchase_cost + (b->>'amount')::bigint where id = v_lot;
  end if;
  insert into finance.transactions(occurred_on, op_type, description, payment_method, counterparty,
         lot_id, job_ref, draft_id, op_index, reverses_id, created_by)
  values ((b->>'date')::date, b->>'type', b->>'description', b->>'payment_method', b->>'counterparty',
          v_lot, b->>'job_ref', p_draft, p_idx, p_reverses, p_user)
  returning id into tx_id;
  for pr in select * from jsonb_array_elements(b->'postings') loop
    insert into finance.postings(transaction_id, account_id, amount)
    select tx_id, a.id, (pr->>'amount')::bigint from finance.accounts a where a.code = pr->>'account';
    if not found then perform finance._err('cuenta inexistente '||(pr->>'account')); end if;
  end loop;
  return tx_id;
end $function$;

create or replace function finance._confirm_core(p_draft uuid, p_user bigint)
 returns jsonb
 language plpgsql
 set search_path to ''
as $function$
declare dr finance.drafts; ids bigint[] := '{}'; b jsonb; i int := 0; t finance.transactions;
        cc finance.cash_counts; a finance.accounts; adj finance.accounts; v_id bigint; res jsonb;
        v_last_lot int; v_monto bigint; v_otras int;
begin
  select * into dr from finance.drafts where id = p_draft for update;
  if not found then perform finance._err('borrador inexistente'); end if;
  if dr.telegram_user_id <> p_user then perform finance._err('ese borrador no es tuyo'); end if;
  if dr.status = 'confirmed' then return dr.result || jsonb_build_object('already', true); end if;
  if dr.status <> 'pending' then perform finance._err(format('el borrador está %s', dr.status)); end if;
  if dr.expires_at < now() then
    perform finance._err('el borrador expiró (30 min). Envía el mensaje de nuevo');
  end if;

  if dr.kind = 'operations' then
    for b in select * from jsonb_array_elements(finance.preview_ops(dr.payload->'operations')) loop
      if coalesce((b->>'lot_join_prev')::boolean, false) then
        b := jsonb_set(b, '{lot_id}', to_jsonb(v_last_lot));
      end if;
      v_id := finance._insert_tx(b, dr.id, i, p_user);
      ids := ids || v_id;
      if b->>'type' in ('compra_vehiculo','compra_mercaderia') then
        select lot_id into v_last_lot from finance.transactions where id = v_id;
      end if;
      i := i + 1;
    end loop;
  elsif dr.kind = 'reverse' then
    select * into t from finance.transactions where id = (dr.payload->>'transaction_id')::bigint;
    if exists (select 1 from finance.transactions where reverses_id = t.id) then perform finance._err('ya fue anulada'); end if;
    if t.op_type in ('compra_vehiculo','compra_mercaderia')
       and exists (select 1 from finance.transactions x where x.lot_id = t.lot_id and x.id <> t.id and x.reverses_id is null
                   and x.op_type not in ('compra_vehiculo','compra_mercaderia')
                   and not exists (select 1 from finance.transactions r where r.reverses_id = x.id)) then
      perform finance._err('el lote tiene ventas registradas; anula primero esas ventas');
    end if;
    insert into finance.transactions(occurred_on, op_type, description, payment_method, counterparty, lot_id, job_ref, draft_id, op_index, reverses_id, created_by)
    values (finance._today(), t.op_type, 'ANULA #'||t.id||': '||t.description, t.payment_method, t.counterparty, t.lot_id, t.job_ref, dr.id, 0, t.id, p_user)
    returning id into v_id;
    insert into finance.postings(transaction_id, account_id, amount)
      select v_id, account_id, -amount from finance.postings where transaction_id = t.id;
    if t.op_type in ('compra_vehiculo','compra_mercaderia') then
      select count(*) into v_otras from finance.transactions x
       where x.lot_id = t.lot_id and x.id <> t.id and x.reverses_id is null
         and x.op_type in ('compra_vehiculo','compra_mercaderia')
         and not exists (select 1 from finance.transactions r where r.reverses_id = x.id);
      if v_otras = 0 then
        update finance.lots set status = 'anulado' where id = t.lot_id;
      else
        select coalesce(sum(po.amount),0) into v_monto
          from finance.postings po join finance.accounts ac on ac.id = po.account_id
         where po.transaction_id = t.id and ac.role = 'inventory';
        update finance.lots set purchase_cost = purchase_cost - v_monto where id = t.lot_id;
      end if;
    end if;
    ids := array[v_id];
  elsif dr.kind = 'cash_adjust' then
    select * into cc from finance.cash_counts where id = (dr.payload->>'cash_count_id')::int for update;
    if cc.adjustment_tx_id is not null then perform finance._err('ese conteo ya fue ajustado'); end if;
    select * into a from finance.accounts where id = cc.account_id;
    adj := finance._acct(a.entity, 'cash_adjustment');
    v_id := finance._insert_tx(jsonb_build_object(
      'date', finance._today(), 'type', 'ajuste_caja',
      'description', format('Ajuste por cuadre de caja #%s (contado %s, esperado %s)', cc.id, cc.counted_amount, cc.expected_amount),
      'payment_method', null, 'entity', a.entity,
      'postings', jsonb_build_array(finance._p(a, cc.difference), finance._p(adj, -cc.difference))), dr.id, 0, p_user);
    update finance.cash_counts set adjustment_tx_id = v_id where id = cc.id;
    ids := array[v_id];
  elsif dr.kind = 'lot_update' then
    update finance.lots set estimated_value = (dr.payload->>'estimated_value')::numeric::bigint where id = (dr.payload->>'lot_id')::int;
  end if;

  res := jsonb_build_object('transaction_ids', to_jsonb(ids),
    'verified', (select count(*) from finance.transactions where id = any(ids)) = coalesce(array_length(ids,1),0),
    'postings', (select coalesce(jsonb_agg(jsonb_build_object('tx',po.transaction_id,'account',a2.code,'amount',po.amount) order by po.id),'[]')
                   from finance.postings po join finance.accounts a2 on a2.id = po.account_id where po.transaction_id = any(ids)));
  update finance.drafts set status = 'confirmed', decided_at = now(), result = res where id = dr.id;
  insert into finance.audit_log(actor, action, detail) values (p_user, 'draft_confirmed', jsonb_build_object('draft', dr.id, 'result', res));
  return res;
end $function$;
