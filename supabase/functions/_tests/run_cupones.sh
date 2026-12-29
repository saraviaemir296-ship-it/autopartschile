#!/usr/bin/env bash
# Pruebas simuladas (sin red) de cupones sobre el parche de producción de Webpay y Mercado Pago.
# Uso: bash supabase/functions/_tests/run_cupones.sh   (necesita deno, p. ej. npx -y deno@2.1.4)
set -euo pipefail
F="$(cd "$(dirname "$0")/.." && pwd)"
P="$F/../../docs/despliegues/2026-12-29-cupones/parche"
R="$(mktemp -d)"; mkdir -p "$R/t" "$R/_shared"
cp "$F/_tests/sb_mock.ts" "$F/_tests/cupones_test.ts" "$R/t/"
for f in "$F"/_shared/*.ts; do sed 's#from "jsr:@supabase/supabase-js@2"#from "../t/sb_mock.ts"#' "$f" > "$R/_shared/$(basename "$f")"; done
sed 's#from "jsr:@supabase/supabase-js@2"#from "./sb_mock.ts"#' "$F/_shared/webpay_lib.ts" > "$R/t/webpay_lib.ts"
for f in webpay-create-transaction mp-create-preference; do sed -e '/functions-js\/edge-runtime/d' -e 's#from "jsr:@supabase/supabase-js@2"#from "./sb_mock.ts"#' "$P/$f/index.ts" > "$R/t/$f.ts"; done
cd "$R/t" && ${DENO:-npx -y deno@2.1.4} run --no-check --allow-env --allow-read cupones_test.ts
