-- Pruebas del centro de garantías. Cada bloque imprime OK o aborta con el caso que falló.
\set ON_ERROR_STOP 1
set client_min_messages = warning;

create or replace function public.t_error(p_sql text, p_frag text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if position(lower(p_frag) in lower(sqlerrm)) = 0 then
      raise exception 'FALLÓ: se esperaba error con «%», vino «%» en: %', p_frag, sqlerrm, p_sql;
    end if;
    return;
  end;
  raise exception 'FALLÓ: no hubo error (se esperaba «%») en: %', p_frag, p_sql;
end $$;
grant execute on function public.t_error(text, text) to public;
create or replace function public.t_ok(p_cond boolean, p_caso text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'FALLÓ: %', p_caso; end if;
  raise notice 'OK  %', p_caso;
end $$;
grant execute on function public.t_ok(boolean, text) to public;
set client_min_messages = notice;

create temp table t_res(k text primary key, v jsonb);
grant all on t_res to public;

-- ===================== cliente anónimo
set role anon;
insert into t_res values ('a', public.garantia_crear_publica(jsonb_build_object(
  'nombre','Cliente Uno','telefono','+56 9 1111 2222','motivo','no_funciona',
  'descripcion','El motor no parte','numero_orden','99','fecha_recepcion', (current_date - 3)::text,
  'idem_key','idem-aaaaaaaaaaaaaaaa')));
select t_ok((select v->>'folio' from t_res where k='a') ~ '^GAR-20[0-9]{2}-0001$', 'folio GAR-AAAA-0001');
select t_ok((select v->>'codigo' from t_res where k='a') ~ '^[A-HJKMNP-Z2-9]{10}$', 'código de 10 caracteres sin ambiguos');
insert into t_res values ('a2', public.garantia_crear_publica(jsonb_build_object(
  'nombre','Cliente Uno','telefono','+56 9 1111 2222','motivo','no_funciona',
  'descripcion','El motor no parte','idem_key','idem-aaaaaaaaaaaaaaaa')));
select t_ok((select (v->>'duplicado')::boolean and v->>'folio' = (select v->>'folio' from t_res where k='a') from t_res where k='a2'),
            'reintento con la misma clave no duplica');
select t_ok(public.garantia_crear_publica(jsonb_build_object('nombre','Sin Fotos','email','x@y.cl',
            'descripcion','No me sirvió'))->>'folio' like 'GAR-%', 'sin cuenta, sin fotos ni datos técnicos: se acepta');
select t_error($$select public.garantia_crear_publica('{"nombre":"Ana","descripcion":"falla"}')$$, 'teléfono o un correo');
select t_error($$select public.garantia_crear_publica('{"nombre":"Ana","email":"no-es-correo","descripcion":"falla x"}')$$, 'Correo inválido');
select t_error($$select public.garantia_crear_publica('{"nombre":"Ana","email":"a@b.cl","descripcion":"falla x","fecha_recepcion":"2999-01-01"}')$$, 'Fecha inválida');
select t_error('select * from public.garantia_solicitudes', 'permission denied');
select t_error('select * from public.garantia_eventos', 'permission denied');
select t_error($$update public.garantia_solicitudes set estado='cerrada'$$, 'permission denied');
select t_error($$select public.garantia_cambiar_estado(1,'cerrada','porque sí')$$, 'permission denied');
select t_error($$select public.garantia_siguiente_folio()$$, 'permission denied');
-- seguimiento
select t_ok((public.garantia_estado_publico((select v->>'folio' from t_res where k='a'),
                                           (select v->>'codigo' from t_res where k='a'))->>'encontrada')::boolean,
            'folio + código correcto: encuentra');
select t_ok(not (public.garantia_estado_publico((select v->>'folio' from t_res where k='a'), 'AAAAAAAAAA')->>'encontrada')::boolean,
            'código incorrecto: no encuentra');
select t_ok(not (public.garantia_estado_publico('99', '')->>'encontrada')::boolean, 'número de orden solo: no basta');
select t_ok(not (public.garantia_estado_publico((select v->>'folio' from t_res where k='a'), null)->>'encontrada')::boolean,
            'código vacío: no encuentra');
-- anti-abuso por teléfono
select null from public.garantia_crear_publica(jsonb_build_object('nombre','Cliente Uno','telefono','+56911112222','descripcion','otra cosa más'));
select null from public.garantia_crear_publica(jsonb_build_object('nombre','Cliente Uno','telefono','+56911112222','descripcion','otra cosa más 2'));
select t_error($$select public.garantia_crear_publica('{"nombre":"Cliente Uno","telefono":"+56911112222","descripcion":"cuarta vez"}')$$,
               'Ya recibimos');
reset role;

-- ===================== usuario autenticado que no es administrador
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select t_ok((select count(*) from public.garantia_solicitudes) = 0, 'no-admin autenticado no ve solicitudes');
select t_error($$select public.garantia_cambiar_estado(1,'en_evaluacion','revisando caso')$$, 'No autorizado');
select t_error($$select public.garantia_crear_admin('{"nombre":"x","telefono":"12345678","descripcion":"hola hola"}')$$, 'No autorizado');
reset role;

-- ===================== proceso automático sin sesión humana (service_role / agente)
reset request.jwt.claim.sub;
select t_error($$select public.garantia_cambiar_estado(1,'garantia_aprobada','aprobado por agente')$$, 'No autorizado');
select t_error($$select public.garantia_reembolso_verificado(1,'autorizar',1000,'agente autoriza')$$, 'No autorizado');

-- ===================== administrador humano
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select t_ok((select count(*) from public.garantia_solicitudes) = 4, 'admin ve las 4 solicitudes');
select t_error($$update public.garantia_solicitudes set estado='cerrada' where id=1$$, 'solo cambia mediante');
select t_error($$update public.garantia_solicitudes set retracto_hasta=current_date+100 where id=1$$, 'solo cambia mediante');
select t_error($$delete from public.garantia_solicitudes where id=1$$, 'permission denied');
update public.garantia_solicitudes set precio_venta = 100000 where id = 1;
select t_ok((select precio_venta from public.garantia_solicitudes where id=1) = 100000, 'admin edita datos no protegidos');

select public.garantia_cambiar_estado(1, 'en_evaluacion', 'Revisando fotos', 'Estamos revisando su caso');
select t_ok((select count(*) from public.garantia_eventos where solicitud_id=1 and tipo='cambio_estado'
              and estado_anterior='recibida' and estado_nuevo='en_evaluacion' and actor is not null) = 1,
            'cambio de estado registra fecha, usuario, estado anterior, nuevo y motivo');
select t_error($$select public.garantia_cambiar_estado(1,'en_diagnostico','')$$, 'motivo');
select t_error($$select public.garantia_cambiar_estado(1,'garantia_aprobada','funciona mal')$$, 'clasifique el derecho');
update public.garantia_solicitudes set tipo_derecho = 'garantia_voluntaria' where id = 1;
select t_error($$select public.garantia_cambiar_estado(1,'rechazada_con_fundamento','no sirve')$$, 'fundamento concreto');
select t_error($$select public.garantia_cambiar_estado(1,'reembolso_pendiente','procede devolución')$$, 'reembolso propuesto');
select public.garantia_agregar_nota(1, 'Nota interna: el cliente parece haber instalado mal', false);

-- plazos legales
select public.garantia_fijar_compra(1, current_date - 3, 'usado', null, 'Guía de despacho Starken');
select t_ok((select retracto_hasta = current_date + 7 and garantia_legal_hasta is null from public.garantia_solicitudes where id=1),
            'usado: retracto 10 días desde recepción, sin garantía legal de 6 meses calculada');
select public.garantia_fijar_compra(1, current_date - 3, 'nuevo', false, 'Factura: pieza nueva; no se envió confirmación');
select t_ok((select retracto_hasta = current_date + 87
                and garantia_legal_hasta = (current_date - 3 + interval '6 months')::date from public.garantia_solicitudes where id=1),
            'nuevo sin confirmación escrita: retracto 90 días y garantía legal 6 meses');
select public.garantia_cambiar_estado(1, 'en_diagnostico', 'Pieza en taller');
select public.garantia_cambiar_estado(1, 'pendiente_decision', 'Diagnóstico listo');
select t_ok((select retracto_hasta = current_date + 87 from public.garantia_solicitudes where id=1),
            'cambiar el estado interno no altera los plazos legales');

-- reembolsos: solo registro, sin duplicados
select t_error($$select public.garantia_reembolso_verificado(1,'registrar_pagado',50000,'pagado por transferencia')$$, 'Primero debe autorizarse');
select t_error($$select public.garantia_reembolso_verificado(1,'autorizar',900000,'monto excesivo')$$, 'supera lo pagado');
select public.garantia_reembolso_verificado(1, 'autorizar', 80000, 'Devolución parcial acordada');
select t_error($$select public.garantia_reembolso_verificado(1,'autorizar',100000,'otra vez')$$, 'ya fue autorizado');
select t_error($$select public.garantia_reembolso_verificado(1,'registrar_pagado',90000,'pagado de más')$$, 'no puede superar');
select public.garantia_reembolso_verificado(1, 'registrar_pagado', 80000, 'Transferencia hecha por Emir', 'transferencia');
select t_error($$select public.garantia_reembolso_verificado(1,'registrar_pagado',100000,'duplicado')$$, 'ya está registrado');
update public.garantia_solicitudes set reembolso_propuesto = 100000 where id = 1;
select public.garantia_decidir(1, 'reembolso_pendiente', 'Devolución autorizada por falla de fábrica');
select public.garantia_cambiar_estado(1, 'cerrada', 'Caso resuelto');
select t_error($$select public.garantia_cambiar_estado(1,'en_evaluacion','reabrir directo')$$, 'solo puede reabrirse');

-- historial y evidencias
select t_error($$update public.garantia_eventos set detalle='x' where id=1$$, 'permission denied');
reset role;
select t_error($$update public.garantia_eventos set detalle='x' where id=1$$, 'solo agregado');
select t_error($$delete from public.garantia_eventos where id=1$$, 'solo agregado');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.garantia_evidencias(solicitud_id, registrada_por, tipo, origen, descripcion)
values (1, '11111111-1111-1111-1111-111111111111', 'video', 'WhatsApp 10-dic 15:02', 'Video del taller');
select t_error($$delete from public.garantia_evidencias where id=1$$, 'permission denied');
select t_error($$update public.garantia_evidencias set descripcion='otra' where id=1$$, 'solo puede anularse');
select t_error($$update public.garantia_evidencias set anulada=true where id=1$$, 'exige motivo');
update public.garantia_evidencias set anulada = true, anulada_motivo = 'Era de otro caso' where id = 1;
select t_error($$update public.garantia_evidencias set anulada_motivo='cambio' where id=1$$, 'solo puede anularse');
reset role;

-- lo que ve el cliente
set role anon;
select t_ok(
  (select bool_and(e->>'detalle' not like 'Nota interna%' and e->>'detalle' not like '%Transferencia hecha%')
     from jsonb_array_elements(public.garantia_estado_publico((select v->>'folio' from t_res where k='a'),
                                                              (select v->>'codigo' from t_res where k='a'))->'eventos') e),
  'el cliente no ve notas internas ni reembolsos');
select t_ok(
  (select not (j ? 'precio_venta' or j ? 'costo_pieza' or j ? 'reembolso_pagado' or j ? 'cliente_telefono')
     from (select public.garantia_estado_publico((select v->>'folio' from t_res where k='a'),
                                                 (select v->>'codigo' from t_res where k='a')) j) x),
  'la consulta pública no expone montos ni datos de contacto');
select t_ok((public.garantia_estado_publico((select v->>'folio' from t_res where k='a'),
             (select v->>'codigo' from t_res where k='a'))->'eventos') @> '[{"detalle":"Estamos revisando su caso"}]',
            'el cliente ve los mensajes marcados para él');
reset role;

-- políticas versionadas
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.garantia_politicas(version, creada_por, resumen_cambios, contenido)
values (1, '11111111-1111-1111-1111-111111111111', 'Primera versión', repeat('Texto de política. ', 5));
select t_error($$insert into public.garantia_politicas(version, creada_por, estado, resumen_cambios, contenido)
  values (9, '11111111-1111-1111-1111-111111111111', 'publicada', 'atajo', repeat('x', 30))$$, 'row-level security');
select t_error($$update public.garantia_politicas set estado='publicada' where version=1$$, 'solo cambia mediante');
select t_error($$select public.garantia_politica_mover((select id from public.garantia_politicas where version=1),'publicada')$$, 'no permitida');
select public.garantia_politica_mover((select id from public.garantia_politicas where version=1), 'pendiente_revision');
select t_error($$select public.garantia_politica_aprobar((select id from public.garantia_politicas where version=1),'si')$$, 'APRUEBO VERSION 1');
select t_error($$select public.garantia_politica_mover((select id from public.garantia_politicas where version=1),'aprobada','APRUEBO VERSION 1')$$, 'verificación humana');
select public.garantia_politica_aprobar((select id from public.garantia_politicas where version=1), 'APRUEBO VERSION 1');
select public.garantia_politica_mover((select id from public.garantia_politicas where version=1), 'publicada');
select t_error($$update public.garantia_politicas set contenido='cambiado a escondidas en producción' where version=1$$, 'Solo se edita el texto de un borrador');
select t_error($$delete from public.garantia_politicas where version=1$$, 'Solo se borran borradores');
insert into public.garantia_politicas(version, creada_por, resumen_cambios, contenido)
values (2, '11111111-1111-1111-1111-111111111111', 'Segunda versión', repeat('Texto nuevo. ', 5));
select public.garantia_politica_mover((select id from public.garantia_politicas where version=2), 'pendiente_revision');
select public.garantia_politica_aprobar((select id from public.garantia_politicas where version=2), 'APRUEBO VERSION 2');
select public.garantia_politica_mover((select id from public.garantia_politicas where version=2), 'publicada');
select t_ok((select string_agg(version||':'||estado, ',' order by version) from public.garantia_politicas) = '1:historica,2:publicada',
            'publicar v2 deja v1 como histórica (una sola publicada)');
reset role;
reset request.jwt.claim.sub;
select t_error($$select public.garantia_politica_mover(2,'publicada')$$, 'No autorizado');

-- nada toca inventario ni pedidos
select t_ok((select stock = 1 and price_sale = 500000 from public.products where id=1), 'productos intactos');
select t_ok((select total = 100000 from public.orders where id=1), 'pedidos intactos');
select t_ok((select count(*) from public.garantia_solicitudes where order_id is not null) = 0,
            'el número de orden declarado no se vincula solo');
\i fase3.sql
\echo 'TODAS LAS PRUEBAS OK'
