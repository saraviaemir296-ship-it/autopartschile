-- Pruebas de la fase 3 (protección). Se ejecuta al final de tests.sql.
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

-- decisiones: solo por la vía verificada
update public.garantia_solicitudes set tipo_derecho = 'garantia_voluntaria' where id = 2;
select t_error($$select public.garantia_cambiar_estado(2,'garantia_aprobada','aprobación directa sin verificar')$$, 'garantia_decidir');
select public.garantia_decidir(2, 'garantia_aprobada', 'Falla propia comprobada en banco de pruebas');
select t_ok((select verificacion is not null and verificacion->>'usuario' = '11111111-1111-1111-1111-111111111111'
               from public.garantia_eventos where solicitud_id = 2 and detalle like 'Decisión verificada%' limit 1),
            'la decisión queda con usuario, sesión, fecha e identificador de operación');
select t_error($$select public.garantia_reembolso(2,'autorizar',1000,'sin verificar')$$, 'permission denied');
reset role;

-- MFA reciente exigido
update public.garantia_config set valor = 'true' where clave = 'exigir_mfa_reciente';
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select t_error($$select public.garantia_decidir(2,'cambio_autorizado','Cambio por pieza equivalente')$$, 'código de seguridad');
set request.jwt.claims = '{"aal":"aal2","amr":[{"method":"password","timestamp":1}]}';
select t_error($$select public.garantia_decidir(2,'cambio_autorizado','Cambio por pieza equivalente')$$, 'código de seguridad');
select set_config('request.jwt.claims', jsonb_build_object('aal','aal2','session_id','s-1',
  'amr', jsonb_build_array(jsonb_build_object('method','totp','timestamp', extract(epoch from now())::bigint - 30)))::text, false);
select public.garantia_decidir(2, 'cambio_autorizado', 'Cambio por pieza equivalente');
select t_ok((select estado = 'cambio_autorizado' from public.garantia_solicitudes where id = 2), 'con código MFA reciente la decisión pasa');
select set_config('request.jwt.claims', jsonb_build_object('aal','aal2',
  'amr', jsonb_build_array(jsonb_build_object('method','totp','timestamp', extract(epoch from now())::bigint - 3600)))::text, false);
select t_error($$select public.garantia_decidir(2,'en_evaluacion','x')$$, 'código de seguridad');
select t_error($$select public.garantia_config_fijar('exigir_mfa_reciente','false','apagar desde la web')$$, 'código de seguridad');
select set_config('request.jwt.claims', jsonb_build_object('aal','aal2',
  'amr', jsonb_build_array(jsonb_build_object('method','totp','timestamp', extract(epoch from now())::bigint - 10)))::text, false);
select t_error($$select public.garantia_config_fijar('exigir_mfa_reciente','false','apagar desde la web')$$, 'solo desde el panel de Supabase');
reset request.jwt.claims;
reset role;
update public.garantia_config set valor = 'false' where clave = 'exigir_mfa_reciente';

-- escenario B: cerrar el formulario sin borrar nada
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select public.garantia_config_fijar('formulario_abierto', 'false', 'Mantención del módulo');
reset role;
set role anon;
select t_error($$select public.garantia_crear_publica('{"nombre":"Otra","email":"o@x.cl","descripcion":"falla grave"}')$$, 'WhatsApp');
select t_ok((public.garantia_formulario_estado()->>'abierto')::boolean = false, 'la página pública puede saber que está cerrado');
select t_ok((public.garantia_estado_publico((select v->>'folio' from t_res where k='a'), (select v->>'codigo' from t_res where k='a'))->>'encontrada')::boolean,
            'con el formulario cerrado los clientes siguen consultando su caso');
reset role;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select t_ok((select count(*) from public.garantia_solicitudes) = 4, 'con el formulario cerrado el admin conserva todos los expedientes');
select public.garantia_config_fijar('formulario_abierto', 'true', 'Fin de mantención');

-- matriz de responsabilidad
select t_error($$select public.garantia_fijar_responsabilidad(2,'D_mala_instalacion_acreditada','mal instalada')$$, 'fundamento técnico');
select public.garantia_fijar_responsabilidad(2, 'K_evidencia_insuficiente', 'Falta informe del taller y fotos del cárter; hipótesis sin confirmar');
select t_ok((select responsabilidad = 'K_evidencia_insuficiente' from public.garantia_solicitudes where id = 2), 'responsabilidad registrada por una persona con fundamento');

-- diagnóstico y acta de solo agregado
insert into public.garantia_diagnosticos(solicitud_id, autor, categoria, datos, hipotesis, confianza, pruebas_realizadas)
values (2, '11111111-1111-1111-1111-111111111111', 'motor', '{"compresion":{"c1":160,"c2":158,"c3":40,"c4":159}}',
        'Baja compresión cilindro 3', 'probable', 'Prueba de compresión en frío');
select t_error($$update public.garantia_diagnosticos set confianza='confirmado'$$, 'permission denied');
insert into public.garantia_actas(solicitud_id, receptor, persona_entrega, sku, serie, estado_observado, embalaje)
values (2, '11111111-1111-1111-1111-111111111111', 'Juan Pérez', 'MOT-1', 'M16A-999', 'Con aceite quemado, cárter abollado', 'Sin caja');
select t_ok((select pieza_devuelta_recibida_at is not null from public.garantia_solicitudes where id = 2), 'el acta deja la pieza recibida y separada');
select t_ok((select estado = 'cambio_autorizado' from public.garantia_solicitudes where id = 2), 'recibir la pieza no aprueba ni rechaza');
select t_error($$delete from public.garantia_actas$$, 'permission denied');

-- venta con instantánea y garantía particular
update public.garantia_solicitudes set order_id = 1, serie = 'M16A-111' where id = 2;
select t_ok((select (public.garantia_venta(1)->'lineas'->0->'instantanea'->>'condicion') = 'usado'), 'lee la instantánea contractual del pedido');
select t_ok((select (public.garantia_venta(1)->'lineas'->1->'ficha_actual_no_contractual'->>'garantia') like '%dentro de 3 días%'),
            'sin instantánea muestra la ficha actual rotulada como no contractual (garantía particular CIAZ-ABS visible)');
select t_ok((public.garantia_venta(1)->'condiciones_aceptadas'->>'version') = '2026-12-09-provisional', 'muestra la versión de condiciones aceptada');

-- alertas no concluyentes y exportación
select t_ok((select public.garantia_alertas(2)->'alertas')::text like '%no coincide%', 'alerta: la serie recibida no coincide');
select t_ok((select public.garantia_alertas(2)->>'aviso') like '%no es prueba%', 'las alertas declaran que no son prueba');
select t_ok((select not ((public.garantia_exportar(2)->'solicitud') ? 'codigo_hash')), 'la exportación no incluye el código secreto');
select t_ok((select jsonb_array_length(public.garantia_exportar_todo()->'expedientes')) = 4, 'exportación íntegra del módulo');
reset role;
reset request.jwt.claim.sub;
set role anon;
select t_error($$select public.garantia_exportar(2)$$, 'permission denied');
select t_error($$select public.garantia_venta(1)$$, 'permission denied');
reset role;
