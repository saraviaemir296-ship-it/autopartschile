\set QUIET on
create or replace function pg_temp.ok(c boolean, msg text) returns void language plpgsql as $$
begin if c then raise notice 'OK: %', msg; else raise notice 'FALLA: %', msg; end if; end $$;

-- Crear: sin admin falla, con admin funciona
do $$ begin perform public.cupon_crear('PRUEBA-1', 10); perform pg_temp.ok(false, 'crear sin admin debió fallar');
exception when others then perform pg_temp.ok(sqlerrm = 'no autorizado', 'crear sin admin falla'); end $$;
set test.admin = 'si';
select pg_temp.ok(public.cupon_crear(' sar-x7k2 ', 10, 1, null, 'nota', ' Cliente@Correo.CL ') = 'SAR-X7K2', 'crear normaliza código');
select pg_temp.ok((select email from cupones where codigo='SAR-X7K2') = 'cliente@correo.cl', 'email en minúscula');
do $$ begin perform public.cupon_crear('MAL', 10); perform pg_temp.ok(false,'código corto debió fallar'); exception when check_violation then perform pg_temp.ok(true,'código corto rechazado'); end $$;
do $$ begin perform public.cupon_crear('TOPE-50', 50); perform pg_temp.ok(false,'50% debió fallar'); exception when check_violation then perform pg_temp.ok(true,'porcentaje > 30 rechazado'); end $$;
select public.cupon_crear('LIBRE-20', 20, 2);
select pg_temp.ok(public.cupon_crear(null, 5) ~ '^SAR-[A-HJ-NP-Z2-9]{8}$', 'sin código: genera uno aleatorio de 8');
select pg_temp.ok(public.cupon_crear('', 5) <> public.cupon_crear('', 5), 'códigos generados distintos');
select public.cupon_crear('VENCIDO-1', 10, 1, now() - interval '1 minute');
insert into cupones(codigo, porcentaje, activo) values ('APAGADO-1', 10, false);
reset test.admin;

-- Consultar
select pg_temp.ok((public.cupon_consultar('sar-x7k2', 'cliente@correo.cl')->>'porcentaje')::int = 10, 'válido para su email');
select pg_temp.ok((public.cupon_consultar('SAR-X7K2', 'otro@correo.cl')->>'valido')::boolean = false, 'otro email: no válido');
select pg_temp.ok((public.cupon_consultar('SAR-X7K2', null)->>'valido')::boolean = false, 'sin email: no válido');
select pg_temp.ok((public.cupon_consultar('LIBRE-20')->>'valido')::boolean, 'cupón sin email: válido para cualquiera');
select pg_temp.ok((public.cupon_consultar('VENCIDO-1')->>'valido')::boolean = false, 'vencido: no válido');
select pg_temp.ok((public.cupon_consultar('APAGADO-1')->>'valido')::boolean = false, 'inactivo: no válido');
select pg_temp.ok((public.cupon_consultar('NO-EXISTE')->>'valido')::boolean = false, 'inexistente: no válido');
select pg_temp.ok((public.cupon_consultar('x'' or 1=1 --')->>'valido')::boolean = false, 'texto raro: no válido');
select pg_temp.ok(public.cupon_consultar('NO-EXISTE') = public.cupon_consultar('SAR-X7K2','otro@correo.cl'), 'no distingue inexistente de email ajeno');

-- Usos
insert into orders(status, cupon_codigo) values ('cancelled', 'LIBRE-20');
select pg_temp.ok(public.cupon_usos('LIBRE-20') = 0, 'cancelado no cuenta');
insert into orders(status, cupon_codigo, created_at) values ('pending', 'LIBRE-20', now() - interval '2 hours');
select pg_temp.ok(public.cupon_usos('LIBRE-20') = 0, 'pendiente viejo no cuenta');
insert into orders(status, cupon_codigo) values ('pending', 'LIBRE-20');
select pg_temp.ok(public.cupon_usos('LIBRE-20') = 1, 'pendiente reciente cuenta');
insert into orders(status, cupon_codigo) values ('completed', 'LIBRE-20');
select pg_temp.ok(public.cupon_usos('LIBRE-20') = 2 and (public.cupon_consultar('LIBRE-20')->>'valido')::boolean = false, 'agotado tras 2 usos');
insert into orders(status, cupon_codigo, created_at, mp_payment_id) values ('pending', 'SAR-X7K2', now() - interval '2 hours', '555');
select pg_temp.ok((public.cupon_consultar('SAR-X7K2','cliente@correo.cl')->>'valido')::boolean = false, 'pendiente viejo con pago MP iniciado ocupa el cupón');
update orders set status = 'completed' where mp_payment_id = '555';
select pg_temp.ok((public.cupon_consultar('SAR-X7K2','cliente@correo.cl')->>'valido')::boolean = false, 'uso único consumido');

-- Permisos
set role anon;
do $$ begin perform 1 from public.cupones; perform pg_temp.ok(false,'anon leyó la tabla'); exception when insufficient_privilege then perform pg_temp.ok(true,'anon no lee la tabla'); end $$;
do $$ begin perform public.cupon_usos('LIBRE-20'); perform pg_temp.ok(false,'anon llamó cupon_usos'); exception when insufficient_privilege then perform pg_temp.ok(true,'anon no llama cupon_usos'); end $$;
do $$ begin perform public.cupon_crear('ANON-123', 10); perform pg_temp.ok(false,'anon creó'); exception when insufficient_privilege then perform pg_temp.ok(true,'anon no crea cupones'); end $$;
select pg_temp.ok((public.cupon_consultar('NO-EXISTE')->>'valido') = 'false', 'anon sí puede consultar');
reset role;
