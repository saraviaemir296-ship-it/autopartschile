-- Prueba de solo lectura del emparejador caja → inventario (SV-0300).
-- Se corre contra la base real: crea la función nueva en pg_temp (vive solo en esta sesión) y no escribe nada.
-- Esperado: (a) 'Culata con VVT Suzuki SX4 negro' NO propone ninguna culata 'sin VVT';
--           (b) de las ventas ya aprobadas y ejecutadas, la versión nueva sigue proponiendo las mismas piezas (0 perdidas).

create or replace function pg_temp.cvc_nueva(p_desc text, solo_activas boolean default true)
 returns jsonb
 language plpgsql
 stable
as $function$
declare
  d text := public.txt_norm(coalesce(p_desc,''));
  v_cc text; cabeza text; conect text[] := array['con','sin','del','de','la','el','los','las','un','una','par','dos','tres','juego','kit'];
  seg text; segs text[]; out jsonb := '[]'::jsonb; cand jsonb; n int; v_marca text; v_modelo text; v_color text;
  contra text[];
  stop text[] := array['para','auto','autos','repuesto','repuestos','venta','sitio','web','lote','cliente','completo','completa','original','usado','usada','parte','total','efectivo','transferencia','monto','estimado','dentro','comprado','antes','sistema','mecanico','mecanica','automatico','automatica','japones','indio','bencinera','diesel','puertas','sedan','hatchback','version','anula','corrige','pendiente','pendientes','pago','viajes','viaje','comision','tercero','envio','internacional','bolivia','descuento','lista','vendido','vendida','entrega'];
  marcas text[] := array['suzuki','chevrolet','kia','hyundai','peugeot','audi','jeep','nissan','toyota','ford','mazda','honda','renault','citroen','fiat','volkswagen','mitsubishi','subaru','bmw','mercedes','ssangyong','chery','jac','changan','geely','haval','dodge','isuzu','opel','seat','skoda','volvo'];
  modelos text[] := array['baleno','alto','celerio','swift','dzire','sx4','s-cross','scross','vitara','nomade','ciaz','ignis','spresso','s-presso','ertiga','jimny','apv','aerio','mastervan','morning','rio','cerato','sportage','optima','picanto','accent','elantra','tucson','santa fe','i10','i20','spark','sail','aveo','cruze','tracker','dmax','d-max','captiva','orlando','corsa','sonic','onix','208','308','partner','a4','a3','cherokee','versa','march','tiida','qashqai','yaris','corolla','hilux','rav4','fiesta','focus','ranger','ecosport','civic','fit','cr-v','kwid','duster','logan','sandero','lumina'];
  colores text[] := array['rojo','roja','azul','gris','negro','negra','blanco','blanca','plata','plateado','plateada','verde','amarillo','amarilla','cafe','dorado','rosado','rosada','burdeo','celeste','naranjo','naranja','beige'];
begin
  -- no son ventas de piezas propias: anulaciones, comisiones por terceros, viajes de grúa
  if d = '' or d ~ '^anula' or d ~ '\m(comision|tercero|grua|viaje|viajes)\M' then return out; end if;
  select m into v_marca from unnest(marcas) m where d ~ ('\m' || m || '\M') order by position(m in d) limit 1;
  select m into v_modelo from unnest(modelos) m where d ~ ('\m' || replace(m, '-', '[- ]?') || '\M') order by length(m) desc limit 1;
  v_cc := substring(d from '\m(\d\.\d)\M');
  select m into v_color from unnest(colores) m where d ~ ('\m' || m || '\M') limit 1;
  -- "con X" en la descripción excluye piezas "sin X", y al revés
  select coalesce(array_agg(case when r[1] = 'con' then 'sin ' else 'con ' end || r[2]), '{}')
    into contra from regexp_matches(d, '\m(con|sin)\s+([[:alnum:]]{2,})', 'g') r;
  segs := regexp_split_to_array(regexp_replace(d, '\s+y\s+', ',', 'g'), '\s*[,;:()—]\s*|\s+-\s+');
  foreach seg in array segs loop
    select w into cabeza from regexp_split_to_table(btrim(regexp_replace(seg, '[^[:alnum:] ]', ' ', 'g')), '\s+') with ordinality t(w, i)
     where length(w) >= 3 and w !~ '\d' and w <> all(stop) and w <> all(marcas) and w <> all(colores) and w <> all(conect)
       and replace(w,'-','') <> all(array(select replace(x,'-','') from unnest(modelos) x))
     order by i limit 1;
    with pw as (
      select distinct public.stem_es(w) w from regexp_split_to_table(regexp_replace(seg, '[^[:alnum:] ]', ' ', 'g'), '\s+') w
       where length(w) >= 4 and w !~ '\d' and w <> all(stop) and w <> all(marcas) and w <> all(colores)
         and replace(w,'-','') <> all(array(select replace(x,'-','') from unnest(modelos) x))
    ),
    cands as (
      select p.id, p.sku, p.name, p.price_sale, v.color vcolor,
             (select count(*) from pw where public.txt_norm(p.name) like '%' || w || '%') pz,
             (select count(*) from pw) pz_total,
             (v_modelo is null or public.txt_norm(p.name || ' ' || coalesce(p.vehicle_compatibility::text,'') || ' ' || coalesce(v.modelo,'')) like '%' || replace(v_modelo,'-','') || '%'
                             or public.txt_norm(replace(p.name,'-','')) like '%' || replace(v_modelo,'-','') || '%') modelo_ok,
             (v_color is not null and v.color is not null and public.txt_norm(v.color) like left(v_color, 4) || '%') color_ok,
             exists (select 1 from unnest(contra) c where public.txt_norm(p.name) ~ ('\m' || c || '\M')) contradice
        from products p left join vehiculos v on v.id = p.vehiculo_id
       where p.deleted_at is null and (not solo_activas or (p.is_active and coalesce(p.stock,0) > 0 and p.part_status not in ('vendida','no_disponible')))
    )
    select jsonb_agg(jsonb_build_object('id', id, 'sku', sku, 'nombre', name, 'precio', price_sale, 'pieza', pz, 'de', pz_total, 'color_ok', color_ok) order by pz desc, color_ok desc, price_sale desc), count(*)
      into cand, n
      from (select * from cands where pz_total > 0 and pz >= greatest(1, ceil(pz_total * 0.6)) and modelo_ok
                         and not contradice
                         and (v_cc is null or substring(public.txt_norm(name) from '\m(\d\.\d)\M') is null or substring(public.txt_norm(name) from '\m(\d\.\d)\M') = v_cc)
                         and (cabeza is null or public.txt_norm(name) ~ ('\m' || left(public.stem_es(cabeza), greatest(3, length(public.stem_es(cabeza)))))) order by pz desc, color_ok desc, price_sale desc limit 3) x;
    if n > 0 then
      out := out || jsonb_build_object('segmento', btrim(seg), 'candidatos', cand,
               'unico', (n = 1 or ((cand->0->>'pieza')::int = (cand->0->>'de')::int and ((cand->1->>'pieza')::int < (cand->0->>'pieza')::int or ((cand->0->>'color_ok')::boolean and not (cand->1->>'color_ok')::boolean)))));
    end if;
  end loop;
  return out;
end $function$;

-- (a) caso del 15-12 · (b) regresión: piezas de ventas ejecutadas que la versión nueva deja de proponer (debe ser 0)
-- Resultado 15-12: a_con_vvt ok=true · b_regresion total=23 perdidas=0
select 'a_con_vvt' caso,
  not exists (select 1 from jsonb_array_elements(pg_temp.cvc_nueva('Culata con VVT Suzuki SX4 negro', false)) e, jsonb_array_elements(e->'candidatos') k
              join products p on p.id = (k->>'id')::bigint where public.txt_norm(p.name) ~ '\msin vvt\M') ok, null::bigint total, null::bigint perdidas
union all
select 'b_regresion', null, count(*), count(*) filter (where not exists (select 1 from jsonb_array_elements(pg_temp.cvc_nueva(descr, false)) e, jsonb_array_elements(e->'candidatos') k where (k->>'id')::bigint = pid))
  from (select a.entrada->>'descripcion' descr, pid::bigint pid from agente_tareas a
          cross join lateral jsonb_array_elements_text(coalesce(a.salida->'product_ids','[]')) pid
         where a.agente = 'finanzas' and a.accion = 'marcar_vendida' and a.estado_aprobacion = 'ejecutada') ap;
