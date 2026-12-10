-- Identidad de quien decide las tareas de agentes y ventas múltiples completas.
-- PREPARADA, NO APLICADA (nivel B: requiere aprobación de Emir).
--
-- Corrige lo que permitió «ia_delegada_por_emir»:
--  1. Nadie puede atribuir una decisión a otra persona: aprobado_por siempre es quien tiene la sesión.
--  2. Una sesión sin usuario (SQL directo, service_role, cron, agente) no puede aprobar ni editar.
--     Rechazar sí puede, y queda como decisión del sistema, sin nombre de persona.
--  3. Una venta de caja con varias piezas no se ejecuta a medias: si algún segmento tiene varios
--     candidatos, hay que escribir los SKU exactos antes de aprobar.
--  4. La misma venta de caja no puede descontar dos veces la misma ficha.
-- No cambia las funciones existentes; agrega un disparador que corre ANTES de los actuales
-- (los disparadores BEFORE se ejecutan por orden alfabético de nombre).

begin;

alter table public.agente_tareas add column if not exists decidido_por_tipo text
  check (decidido_por_tipo in ('humano','sistema'));

create or replace function public.agente_tareas_guardia_identidad()
returns trigger language plpgsql set search_path = public as $$
declare uid uuid := auth.uid(); seg jsonb; pid bigint;
begin
  -- 1) nadie firma por otro
  if new.aprobado_por is distinct from old.aprobado_por and new.aprobado_por is not null
     and new.aprobado_por is distinct from uid then
    raise exception 'aprobado_por solo puede ser el usuario de la sesión actual';
  end if;

  if new.estado_aprobacion is distinct from old.estado_aprobacion
     and new.estado_aprobacion in ('aprobada','editada','rechazada') then
    if uid is null then
      -- 2) sin persona: solo puede rechazar, y queda como sistema
      if new.estado_aprobacion <> 'rechazada' then
        raise exception 'Aprobar requiere una persona con sesión propia (no SQL directo, cron ni agente)';
      end if;
      new.aprobado_por := null;
      new.decidido_por_tipo := 'sistema';
    else
      if not public.is_admin() then
        raise exception 'Solo un administrador decide tareas de agentes';
      end if;
      new.aprobado_por := uid;
      new.decidido_por_tipo := 'humano';
    end if;
  end if;

  if new.accion = 'marcar_vendida' and new.entidad_tipo = 'finance_tx'
     and new.estado_aprobacion in ('aprobada','editada') and new.estado_aprobacion is distinct from old.estado_aprobacion then
    -- 3) ventas múltiples: todos los segmentos resueltos
    if new.propuesta_editada is null then
      for seg in select * from jsonb_array_elements(coalesce(new.salida->'candidatos','[]')) loop
        if not coalesce((seg->>'unico')::boolean, false) then
          raise exception 'La venta tiene piezas con varias opciones («%»): edite y escriba los SKU exactos de TODAS las piezas', seg->>'segmento';
        end if;
      end loop;
    end if;
    -- 4) sin descuentos duplicados de la misma venta
    for pid in select (e)::bigint from jsonb_array_elements_text(coalesce(new.salida->'product_ids','[]')) e loop
      if exists (select 1 from products where id = pid and metadata->>'vendida_caja_tx' = new.entidad_id) then
        raise exception 'La ficha % ya fue descontada por esta misma venta', pid;
      end if;
    end loop;
  end if;
  return new;
end $$;

drop trigger if exists trg_agente_tareas_0_guardia on public.agente_tareas;
create trigger trg_agente_tareas_0_guardia before update on public.agente_tareas
  for each row execute function public.agente_tareas_guardia_identidad();

commit;

-- Reversión (no destructiva, no borra datos):
--   drop trigger if exists trg_agente_tareas_0_guardia on public.agente_tareas;
--   La columna decidido_por_tipo se conserva como registro.
