-- Semáforo: aviso amarillo cuando un auto ingresado hace 14 días o menos tiene el ingreso atrasado
-- (más de 3 días y le faltan más de 2 pasos). Se inserta en semaforo_cuellos() antes del return.
do $$
declare d text; bloque text;
begin
  d := pg_get_functiondef('public.semaforo_cuellos'::regproc);
  if position('ingreso_autos_estado' in d) > 0 then return; end if;
  bloque := $b$
  declare n_atr int; ej text;
  begin
    select count(*), string_agg(x->>'nombre', '; ') into n_atr, ej
    from jsonb_array_elements(public.ingreso_autos_estado()) x
    where (x->>'atrasado')::boolean and (x->>'dias')::int <= 14;
    if n_atr > 0 then
      amarillos := amarillos || jsonb_build_object('clave', 'ingreso', 'valor', n_atr,
        'texto', n_atr || ' auto(s) nuevo(s) con el ingreso atrasado: ' || left(ej, 160),
        'accion', 'Ver qué falta en Ingreso de autos (lista de piezas, precios, fotos)',
        'url', 'https://autopartschile.cl/admin/ingreso.html');
    end if;
  end;

  return jsonb_build_object('generado'$b$;
  d := replace(d, 'return jsonb_build_object(''generado''', ltrim(bloque));
  execute d;
end $$;
