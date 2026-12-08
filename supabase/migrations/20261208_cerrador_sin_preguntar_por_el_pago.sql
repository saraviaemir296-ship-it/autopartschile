-- Aplicada en producción el 08-12 con autorización de Emir ("haz un chequeo verificado después de cada cambio").
-- 08-12 (Emir, video TikTok): no preguntar "¿pudo hacer el pago?". Se pregunta qué le falta para decidir
-- y se ofrece resolver esa duda. Mismo método que 20261204: reemplaza solo el texto en la definición vigente;
-- si el texto no está, falla entera y no cambia nada.
create or replace function pg_temp.rep(d text, viejo text, nuevo text) returns text language plpgsql as $f$
begin
  if strpos(d, viejo) = 0 then raise exception 'texto no encontrado: %', left(viejo, 90); end if;
  return replace(d, viejo, nuevo);
end $f$;

do $mig$
declare d text;
begin
  d := pg_get_functiondef('public.cerrador_mensaje(uuid,integer)'::regprocedure);
  d := pg_temp.rep(d,
    $a$hola || ' ¿pudo hacer el pago de ' || pieza || '? Si ya transfirió, mándeme el comprobante por aquí. La pieza queda reservada solo cuando el abono está recibido en nuestra cuenta. ¿Se la mostramos antes por videollamada?'$a$,
    $b$hola || ' sobre ' || pieza || ': ¿qué le falta para decidir? Si es confirmar que le sirve, verla por videollamada o el envío, lo vemos al tiro. Si ya transfirió, me manda el comprobante por aquí (la pieza queda reservada cuando el abono está en nuestra cuenta).'$b$);
  execute d;
end $mig$;
