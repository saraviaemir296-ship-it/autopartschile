-- Esquema mínimo del motor de caja para probar en un Postgres LOCAL y desechable (nunca producción).
-- Tablas con las mismas columnas que finance.*, cuentas de prueba (no son las reales) y las
-- funciones auxiliares copiadas tal cual de producción. Las funciones que cambia la migración
-- 20261221a se cargan desde la migración.
create extension if not exists pgcrypto;
create schema finance;

create table finance.entities (code text primary key, name text not null);
create table finance.accounts (id serial primary key, entity text not null, code text not null unique, name text not null,
  type text not null, role text not null, category text, is_money bool not null default false, active bool not null default true);
create table finance.lots (id serial primary key, entity text not null default 'DES', name text not null, kind text not null,
  purchase_cost int8 not null, estimated_value int8, purchased_on date not null, status text not null default 'abierto',
  vehiculo_id int8, notes text, created_at timestamptz not null default now());
create table finance.transactions (id bigserial primary key, occurred_on date not null, op_type text not null, description text not null,
  payment_method text, counterparty text, lot_id int4, job_ref text, draft_id uuid, op_index int4, reverses_id int8,
  created_by int8 not null, created_at timestamptz not null default now());
create table finance.postings (id bigserial primary key, transaction_id int8 not null, account_id int4 not null, amount int8 not null);
create table finance.drafts (id uuid primary key default gen_random_uuid(), telegram_user_id int8 not null, chat_id int8 not null,
  kind text not null, payload jsonb not null, preview jsonb, status text not null default 'pending',
  created_at timestamptz not null default now(), expires_at timestamptz not null default now() + interval '30 minutes',
  decided_at timestamptz, result jsonb);
create table finance.audit_log (id bigserial primary key, at timestamptz not null default now(), actor int8, action text not null, detail jsonb);
create table finance.cash_counts (id serial primary key, account_id int, counted_amount int8, expected_amount int8, difference int8, adjustment_tx_id int8);

insert into finance.entities values ('DES','Desarmaduría'),('PER','Personal');
insert into finance.accounts(entity,code,name,type,role,category,is_money) values
 ('DES','T-CAJA','caja','asset','cash',null,true),
 ('DES','T-BANCO','banco','asset','bank',null,true),
 ('DES','T-INV','inventario','asset','inventory',null,false),
 ('DES','T-VENTAS','ventas','revenue','revenue','ventas',false),
 ('DES','T-COGS','costo','expense','cogs',null,false),
 ('DES','T-GOTROS','otros','expense','expense','otros',false);

create function finance._err(msg text) returns void language plpgsql set search_path to '' as
$$ begin raise exception 'FIN: %', msg using errcode = 'P0001'; end $$;
create function finance._today() returns date language sql stable set search_path to '' as
$$ select (now() at time zone 'America/Santiago')::date $$;
create function finance._acct(p_entity text, p_role text, p_category text default null) returns finance.accounts
language plpgsql stable set search_path to '' as $$
declare a finance.accounts;
begin
  select * into a from finance.accounts where entity = p_entity and role = p_role and active
     and coalesce(category,'') = coalesce(p_category,'');
  if not found then perform finance._err(format('no existe cuenta %s%s para %s', p_role, coalesce(' / '||p_category,''), p_entity)); end if;
  return a;
end $$;
create function finance._cat_acct(p_entity text, p_role text, p_cat text, p_default text) returns finance.accounts
language plpgsql stable set search_path to '' as $$
declare acct finance.accounts;
begin
  select * into acct from finance.accounts where entity = p_entity and role = p_role and category = lower(coalesce(p_cat, p_default)) and active;
  if not found then acct := finance._acct(p_entity, p_role, p_default); end if;
  return acct;
end $$;
create function finance._money(p_entity text, p_pm text) returns finance.accounts language plpgsql stable set search_path to '' as $$
declare r text;
begin
  r := case lower(coalesce(p_pm,'')) when 'efectivo' then 'cash' when 'transferencia' then 'bank' when 'debito' then 'bank'
         when 'webpay' then 'bank' when 'mercadopago' then 'wallet' when 'tarjeta_credito' then 'card' when 'inversion' then 'investment' else null end;
  if r is null then perform finance._err(format('medio de pago inválido o faltante: "%s"', coalesce(p_pm,''))); end if;
  return finance._acct(p_entity, r, null);
end $$;
create function finance._p(a finance.accounts, amt bigint) returns jsonb language sql immutable set search_path to '' as
$$ select jsonb_build_object('account', a.code, 'entity', a.entity, 'name', a.name, 'amount', amt) $$;
-- build_postings en producción solo desvía saldo_inicial / inventario_inicial; el resto va a _build_core.
create function finance.build_postings(op jsonb) returns jsonb language plpgsql stable set search_path to '' as
$$ begin return finance._build_core(op); end $$;

create function finance._check_balanced() returns trigger language plpgsql set search_path to '' as $$
declare bad record;
begin
  select p.transaction_id, a.entity, sum(p.amount) s into bad from finance.postings p join finance.accounts a on a.id = p.account_id
  where p.transaction_id = new.transaction_id group by p.transaction_id, a.entity having sum(p.amount) <> 0 limit 1;
  if found then raise exception 'FIN: transacción % descuadrada en % (%)', bad.transaction_id, bad.entity, bad.s; end if;
  return null;
end $$;
create function finance._immutable() returns trigger language plpgsql set search_path to '' as
$$ begin raise exception 'FIN: los registros contables son inmutables; usa un reverso'; end $$;
create constraint trigger postings_balanced after insert on finance.postings deferrable initially deferred
  for each row execute function finance._check_balanced();
create trigger postings_immutable before delete or update on finance.postings for each row execute function finance._immutable();
create trigger transactions_immutable before delete or update on finance.transactions for each row execute function finance._immutable();

-- Ayuda de prueba: crea un borrador y lo confirma, como hace el bot.
create function public.anotar(ops jsonb) returns jsonb language plpgsql as $$
declare d uuid;
begin
  insert into finance.drafts(telegram_user_id, chat_id, kind, payload) values (1, 1, 'operations', jsonb_build_object('operations', ops)) returning id into d;
  return finance._confirm_core(d, 1);
end $$;
create function public.anular(tx bigint) returns jsonb language plpgsql as $$
declare d uuid;
begin
  insert into finance.drafts(telegram_user_id, chat_id, kind, payload) values (1, 1, 'reverse', jsonb_build_object('transaction_id', tx)) returning id into d;
  return finance._confirm_core(d, 1);
end $$;
