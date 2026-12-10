-- PAQUETE P0 · Identidad de quien decide las tareas de agentes y ventas múltiples completas.
-- PREPARADA, NO APLICADA (nivel B: requiere aprobación de Emir). Independiente del Centro de Garantías.
--
-- Origen del incidente: el 26-nov una sesión de Claude Code ejecutó SQL con privilegios de base y escribió
-- el identificador de Emir en agente_tareas.aprobado_por (marcando salida.decidido_por = ia_delegada_por_emir).
-- No fue una Edge Function.
--
-- Reglas que impone este disparador (corre ANTES de los existentes: orden alfabético de nombres):
--  1. La autoría se toma de la sesión autenticada (auth.uid()), nunca de un valor escrito: si alguien
--     escribe aprobado_por distinto de su propia sesión, se rechaza.
--  2. La autoría no se cambia después: una vez escrito aprobado_por, no se modifica (ni por el mismo usuario).
--  3. Sin persona (SQL directo, service_role, cron, agentes) NO se aprueba, edita, rechaza ni ejecuta.
--     Lo único permitido es la operación técnica 'expirada' (la tarea perdió vigencia, p. ej. ya se respondió
--     al cliente por otro medio); queda como decidido_por_tipo = 'sistema' y sin nombre de persona.
--  4. Una tarea cerrada (ejecutada, rechazada, expirada) no se reabre.
--  5. Solo un administrador decide.
--  6. Ventas de caja (marcar_vendida): no se ejecuta a medias. Si un segmento tiene varios candidatos o la
--     venta indica cantidad > 1, hay que escribir los SKU exactos de TODAS las unidades antes de aprobar.
--  7. Una venta de caja no descuenta dos veces: ni la misma ficha, ni dos tareas ejecutadas para la misma venta,
--     ni una ficha que ya no tiene stock (las fichas se bloquean para que dos aprobaciones simultáneas se ordenen).
--
-- LÍMITES (honestos): estas reglas protegen frente a sesiones de la aplicación (anon, authenticated,
-- service_role a través de la API). Un usuario con privilegios de dueño de la base (postgres / superusuario,
-- p. ej. el editor SQL del panel o una sesión de Claude con ese acceso) puede desactivar disparadores,
-- usar session_replication_role = replica o reescribir la función. Contra eso la protección no es SQL sino
-- de acceso: quitar a los agentes las herramientas que ejecutan SQL o migraciones en producción
-- (.claude/settings.json) y que solo Emir use el panel de Supabase.

begin;

alter table public.agente_tareas add column if not exists decidido_por_tipo text
  check (decidido_por_tipo in ('humano','sistema'));

create or replace function public.agente_tareas_guardia_identidad()
returns trigger language plpgsql set search_path = public as $$
declare uid uuid := auth.uid(); seg jsonb; pid bigint; qty int; descr text;
begin
  -- 2) la autoría escrita no se modifica
  if old.aprobado_por is not null and new.aprobado_por is distinct from old.aprobado_por then
    raise exception 'La autoría de una decisión no se modifica (aprobado_por ya registrado)';
  end if;
  -- 1) nadie firma por otro
  if old.aprobado_por is null and new.aprobado_por is not null and new.aprobado_por is distinct from uid then
    raise exception 'aprobado_por solo puede ser el usuario de la sesión actual';
  end if;

  if new.estado_aprobacion is distinct from old.estado_aprobacion then
    -- 4) cerradas no se reabren
    if old.estado_aprobacion in ('ejecutada','rechazada','expirada') then
      raise exception 'La tarea % ya está cerrada (%); no se reabre', old.id, old.estado_aprobacion;
    end if;
    if uid is null then
      -- 3) sin persona: solo la operación técnica de expirar
      if new.estado_aprobacion <> 'expirada' then
        raise exception 'Sin una persona con sesión no se puede marcar «%» (solo «expirada», operación técnica)', new.estado_aprobacion;
      end if;
      new.aprobado_por := null;
      new.decidido_por_tipo := 'sistema';
    else
      if not public.is_admin() then
        raise exception 'Solo un administrador decide tareas de agentes';
      end if;
      if new.estado_aprobacion in ('aprobada','editada','rechazada','ejecutada') then
        new.aprobado_por := uid;
        new.decidido_por_tipo := 'humano';
      end if;
    end if;
  end if;

  if new.accion = 'marcar_vendida' and new.entidad_tipo = 'finance_tx'
     and new.estado_aprobacion in ('aprobada','editada') and new.estado_aprobacion is distinct from old.estado_aprobacion then
    -- 6a) segmentos ambiguos
    if new.propuesta_editada is null then
      for seg in select * from jsonb_array_elements(coalesce(new.salida->'candidatos','[]')) loop
        if not coalesce((seg->>'unico')::boolean, false) then
          raise exception 'La venta tiene piezas con varias opciones («%»): edite y escriba los SKU exactos de TODAS las piezas', seg->>'segmento';
        end if;
      end loop;
      -- 6b) cantidad > 1 (el ejecutor descuenta una unidad por ficha)
      descr := lower(coalesce(new.entrada->>'descripcion',''));
      qty := coalesce(substring(descr from '^\s*(\d+)\s')::int,
                      case when descr ~ '\m(dos|2)\s' then 2 when descr ~ '\m(tres|3)\s' then 3 when descr ~ '\m(cuatro|4)\s' then 4 end, 1);
      if qty > 1 then
        raise exception 'La venta indica % unidades: edite y escriba un SKU por cada unidad (o descuéntelas desde la ficha)', qty;
      end if;
    end if;
    -- 7a) la misma venta no se ejecuta dos veces
    if exists (select 1 from agente_tareas t where t.id <> new.id and t.accion = 'marcar_vendida'
                 and t.entidad_tipo = 'finance_tx' and t.entidad_id = new.entidad_id and t.estado_aprobacion = 'ejecutada') then
      raise exception 'Ya existe otra tarea ejecutada para la venta de caja %', new.entidad_id;
    end if;
    -- 7b) cada ficha se bloquea (dos aprobaciones simultáneas se ordenan) y debe tener stock;
    --     ninguna ficha descontada antes por esta misma venta
    for pid in select (e)::bigint from jsonb_array_elements_text(coalesce(new.salida->'product_ids','[]')) e loop
      perform 1 from products where id = pid for update;
      if exists (select 1 from products where id = pid and metadata->>'vendida_caja_tx' = new.entidad_id) then
        raise exception 'La ficha % ya fue descontada por esta misma venta', pid;
      end if;
      if exists (select 1 from products where id = pid and (coalesce(stock, 0) <= 0 or part_status = 'vendida')) then
        raise exception 'La ficha % ya no tiene stock: revise si la pieza se vendió dos veces antes de aprobar', pid;
      end if;
    end loop;
  end if;
  return new;
end $$;

drop trigger if exists trg_agente_tareas_0_guardia on public.agente_tareas;
create trigger trg_agente_tareas_0_guardia before update on public.agente_tareas
  for each row execute function public.agente_tareas_guardia_identidad();

-- Serializa las decisiones sobre la misma venta de caja (dos aprobaciones simultáneas no pasan las dos).
create unique index if not exists agente_tareas_una_venta_ejecutada
  on public.agente_tareas (entidad_id) where accion = 'marcar_vendida' and entidad_tipo = 'finance_tx' and estado_aprobacion = 'ejecutada';

commit;

-- No modifica registros existentes: las 107 decisiones del 26-nov conservan su historial tal cual.
-- Reversión no destructiva: drop trigger trg_agente_tareas_0_guardia; drop index agente_tareas_una_venta_ejecutada.
