-- 03-12-2026 · Lista de espera ("avísame cuando llegue") y qué auto comprar.
-- Por qué: de los chats revisados, decenas terminaron en "no tenemos" y el cliente se perdió, aunque a varios
-- se les prometió "le aviso si llega". No había dónde anotarlo. Con esto:
--   1) quien atiende anota repuesto + auto + teléfono;
--   2) Hoy muestra si ya hay una pieza cargada que calza, o un auto en desarme donde buscarla;
--   3) cuando entra a desarme un auto del modelo pedido, llega un aviso;
--   4) el ranking de modelos más pedidos le dice a Emir qué auto conviene comprar.
-- Los datos de clientes no van en este archivo: se cargan aparte.

-- 0) Texto normalizado: minúsculas, sin tildes y con sinónimos de piezas unificados.
create or replace function public.norm_pieza(t text) returns text
language sql immutable parallel safe set search_path to 'public' as $$
  select regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
           translate(lower(coalesce(t, '')), 'áéíóúüñ', 'aeiouun'),
           '\mretrovisor(es)?\M', 'espejo', 'g'),
           '\m(farol|faro|optico)(es|s)?\M', 'foco', 'g'),
           '\m(paragolpes?|choque)\M', 'parachoque', 'g'),
           '\m(guardabarros?|guardafangos?)\M', 'tapabarro', 'g'),
           '\mmangueta\M', 'munon', 'g')
$$;

-- Raíz de la pieza: la primera palabra con sentido, cortada a 5 letras (puerta/puertas, espejo/espejos).
create or replace function public.espera_raiz(p text) returns text
language sql immutable parallel safe set search_path to 'public' as $$
  select left(w, 5)
  from regexp_split_to_table(public.norm_pieza(p), '[^a-z0-9]+') with ordinality as t(w, i)
  where char_length(w) >= 4
    and w not in ('para', 'completo', 'completa', 'lado', 'juego', 'original', 'delantero', 'delantera',
                  'trasero', 'trasera', 'derecho', 'derecha', 'izquierdo', 'izquierda', 'electrico',
                  'electrica', 'chofer', 'copiloto', 'conductor', 'usado', 'usada', 'pieza')
  order by i limit 1
$$;

-- Palabras del modelo que deben aparecer (3+ letras o con número: "alto", "k10", "a4", "800").
create or replace function public.espera_modelo_ok(p_modelo text, p_texto text) returns boolean
language sql immutable parallel safe set search_path to 'public' as $$
  select coalesce(bool_and(public.norm_pieza(p_texto) ~ ('\m' || w || '\M')), false)
  from regexp_split_to_table(public.norm_pieza(p_modelo), '[^a-z0-9]+') w
  where char_length(w) >= 3 or w ~ '[0-9]'
$$;

-- 1) La tabla.
create table if not exists public.pedidos_espera (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  creado_por uuid,
  telefono text not null check (char_length(regexp_replace(telefono, '\D', '', 'g')) between 8 and 15),
  tel_norm text generated always as (right(regexp_replace(telefono, '\D', '', 'g'), 9)) stored,
  nombre text check (nombre is null or char_length(nombre) <= 80),
  repuesto text not null check (char_length(repuesto) between 3 and 120),
  marca text not null check (char_length(marca) between 2 and 30),
  modelo text not null check (char_length(modelo) between 1 and 40),
  anio integer check (anio is null or anio between 1980 and 2035),
  nota text check (nota is null or char_length(nota) <= 200),
  origen text not null default 'chat' check (origen in ('chat', 'local', 'web', 'grupos', 'otro')),
  estado text not null default 'esperando' check (estado in ('esperando', 'avisado', 'vendido', 'descartado')),
  estado_at timestamptz,
  estado_por uuid
);
create unique index if not exists pedidos_espera_unico
  on public.pedidos_espera (tel_norm, public.norm_pieza(repuesto), public.norm_pieza(modelo)) where estado = 'esperando';
create index if not exists pedidos_espera_estado on public.pedidos_espera (estado);
alter table public.pedidos_espera enable row level security;
revoke all on public.pedidos_espera from anon, authenticated;

-- 2) Qué calza con un pedido: piezas cargadas con stock y autos en desarme del mismo modelo.
create or replace function public.espera_coincidencias(p public.pedidos_espera) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'productos', coalesce((
      select jsonb_agg(x order by ord) from (
        select jsonb_build_object('id', pr.id, 'nombre', pr.name, 'precio', pr.price_sale::int, 'slug', pr.slug,
                                  'activo', coalesce(pr.is_active, false),
                                  'foto', pr.images is not null and pr.images::text <> '[]') x,
               row_number() over (order by coalesce(pr.is_active, false) desc, pr.price_sale desc) ord
        from products pr
        where pr.deleted_at is null and pr.stock > 0
          and coalesce(pr.part_status, '') not in ('vendida', 'no_disponible')
          and public.espera_raiz(p.repuesto) is not null
          and public.norm_pieza(pr.name) like '%' || public.espera_raiz(p.repuesto) || '%'
          and public.espera_modelo_ok(p.modelo, pr.name)
          and (p.anio is null or not exists (
                select 1 from regexp_matches(pr.name, '((?:19|20)\d{2})\s*[-–]\s*((?:19|20)\d{2})') m
                where p.anio not between m[1]::int and m[2]::int))
        order by coalesce(pr.is_active, false) desc, pr.price_sale desc
        limit 4) s), '[]'::jsonb),
    'autos', coalesce((
      select jsonb_agg(jsonb_build_object('id', v.id, 'auto', concat_ws(' ', v.marca, v.modelo, v.motor),
                                          'anios', concat_ws('-', v.anio_desde, v.anio_hasta)) order by v.id desc)
      from vehiculos v
      where v.en_desarme
        and public.espera_modelo_ok(p.modelo, concat_ws(' ', v.marca, v.modelo, v.motor))
        and (p.anio is null or p.anio between coalesce(v.anio_desde, 1900) and coalesce(v.anio_hasta, 2100))), '[]'::jsonb))
$$;

-- 3) Anotar un pedido.
create or replace function public.espera_anotar(p_telefono text, p_nombre text, p_repuesto text, p_marca text,
  p_modelo text, p_anio integer default null, p_nota text default null, p_origen text default 'chat')
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare nid bigint; x pedidos_espera;
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  if char_length(regexp_replace(coalesce(p_telefono, ''), '\D', '', 'g')) < 8 then raise exception 'Falta el teléfono del cliente'; end if;
  insert into pedidos_espera (creado_por, telefono, nombre, repuesto, marca, modelo, anio, nota, origen)
  values (auth.uid(), trim(p_telefono), nullif(trim(p_nombre), ''), trim(p_repuesto), trim(p_marca), trim(p_modelo),
          p_anio, nullif(trim(p_nota), ''), coalesce(p_origen, 'chat'))
  returning * into x;
  return jsonb_build_object('id', x.id) || public.espera_coincidencias(x);
exception when unique_violation then
  raise exception 'Ese cliente ya está esperando esa pieza para ese auto';
end $$;

-- 4) La lista, con lo que calza en cada pedido.
create or replace function public.espera_lista(p_estado text default 'esperando') returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', e.id, 'fecha', to_char(e.created_at at time zone 'America/Santiago', 'DD-MM'), 'nombre', e.nombre,
      'telefono', e.telefono, 'repuesto', e.repuesto, 'marca', e.marca, 'modelo', e.modelo, 'anio', e.anio,
      'nota', e.nota, 'estado', e.estado) || public.espera_coincidencias(e) order by e.created_at desc)
    from pedidos_espera e where e.estado = coalesce(p_estado, 'esperando')), '[]'::jsonb);
end $$;

-- 5) Cambiar estado: avisado, vendido o descartado.
create or replace function public.espera_marcar(p_id bigint, p_estado text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  if p_estado not in ('esperando', 'avisado', 'vendido', 'descartado') then raise exception 'estado no válido'; end if;
  update pedidos_espera set estado = p_estado, estado_at = now(), estado_por = auth.uid() where id = p_id;
  if not found then raise exception 'No existe ese pedido'; end if;
end $$;

-- 6) Qué auto comprar: los modelos con más clientes esperando.
create or replace function public.espera_ranking() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  return coalesce((
    select jsonb_agg(r order by (r->>'n')::int desc, r->>'auto') from (
      select jsonb_build_object('auto', min(marca) || ' ' || min(modelo), 'n', count(*),
                                'piezas', string_agg(repuesto, ', ' order by created_at desc)) r
      from pedidos_espera where estado = 'esperando'
      group by public.norm_pieza(marca), public.norm_pieza(modelo)
      order by count(*) desc limit 15) s), '[]'::jsonb);
end $$;

-- 7) Aviso cuando entra a desarme un auto del modelo que alguien espera.
create or replace function public.espera_aviso_auto() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare n integer; piezas text; txt text := concat_ws(' ', new.marca, new.modelo, new.motor);
begin
  if not coalesce(new.en_desarme, false) then return new; end if;
  if tg_op = 'UPDATE' and coalesce(old.en_desarme, false) and old.modelo is not distinct from new.modelo then return new; end if;
  select count(*), string_agg(e.repuesto, ', ' order by e.created_at) into n, piezas
  from pedidos_espera e
  where e.estado = 'esperando' and public.espera_modelo_ok(e.modelo, txt)
    and (e.anio is null or e.anio between coalesce(new.anio_desde, 1900) and coalesce(new.anio_hasta, 2100));
  if n > 0 then
    begin
      perform public.notificar('🔔 Llegó un ' || txt || ': ' || n || ' cliente(s) esperando',
        'Lo que piden: ' || left(piezas, 300) || '. Revisar en el auto y avisarles desde Hoy → Lista de espera.',
        '/admin/hoy.html#espera', 'espera-auto-' || new.id);
    exception when others then null;  -- el ingreso del auto nunca falla por un aviso
    end;
  end if;
  return new;
end $$;
drop trigger if exists espera_aviso_auto on public.vehiculos;
create trigger espera_aviso_auto after insert or update of en_desarme, modelo on public.vehiculos
  for each row execute function public.espera_aviso_auto();

-- 8) Permisos: solo con sesión (cada función verifica is_staff); las internas, solo el servidor.
do $$
declare r record;
begin
  for r in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('espera_anotar', 'espera_lista', 'espera_marcar', 'espera_ranking') loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated, service_role', r.sig);
  end loop;
  for r in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('espera_coincidencias', 'espera_aviso_auto') loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.sig);
    execute format('grant execute on function %s to service_role', r.sig);
  end loop;
end $$;
