-- 04-12 (Emir): "abono real, antes de eso se hace videollamada".
-- Una pieza queda reservada SOLO cuando el abono está recibido en la cuenta. Antes, se ofrece mostrarla por
-- videollamada (o video). Ningún borrador vuelve a ofrecer "¿se lo reservo?" ni "se lo dejo reservado hasta mañana".
-- De paso: trato de usted en recuperador_pagos_revisar y responder_redactar, y nunca "garantía" en piezas eléctricas.
-- Se reemplazan solo los textos dentro de la definición vigente (pg_get_functiondef); si un texto no está, la
-- migración falla entera y no cambia nada.

create or replace function pg_temp.rep(d text, viejo text, nuevo text) returns text language plpgsql as $f$
begin
  if strpos(d, viejo) = 0 then raise exception 'texto no encontrado: %', left(viejo, 90); end if;
  return replace(d, viejo, nuevo);
end $f$;

do $mig$
declare d text;
begin
  -- 1) Cerrador (cotizaciones sin respuesta, intención de compra, pago pendiente)
  d := pg_get_functiondef('public.cerrador_mensaje(uuid,integer)'::regprocedure);
  d := pg_temp.rep(d,
    $a$-- disponibilidad solo se afirma si la pieza está vinculada y disponible; grúas, archivados y precios raros no se tocan.$a$,
    $b$-- disponibilidad solo se afirma si la pieza está vinculada y disponible; grúas, archivados y precios raros no se tocan.
-- 04-12 (Emir): se reserva solo con abono recibido en la cuenta; antes se ofrece videollamada o video.$b$);
  d := pg_temp.rep(d,
    $a$'? Si ya transfirió, mándeme el comprobante por aquí y lo dejo listo para retiro o envío. ¿Se lo mantengo reservado hasta mañana?'$a$,
    $b$'? Si ya transfirió, mándeme el comprobante por aquí. La pieza queda reservada solo cuando el abono está recibido en nuestra cuenta. ¿Se la mostramos antes por videollamada?'$b$);
  d := pg_temp.rep(d,
    $a$' le dejo reservado el repuesto (' || pieza || ') a ' || public.fmt_clp(precio) || ' hasta mañana.' || ficha ||$a$,
    $b$' el repuesto (' || pieza || ') sigue disponible a ' || public.fmt_clp(precio) || '. Antes de pagar se lo mostramos por videollamada; queda reservado solo cuando el abono está recibido en nuestra cuenta.' || ficha ||$b$);
  d := pg_temp.rep(d,
    $a$autopartschile.cl/metodos-de-pago. ¿Lo retira o se lo enviamos?'$a$,
    $b$autopartschile.cl/metodos-de-pago. ¿A qué hora le acomoda la videollamada?'$b$);
  d := pg_temp.rep(d,
    $a$': le confirmo que esté disponible y se lo reservo. ¿Lo sigue necesitando?'$a$,
    $b$': le confirmo que siga disponible y se lo mostramos por videollamada antes de pagar. ¿Lo sigue necesitando?'$b$);
  d := pg_temp.rep(d,
    $a$' ¿Se lo reservo?';$a$,
    $b$' ¿Se lo mostramos por videollamada?';$b$);
  execute d;

  -- 2) Recuperador de pagos abandonados (Webpay / Mercado Pago)
  d := pg_get_functiondef('public.recuperador_pagos_revisar()'::regprocedure);
  d := pg_temp.rep(d,
    $a$'Al ser pieza eléctrica se prueba con video antes de entregarla (sin garantía posventa).'$a$,
    $b$'Al ser pieza eléctrica, se prueba antes de la entrega y le mandamos video.'$b$);
  d := pg_temp.rep(d, $a$', te saluda Desarmaduría Saravia$a$, $b$', le saluda Desarmaduría Saravia$b$);
  d := pg_temp.rep(d, $a$'Vimos que iniciaste la compra de '$a$, $b$'Vimos que inició la compra de '$b$);
  d := pg_temp.rep(d,
    $a$'¿Te pasó algo con el link o prefieres pagar por transferencia? La pieza sigue disponible y si quieres te la reservo hoy. '$a$,
    $b$'¿Tuvo algún problema con el link o prefiere pagar por transferencia? La pieza sigue disponible; queda reservada solo cuando el pago o abono está recibido en nuestra cuenta. '$b$);
  execute d;

  -- 3) Respuestas armadas desde /admin (responder)
  d := pg_get_functiondef('public.responder_redactar(bigint,text,bigint,numeric)'::regprocedure);
  d := pg_temp.rep(d,
    $a$'Por ser pieza eléctrica no lleva garantía posventa, pero la probamos antes de entregarla y te mandamos video.'$a$,
    $b$'Por ser pieza eléctrica, se prueba antes de la entrega y le mandamos video.'$b$);
  d := pg_temp.rep(d, $a$o envío a todo Chile por Starken. ¿Te sirve así?'$a$, $b$o envío a todo Chile por Starken. ¿Le sirve así?'$b$);
  d := pg_temp.rep(d,
    $a$'¿Te la reservo?';$a$,
    $b$'Antes de pagar se la mostramos por videollamada; queda reservada solo cuando el abono está recibido en nuestra cuenta. ¿Quiere verla?';$b$);
  d := pg_temp.rep(d, $a$'Te dejo anotado y te aviso apenas entre '$a$, $b$'Le dejo anotado y le aviso apenas entre '$b$);
  d := pg_temp.rep(d,
    $a$'Si quieres, cuéntame qué otra pieza necesitas y la reviso al tiro.'$a$,
    $b$'Si quiere, cuénteme qué otra pieza necesita y la reviso al tiro.'$b$);
  d := pg_temp.rep(d, $a$'una foto de la pieza que necesitas cambiar'$a$, $b$'una foto de la pieza que necesita cambiar'$b$);
  d := pg_temp.rep(d, $a$', para asegurarme de que la pieza te sirva necesito '$a$, $b$', para asegurarme de que la pieza le sirva necesito '$b$);
  d := pg_temp.rep(d, $a$'. Con eso te confirmo stock y precio al tiro.'$a$, $b$'. Con eso le confirmo stock y precio al tiro.'$b$);
  execute d;
end $mig$;
