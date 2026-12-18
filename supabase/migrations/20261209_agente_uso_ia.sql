-- 09-12-2026 · PREPARADA, NO APLICADA. Medidor y freno de gasto de IA del equipo de agentes.
--
-- Por qué: la clave de IA se cargó el 09-12. Hasta ahora nada medía cuántos tokens gasta cada agente por día ni
-- había forma de frenar una corrida que se dispara. Con esto:
--   · public.agente_uso_ia            una fila por día (hora de Chile) + agente + modelo, con los cuatro contadores
--                                     que cobra la API: entrada, salida, caché leída y caché escrita.
--   · public.agente_uso_registrar()   la llama la librería común (_shared/agente.ts → claudeJSON) después de cada
--                                     respuesta de la IA. Suma; nunca borra.
--   · public.agente_uso_hoy()         total de tokens del día. claudeJSON la consulta antes de cada llamada y, si
--                                     pasa el tope (variable TOPE_TOKENS_DIA de las funciones, 600.000 por defecto),
--                                     no llama a la IA y el agente sigue por plantilla.
--   · public.v_gasto_ia               estimación en USD por día y modelo (solo administrador).
--
-- El freno FALLA CERRADO (revisión 09-12): si agente_uso_hoy no responde (esta migración sin aplicar, permisos o
-- error), la librería usa de respaldo la suma de tokens de hoy en agente_tareas y, si tampoco puede leerla, no llama
-- a la IA. Sin esta migración tampoco queda registro por agente y modelo (v_gasto_ia no existe).
--
-- ORDEN OBLIGATORIO (cada paso con aprobación de Emir):
--   1) Que el rollback esté en el repo: supabase/rollback/20261209_agente_uso_ia_rollback.sql.
--   2) Aplicar ESTA migración (solo agrega tabla, 2 funciones y vista; nada la llama todavía) y comprobar
--      select public.agente_uso_hoy();  → 0
--   3) Recién entonces desplegar las funciones con la librería nueva (seguimiento-leads, catalogador-vision,
--      estratega: agente.ts junto a cada index.ts) y radar-oportunidades, y confirmar que aparece una fila en
--      agente_uso_ia tras la primera llamada a la IA.
--   Es independiente de 20261209_cerrador_top5_sin_repetir.sql.
--
-- Seguridad: RLS activado; lectura solo is_admin(); nadie escribe por la API (las funciones son SECURITY DEFINER
-- y solo las ejecuta service_role, igual que en 20261202_seguridad_rpc_definer_solo_equipo.sql).
-- Vuelta atrás sin borrar filas: supabase/rollback/20261209_agente_uso_ia_rollback.sql.

create table if not exists public.agente_uso_ia (
  dia                     date   not null,
  agente                  text   not null,
  modelo                  text   not null,
  llamadas                int    not null default 0,
  tokens_entrada          bigint not null default 0,
  tokens_salida           bigint not null default 0,
  tokens_cache_lectura    bigint not null default 0,
  tokens_cache_escritura  bigint not null default 0,
  actualizado_at          timestamptz not null default now(),
  primary key (dia, agente, modelo)
);

comment on table public.agente_uso_ia is
  'Tokens de IA gastados por día (America/Santiago), agente y modelo. tokens_entrada es solo lo NO cacheado; el prompt completo es entrada + cache_lectura + cache_escritura.';

alter table public.agente_uso_ia enable row level security;

drop policy if exists agente_uso_ia_leer on public.agente_uso_ia;
create policy agente_uso_ia_leer on public.agente_uso_ia
  for select to authenticated using (public.is_admin());

revoke all on public.agente_uso_ia from public, anon, authenticated;
grant select on public.agente_uso_ia to authenticated;
grant all on public.agente_uso_ia to service_role;

-- Suma una llamada al medidor del día. Día en hora de Chile, para que el tope calce con la jornada del local.
create or replace function public.agente_uso_registrar(
  p_agente text,
  p_modelo text,
  p_entrada bigint,
  p_salida bigint,
  p_cache_lectura bigint default 0,
  p_cache_escritura bigint default 0
) returns void
language sql
security definer
set search_path = public
as $$
  insert into public.agente_uso_ia as u
    (dia, agente, modelo, llamadas, tokens_entrada, tokens_salida, tokens_cache_lectura, tokens_cache_escritura)
  values (
    (now() at time zone 'America/Santiago')::date,
    coalesce(nullif(btrim(p_agente), ''), 'sistema'),
    coalesce(nullif(btrim(p_modelo), ''), 'desconocido'),
    1,
    greatest(coalesce(p_entrada, 0), 0),
    greatest(coalesce(p_salida, 0), 0),
    greatest(coalesce(p_cache_lectura, 0), 0),
    greatest(coalesce(p_cache_escritura, 0), 0)
  )
  on conflict (dia, agente, modelo) do update set
    llamadas               = u.llamadas + 1,
    tokens_entrada         = u.tokens_entrada + excluded.tokens_entrada,
    tokens_salida          = u.tokens_salida + excluded.tokens_salida,
    tokens_cache_lectura   = u.tokens_cache_lectura + excluded.tokens_cache_lectura,
    tokens_cache_escritura = u.tokens_cache_escritura + excluded.tokens_cache_escritura,
    actualizado_at         = now();
$$;

-- Total de tokens de hoy (todos los agentes y modelos): entrada + salida + caché leída + caché escrita.
create or replace function public.agente_uso_hoy()
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(tokens_entrada + tokens_salida + tokens_cache_lectura + tokens_cache_escritura), 0)::bigint
    from public.agente_uso_ia
   where dia = (now() at time zone 'America/Santiago')::date;
$$;

-- Solo service_role (las edge functions). Ni anónimos ni usuarios con sesión las ejecutan por /rest/v1/rpc.
revoke execute on function public.agente_uso_registrar(text, text, bigint, bigint, bigint, bigint) from public, anon, authenticated;
grant  execute on function public.agente_uso_registrar(text, text, bigint, bigint, bigint, bigint) to service_role;
revoke execute on function public.agente_uso_hoy() from public, anon, authenticated;
grant  execute on function public.agente_uso_hoy() to service_role;

-- Estimación de gasto en USD por día y modelo.
-- Precios en USD por millón de tokens, tomados el 09-12-2026 de la referencia de modelos de la API de Claude
-- (catálogo de modelos + reglas de caché). Caché escrita = 1,25 x entrada (caché de 5 minutos, la que usa la
-- librería). Caché leída: valor publicado por modelo cuando existe; donde no hay valor por modelo se usa la regla
-- general de 0,1 x entrada y queda dicho en "nota". Un modelo que no está en la lista queda con precio NULL y
-- usd_estimado NULL: no se inventa. Si cambian los precios, se cambia esta lista (create or replace view).
create or replace view public.v_gasto_ia
with (security_invoker = true) as
with precio (modelo, usd_entrada, usd_salida, usd_cache_lectura, usd_cache_escritura, nota) as (
  values
    ('claude-sonnet-5-5',        2.00::numeric, 10.00::numeric, 0.10::numeric,  2.50::numeric,  null::text),
    ('claude-haiku-5-5',         0.10,           0.50,          0.01,           0.125,          'llamadas con prompt de hasta 100 mil tokens; caché leída con la regla general 0,1 x'),
    ('claude-haiku-5-5:mas100k', 0.50,           2.50,          0.05,           0.625,          'llamadas con prompt sobre 100 mil tokens (tarifa alta); caché leída con la regla general 0,1 x'),
    ('claude-opus-5-5',          4.00,          20.00,          0.20,           5.00,           null),
    ('claude-opus-5',            5.00,          25.00,          0.50,           6.25,           'caché leída con la regla general 0,1 x'),
    ('claude-opus-4-8',          5.00,          25.00,          0.50,           6.25,           'caché leída con la regla general 0,1 x'),
    ('claude-sonnet-5',          2.00,          10.00,          0.20,           2.50,           'caché leída con la regla general 0,1 x'),
    ('claude-fable-5-2',         8.00,          40.00,          0.20,          10.00,           null),
    ('claude-fable-5-1',        10.00,          50.00,          0.25,          12.50,           null),
    ('claude-fable-5',          10.00,          50.00,          1.00,          12.50,           null)
),
uso as (
  select dia, modelo,
         sum(llamadas)::bigint               as llamadas,
         sum(tokens_entrada)::bigint         as tokens_entrada,
         sum(tokens_salida)::bigint          as tokens_salida,
         sum(tokens_cache_lectura)::bigint   as tokens_cache_lectura,
         sum(tokens_cache_escritura)::bigint as tokens_cache_escritura,
         string_agg(distinct agente, ', ' order by agente) as agentes
    from public.agente_uso_ia
   group by dia, modelo
)
select u.dia, u.modelo, u.agentes, u.llamadas,
       u.tokens_entrada, u.tokens_salida, u.tokens_cache_lectura, u.tokens_cache_escritura,
       (u.tokens_entrada + u.tokens_salida + u.tokens_cache_lectura + u.tokens_cache_escritura) as tokens_total,
       p.usd_entrada, p.usd_salida, p.usd_cache_lectura, p.usd_cache_escritura,
       round((  u.tokens_entrada         * p.usd_entrada
              + u.tokens_salida          * p.usd_salida
              + u.tokens_cache_lectura   * p.usd_cache_lectura
              + u.tokens_cache_escritura * p.usd_cache_escritura) / 1000000.0, 4) as usd_estimado,
       p.nota
  from uso u
  left join precio p
    on p.modelo = u.modelo
    -- mismo modelo anotado con fecha al final (p. ej. "…-20261001")
    or u.modelo ~ ('^' || p.modelo || '-[0-9]{8}$');

comment on view public.v_gasto_ia is
  'Gasto estimado de IA en USD por día y modelo. usd_estimado NULL = modelo sin precio cargado en la vista (no se inventa).';

-- Solo lectura: los permisos por defecto del esquema public le dan a authenticated todo (insertar, borrar...) en cada
-- relación nueva; se quitan y se deja solo select.
revoke all on public.v_gasto_ia from public, anon, authenticated;
grant select on public.v_gasto_ia to authenticated, service_role;

-- Comprobación sugerida después de aplicar (solo lectura):
--   select * from public.v_gasto_ia order by dia desc, modelo;
--   select public.agente_uso_hoy();
