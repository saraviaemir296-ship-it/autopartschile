-- 04-12 (Emir): "no me gusta que la gente abandone el carrito... solucionar urgente".
-- Datos: el Recuperador proponía el WhatsApp recién 2 horas después del abandono (más hasta 1 hora de cron),
-- avisaba una sola vez al día (un segundo abandono el mismo día no avisaba) y la propuesta #857 llevaba
-- 156 horas sin aprobar. Cambios (solo tiempos y aviso; los mensajes siguen requiriendo aprobación de Emir):
--   1) propone a los 30 minutos del abandono, no a las 2 horas;
--   2) revisa cada 15 minutos en horario de atención (antes: 1 vez por hora);
--   3) un aviso por cada propuesta, no uno por día.
-- Webpay ya se concilia cada 5 minutos (webpay-reconcile-5min), así que el abandono se detecta a tiempo.

create or replace function pg_temp.rep(d text, viejo text, nuevo text) returns text language plpgsql as $f$
begin
  if strpos(d, viejo) = 0 then raise exception 'texto no encontrado: %', left(viejo, 90); end if;
  return replace(d, viejo, nuevo);
end $f$;

do $mig$
declare d text; j bigint;
begin
  d := pg_get_functiondef('public.recuperador_pagos_revisar()'::regprocedure);
  d := pg_temp.rep(d, $a$now() - interval '2 hours'$a$, $b$now() - interval '30 minutes'$b$);
  d := pg_temp.rep(d,
    $a$'recuperador:' || (now() at time zone 'America/Santiago')::date$a$,
    $b$'recuperador:' || coalesce(tid::text, (now() at time zone 'America/Santiago')::text)$b$);
  d := pg_temp.rep(d, $a$Revísalos en Aprobaciones.$a$, $b$Revísalos en Aprobaciones y envíalos ahora: mientras antes, más chance de cerrar.$b$);
  execute d;

  select jobid into j from cron.job where jobname = 'recuperador-pagos-1h';
  if j is null then raise exception 'no existe el cron recuperador-pagos-1h'; end if;
  perform cron.alter_job(j, schedule := '*/15 12-23 * * 1-6');
end $mig$;
