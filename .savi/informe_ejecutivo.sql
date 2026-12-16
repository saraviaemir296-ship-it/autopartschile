-- Informe ejecutivo diario — Desarmaduría Saravia (entidad DES). Solo lectura.
-- Libro de doble partida: ingresos se registran en negativo (haber); por eso ventas = -sum(amount).
with hoy as (select (now() at time zone 'America/Santiago')::date d),
per as (select d, date_trunc('week', d)::date sem, date_trunc('month', d)::date mes from hoy),
mov as (
  select t.id, t.occurred_on, t.op_type, t.lot_id, a.type, a.role, coalesce(a.category,'') cat, a.is_money, p.amount
  from finance.postings p join finance.accounts a on a.id = p.account_id join finance.transactions t on t.id = p.transaction_id
  where a.entity = 'DES' and t.reverses_id is null
    and not exists (select 1 from finance.transactions r where r.reverses_id = t.id)
),
lotes as (
  select l.id, coalesce(v.marca || ' ' || v.modelo || ' #' || v.id, 'lote ' || l.id || ' (sin auto asignado)') auto, l.purchase_cost costo, l.purchased_on,
         coalesce(-sum(m.amount) filter (where m.type = 'income' and m.cat = 'ventas'), 0) vendido
  from finance.lots l left join vehiculos v on v.id = l.vehiculo_id left join mov m on m.lot_id = l.id
  where l.entity = 'DES' and l.status = 'abierto' group by 1, 2, 3, 4
)
select orden, metrica, valor, nota from (
  select 1 orden, 'Ventas hoy' metrica, coalesce(-sum(amount) filter (where occurred_on = (select d from per)), 0) valor, 'caja registrada' nota from mov where type='income' and cat='ventas'
  union all select 2, 'Ventas semana (desde lunes)', -sum(amount) filter (where occurred_on >= (select sem from per)), null from mov where type='income' and cat='ventas'
  union all select 3, 'Ventas mes', -sum(amount) filter (where occurred_on >= (select mes from per)), null from mov where type='income' and cat='ventas'
  union all select 4, 'N.º ventas mes', count(distinct id) filter (where occurred_on >= (select mes from per)), null from mov where type='income' and cat='ventas'
  union all select 5, 'Gastos registrados mes', sum(amount) filter (where occurred_on >= (select mes from per)), 'sin compra de autos' from mov where type='expense'
  union all select 6, 'Ventas menos gastos registrados (mes)',
     (select -sum(amount) from mov where type='income' and cat='ventas' and occurred_on >= (select mes from per))
   - (select coalesce(sum(amount),0) from mov where type='expense' and occurred_on >= (select mes from per)),
     'NO es utilidad: falta costo de lo vendido'
  union all select 7, 'Dinero disponible (caja+banco+billetera)', sum(amount), 'saldo según registros' from mov where is_money
  union all select 8, 'Capital en autos comprados (costo)', sum(amount), 'inventario valorizado, no es plata' from mov where role='inventory'
  union all select 9, 'Por cobrar', sum(amount), null from mov where role='receivable'
  union all select 10, 'Retiros del dueño (mes)', sum(amount) filter (where occurred_on >= (select mes from per)), null from mov where role='draws'
  union all select 11, 'Ventas mes sin auto asignado', -sum(amount) filter (where occurred_on >= (select mes from per) and lot_id is null), 'no se sabe de qué auto salieron' from mov where type='income' and cat='ventas'
  union all select 12, 'Autos abiertos sin costo de compra', count(*) filter (where costo is null or costo = 0), null from lotes
  union all select 13, 'Gasto personal registrado (mes, entidad PER)',
     (select sum(p.amount) from finance.postings p join finance.accounts a on a.id=p.account_id join finance.transactions t on t.id=p.transaction_id
       where a.entity='PER' and a.type='expense' and t.occurred_on >= (select mes from per)), 'separado del negocio'
) x
union all
select 100 + row_number() over (order by vendido::numeric / nullif(costo,0) nulls first), 'Auto ' || auto || ' — vendido / costo',
       vendido, case when costo > 0 then round(100.0 * vendido / costo) || '% recuperado de $' || costo || ', ' || (current_date - purchased_on) || ' días' else 'costo no medido' end
from lotes
order by 1;
