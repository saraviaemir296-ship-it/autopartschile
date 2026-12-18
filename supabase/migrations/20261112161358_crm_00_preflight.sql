-- Versionado desde producción (SV-0151): mismo contenido y misma versión que supabase_migrations.schema_migrations 20261112161358.
-- Ya aplicada en producción; `supabase db push` la reconoce por la versión y no la vuelve a ejecutar.

create or replace function public.crm_normalize_phone(p text) returns text
language sql immutable set search_path = public as $$
  select case
    when d is null or d = '' or d ~ '^0+$' then null
    when length(d) = 9  and d like '9%'   then '+56' || d
    when length(d) = 8                    then '+569' || d
    when length(d) = 11 and d like '56%'  then '+' || d
    when length(d) between 8 and 15       then '+' || d
    else null end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') d) s
$$;
