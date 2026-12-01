-- 1-dic-2026 · Publicar sin N° de parte cuando Emir lo autoriza por pieza.
-- Regla 1 (no publicar sin número de parte) sigue igual para todo lo demás.
-- Excepción: products.metadata.publicar_sin_oem = true (lo marca Emir o el equipo IA por orden escrita de Emir,
-- con publicar_sin_oem_nota explicando quién y cuándo). Aplicado el 1-dic a 10 piezas por orden "En todos".
-- Además el texto del publicador ya no queda en NULL cuando falta el N° (la línea "N° OEM" se omite).
-- Se aplicó en producción con este parche en sitio (mismo resultado que reescribir las funciones):

do $$
declare a text := pg_get_functiondef('public.publicaciones_validar'::regproc);
        b text := pg_get_functiondef('public.publicador_preparar'::regproc);
begin
  if position('publicar_sin_oem' in a) = 0 then
    a := replace(a, 'select oem_number, images, imagen_promocional_url,', 'select oem_number, metadata, images, imagen_promocional_url,');
    a := replace(a, 'if nullif(btrim(p.oem_number),'''') is null then faltan := array_append(faltan, ''número de parte''); end if;',
                    'if nullif(btrim(p.oem_number),'''') is null and coalesce(p.metadata->>''publicar_sin_oem'','''') <> ''true'' then faltan := array_append(faltan, ''número de parte''); end if;');
    execute a;
  end if;
  if position('publicar_sin_oem' in b) = 0 then
    b := replace(b, 'if nullif(btrim(p.oem_number),'''') is null then faltan := array_append(faltan, ''número de parte''); end if;',
                    'if nullif(btrim(p.oem_number),'''') is null and coalesce(p.metadata->>''publicar_sin_oem'','''') <> ''true'' then faltan := array_append(faltan, ''número de parte''); end if;');
    b := replace(b, $x$'N° OEM: ' || p.oem_number || E'.\n' ||$x$,
                    $x$case when nullif(btrim(p.oem_number),'') is not null then 'N° OEM: ' || p.oem_number || E'.\n' else '' end ||$x$);
    execute b;
  end if;
end $$;

-- Piezas marcadas el 1-dic (Emir: "En todos"):
-- 1985 SWK14B-HOMO-DER, 1988 CIAZ-FRONTAL-SUP, 1992 CIAZ-HOMO-DER, 1993 CIAZ-HOMO-IZQ, 1994 CIAZ-BARRA-EST,
-- 1996 CIAZ-CUNA, 1998 SWK14B-DEPOSITO, 2000 SW1723-BISAGRAS-CAPOT, 2001 SX4N-SOPORTE-52-79J, 2003 ALTO800-0614-MOTOR-F8D
