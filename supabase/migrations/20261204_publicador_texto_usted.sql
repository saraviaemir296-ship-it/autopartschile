-- 04-12: el texto que arma el Publicador para Marketplace, grupos y Mercado Libre tuteaba al cliente
-- ("Verifica ... con tu patente") y en piezas eléctricas decía "Probada Antes De La Entrega, Sin Garantía
-- Posventa Por Ser Pieza Eléctrica" (mayúsculas por initcap y la palabra garantía, que en piezas eléctricas
-- no se usa: se prueba y se manda video). Solo cambia el texto; las reglas para publicar siguen iguales.

create or replace function pg_temp.rep(d text, viejo text, nuevo text) returns text language plpgsql as $f$
begin
  if strpos(d, viejo) = 0 then raise exception 'texto no encontrado: %', left(viejo, 90); end if;
  return replace(d, viejo, nuevo);
end $f$;

do $mig$
declare d text;
begin
  d := pg_get_functiondef('public.publicador_preparar(bigint)'::regprocedure);
  d := pg_temp.rep(d,
    $a$'Verifica compatibilidad con tu patente o N° OEM antes de comprar.'$a$,
    $b$'Antes de comprar, confirme la compatibilidad con su patente o el N° OEM.'$b$);
  d := pg_temp.rep(d,
    $a$initcap(public.garantia_texto(p.name)) || E'.\n\n'$a$,
    $b$(case when public._es_electrico(p.name) then 'Pieza eléctrica: se prueba antes de la entrega y le enviamos video funcionando.' else 'Garantía de funcionamiento de 7 días.' end) || E'\n\n'$b$);
  execute d;
end $mig$;
