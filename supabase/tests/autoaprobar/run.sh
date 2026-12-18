#!/usr/bin/env bash
# Prueba de agente_autoaprobar(): versión de producción (rollback 20261218b) contra la nueva (migración 20261218b).
# Postgres LOCAL y desechable (nunca producción). Uso: PGHOST=... PGPORT=... PGUSER=postgres bash supabase/tests/autoaprobar/run.sh
set -euo pipefail
cd "$(dirname "$0")"
P="psql -q -At -v ON_ERROR_STOP=1"
NUEVA=../../migrations/20261218b_autoaprobar_sin_identidad.sql
VIEJA=../../rollback/20261218b_autoaprobar_sin_identidad_rollback.sql
SNAP="select id||'|'||estado_aprobacion||'|'||coalesce(aprobado_por::text,'-')||'|'||coalesce(salida->>'regla','-')||'|'||coalesce(salida->>'lista_para_aprobar','-') from agente_tareas order by id"
fallas=0
ok(){ echo "OK: $1"; }
falla(){ echo "FALLA: $1"; fallas=$((fallas+1)); }
prep(){ $P -c "drop database if exists $1" -c "create database $1" >/dev/null; $P -d "$1" -f 00_esquema_minimo.sql >/dev/null; $P -d "$1" -f "$2" >/dev/null; $P -d "$1" -f 05_datos.sql >/dev/null; }

prep aa_vieja "$VIEJA"; $P -d aa_vieja -c "select public.agente_autoaprobar()" >/dev/null; V=$($P -d aa_vieja -c "$SNAP")
prep aa_nueva "$NUEVA"; R1=$($P -d aa_nueva -c "select public.agente_autoaprobar()"); N=$($P -d aa_nueva -c "$SNAP")

echo "$V" | grep -q '^1|aprobada|0f2893a4-734c-4470-b02f-45a98ff01222|R1|' && ok "la versión de producción aprueba con el uuid de Emir (defecto reproducido)" || falla "no se reprodujo el defecto en la versión vieja"
echo "$N" | grep -qx '1|pendiente|-|R1|true' && ok "la nueva deja la tarea pendiente, sin aprobado_por, marcada lista_para_aprobar" || falla "tarea 1 en la nueva: $(echo "$N" | grep '^1|')"
[ "$($P -d aa_nueva -c "select count(*) from agente_tareas where aprobado_por is not null")" = 0 ] && ok "la nueva no escribe aprobado_por en ninguna tarea" || falla "la nueva escribió aprobado_por"
[ "$(echo "$V" | grep -v '^1|')" = "$(echo "$N" | grep -v '^1|')" ] && ok "R1 (vencer), R2, R3, R4, R5 y R6 dan exactamente el mismo resultado en ambas versiones" || { falla "difieren otras reglas"; diff <(echo "$V") <(echo "$N") || true; }
echo "$R1" | grep -q '"R1_listas_para_aprobar": 1' && ok "el resumen cuenta 1 lista para aprobar" || falla "resumen: $R1"
R2=$($P -d aa_nueva -c "select public.agente_autoaprobar()"); N2=$($P -d aa_nueva -c "$SNAP")
echo "$R2" | grep -q '"R1_listas_para_aprobar": 0' && [ "$N" = "$N2" ] && ok "segunda corrida no cambia nada (idempotente)" || falla "segunda corrida: $R2"
[ "$($P -d aa_nueva -c "select count(*) from pg_proc where proname='agente_autoaprobar' and prosrc ilike '%0f2893a4%'")" = 0 ] && ok "la función nueva no contiene el uuid de Emir" || falla "la función nueva contiene el uuid"
[ "$($P -d aa_nueva -c "select has_function_privilege('authenticated','public.agente_autoaprobar()','execute')::text || has_function_privilege('anon','public.agente_autoaprobar()','execute')::text || has_function_privilege('service_role','public.agente_autoaprobar()','execute')::text")" = "falsefalsetrue" ] && ok "solo service_role puede ejecutarla" || falla "permisos de ejecución"
$P -c "drop database aa_vieja" -c "drop database aa_nueva" >/dev/null
echo "Resultado: $fallas falla(s)"; [ $fallas -eq 0 ]
