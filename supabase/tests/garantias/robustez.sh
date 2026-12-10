#!/usr/bin/env bash
# Robustez de las migraciones del centro de garantías (Postgres local desechable, nunca producción):
# aplicación interrumpida, parcial, con datos previos, sin permisos, versión incompatible (fase 3 sin fase 2),
# concurrencia de folios y ausencia de cambios en inventario y pagos.
set -uo pipefail
cd "$(dirname "$0")"
M1=../../migrations/20261210_garantias_postventa.sql
M2=../../migrations/20261210b_garantias_proteccion.sql
Q="PGOPTIONS=-cclient_min_messages=warning"
fallas=0
ok(){ echo "OK  $1"; }
mal(){ echo "FALLA  $1"; fallas=$((fallas+1)); }
nueva(){ psql -qX -d postgres -c "drop database if exists $1" >/dev/null 2>&1; psql -qX -d postgres -c "create database $1" >/dev/null;
         env $Q psql -qX -v ON_ERROR_STOP=1 -d $1 -f stub.sql >/dev/null; }
q(){ psql -qtAX -d $1 -c "$2"; }
huella(){ q $1 "select md5(string_agg(t, '|' order by t)) from (select to_jsonb(p)::text t from products p union all select to_jsonb(o)::text from orders o union all select to_jsonb(i)::text from order_items i) x"; }
DB=garrob_$$
trap 'for d in $DB ${DB}b ${DB}c ${DB}d; do psql -qX -d postgres -c "drop database if exists $d" >/dev/null; done' EXIT

# 1) aplicación interrumpida: se corta a mitad (error forzado dentro de la transacción)
nueva $DB
H0=$(huella $DB)
{ head -n 200 $M1; echo "select 1/0;"; } | env $Q psql -qX -v ON_ERROR_STOP=1 -d $DB >/dev/null 2>&1
[ "$(q $DB "select count(*) from pg_tables where tablename like 'garantia_%'")" = "0" ] && ok "interrumpida: no queda ninguna tabla a medias (todo o nada)" || mal "interrumpida dejó restos"
env $Q psql -qX -v ON_ERROR_STOP=1 -d $DB -f $M1 >/dev/null 2>&1 && env $Q psql -qX -v ON_ERROR_STOP=1 -d $DB -f $M2 >/dev/null 2>&1 \
  && ok "recuperación: se aplica completa después de la interrupción" || mal "no se pudo aplicar tras interrupción"

# 2) datos previos + reaplicación: no se pierde ni duplica nada
q $DB "set request.jwt.claim.sub='x'" >/dev/null
q $DB "select public.garantia_crear_publica('{\"nombre\":\"Ana\",\"email\":\"a@b.cl\",\"descripcion\":\"falla x\"}')" >/dev/null
q $DB "update public.garantia_config set valor='false' where clave='formulario_abierto'"
N1=$(q $DB "select count(*)||'/'||(select count(*) from garantia_eventos)||'/'||(select ultimo from garantia_folios) from garantia_solicitudes")
env $Q psql -qX -v ON_ERROR_STOP=1 -d $DB -f $M1 >/dev/null 2>&1; env $Q psql -qX -v ON_ERROR_STOP=1 -d $DB -f $M2 >/dev/null 2>&1
N2=$(q $DB "select count(*)||'/'||(select count(*) from garantia_eventos)||'/'||(select ultimo from garantia_folios) from garantia_solicitudes")
[ "$N1" = "$N2" ] && ok "con datos previos la reaplicación no pierde ni duplica ($N2)" || mal "datos cambiaron $N1 → $N2"
[ "$(q $DB "select valor::text from garantia_config where clave='formulario_abierto'")" = "false" ] && ok "la reaplicación respeta la configuración vigente (formulario cerrado sigue cerrado)" || mal "reaplicación reabrió el formulario"

# 3) aplicación parcial: existe una tabla de garantías con datos de antes
nueva ${DB}b
q ${DB}b "create table public.garantia_folios(anio int primary key, ultimo int not null default 0); insert into public.garantia_folios values (2026, 41)" >/dev/null
env $Q psql -qX -v ON_ERROR_STOP=1 -d ${DB}b -f $M1 >/dev/null 2>&1 && env $Q psql -qX -v ON_ERROR_STOP=1 -d ${DB}b -f $M2 >/dev/null 2>&1
F=$(psql -qtAX -d ${DB}b -c "set role anon" -c "select public.garantia_crear_publica('{\"nombre\":\"Ana\",\"email\":\"a@b.cl\",\"descripcion\":\"falla x\"}')->>'folio'")
[[ "$F" == *"-0042" ]] && ok "parcial: conserva el contador existente y sigue la numeración ($F)" || mal "parcial: folio $F"

# 4) versión incompatible: fase 3 sin la base
nueva ${DB}c
env $Q psql -qX -v ON_ERROR_STOP=1 -d ${DB}c -f $M2 >/dev/null 2>&1 && mal "fase 3 se aplicó sin la base" || true
[ "$(q ${DB}c "select count(*) from pg_tables where tablename like 'garantia_%'")" = "0" ] && ok "incompatible: fase 3 sin la base falla completa sin dejar restos" || mal "incompatible dejó restos"

# 5) error de permisos: un rol sin privilegio de creación no deja nada a medias
nueva ${DB}d
psql -qX -d ${DB}d -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname='sinpermiso') then create role sinpermiso login; end if; end \$\$; revoke create on schema public from public;" >/dev/null
env $Q psql -qX -v ON_ERROR_STOP=1 -U sinpermiso -d ${DB}d -f $M1 >/dev/null 2>&1 && mal "se aplicó sin permisos" || true
[ "$(q ${DB}d "select count(*) from pg_tables where tablename like 'garantia_%'")" = "0" ] && ok "sin permisos: falla limpia, sin objetos a medias" || mal "sin permisos dejó restos"

# 6) concurrencia: 20 solicitudes simultáneas
psql -qtAX -d $DB -c "update garantia_config set valor='true' where clave='formulario_abierto'" >/dev/null
for i in $(seq 1 20); do
  psql -qtAX -d $DB -c "set role anon" -c "select public.garantia_crear_publica(jsonb_build_object('nombre','C$i','email','c$i@x.cl','descripcion','falla concurrente $i'))->>'folio'" >/dev/null 2>&1 &
done; wait
U=$(q $DB "select count(distinct folio)||'/'||count(*) from garantia_solicitudes")
[ "${U%/*}" = "${U#*/}" ] && [ "${U#*/}" = "21" ] && ok "concurrencia: folios únicos ($U)" || mal "folios repetidos $U"
H1=$(huella $DB)
[ "$H0" = "$H1" ] && ok "inventario, pedidos y líneas de pedido idénticos antes y después (huella md5)" || mal "cambió inventario o pedidos"
# 7) reversión escenario A: con datos se niega; sin datos procede
env $Q psql -qX -v ON_ERROR_STOP=1 -d $DB -f ../../rollback/garantias_A_estructura_vacia.sql >/dev/null 2>&1 && mal "escenario A borró un módulo con datos" || true
[ "$(q $DB "select count(*) from garantia_solicitudes")" = "21" ] && ok "escenario A se niega a correr con datos reales (21 solicitudes intactas)" || mal "escenario A tocó datos"
nueva ${DB}c
env $Q psql -qX -v ON_ERROR_STOP=1 -d ${DB}c -f $M1 >/dev/null 2>&1; env $Q psql -qX -v ON_ERROR_STOP=1 -d ${DB}c -f $M2 >/dev/null 2>&1
q ${DB}c "delete from garantia_config" >/dev/null
env $Q psql -qX -v ON_ERROR_STOP=1 -d ${DB}c -f ../../rollback/garantias_A_estructura_vacia.sql >/dev/null 2>&1 \
  && [ "$(q ${DB}c "select count(*) from pg_tables where tablename like 'garantia_%'")" = "0" ] && ok "escenario A con estructura vacía revierte limpio" || mal "escenario A vacío falló"
[ $fallas -eq 0 ] && echo "ROBUSTEZ OK" || { echo "$fallas FALLAS"; exit 1; }
