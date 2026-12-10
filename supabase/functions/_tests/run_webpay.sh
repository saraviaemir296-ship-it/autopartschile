#!/usr/bin/env bash
# Corre las pruebas simuladas de Webpay (sin red). MOTOR=1 simula aplicada la migración de reservas.
# Uso: MOTOR=0|1 bash supabase/functions/_tests/run_webpay.sh   (necesita deno, p. ej. npx -y deno@2.1.4)
set -euo pipefail
F="$(cd "$(dirname "$0")/.." && pwd)"
R="$(mktemp -d)"; mkdir -p "$R/t" "$R/_shared"
cp "$F/_tests/sb_mock.ts" "$F/_tests/webpay_test.ts" "$R/t/"
for f in "$F"/_shared/*.ts; do sed 's#from "jsr:@supabase/supabase-js@2"#from "../t/sb_mock.ts"#' "$f" > "$R/_shared/$(basename "$f")"; done
sed 's#from "jsr:@supabase/supabase-js@2"#from "./sb_mock.ts"#' "$F/_shared/webpay_lib.ts" > "$R/t/webpay_lib.ts"
for f in webpay-confirm webpay-reconcile webpay-create-transaction; do sed '/functions-js\/edge-runtime/d' "$F/$f/index.ts" > "$R/t/$f.ts"; done
cd "$R/t" && ${DENO:-npx -y deno@2.1.4} run --no-check --allow-env --allow-read webpay_test.ts
