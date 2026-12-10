# Pruebas Webpay (simuladas)

Simulan Transbank y la base de datos en memoria para cubrir: aprobado, rechazado, timeouts,
retornos dobles, sin stock, errores de base de datos, anulaciones falsas y el reconciliador.

Forma corta (desde la raíz del repo; MOTOR=1 simula aplicada la reserva central 20261210b):

    MOTOR=0 bash supabase/functions/_tests/run_webpay.sh
    MOTOR=1 bash supabase/functions/_tests/run_webpay.sh
    MOTOR=0 node --experimental-strip-types supabase/functions/_tests/mp_webhook_test.mjs supabase/functions/mp-webhook/index.ts
    MOTOR=1 node --experimental-strip-types supabase/functions/_tests/mp_webhook_test.mjs supabase/functions/mp-webhook/index.ts

Reserva central (SQL real, Postgres local desechable): `bash supabase/tests/reserva_stock/run.sh`.

Forma larga, Webpay (desde esta carpeta; ya no incluye ../_shared, usar run_webpay.sh):

    T=$(mktemp -d); cp sb_mock.ts webpay_test.ts $T/
    sed 's#from "jsr:@supabase/supabase-js@2"#from "./sb_mock.ts"#' ../_shared/webpay_lib.ts > $T/webpay_lib.ts
    for f in webpay-confirm webpay-reconcile webpay-create-transaction; do sed '/functions-js\/edge-runtime/d' ../$f/index.ts > $T/$f.ts; done
    deno run --no-check --allow-env $T/webpay_test.ts

Interruptor de Mercado Pago (SV-0002) y enlace antiguo de Netlify (SEC-01):

    node --experimental-strip-types supabase/functions/_tests/mp_interruptor_test.mjs supabase/functions/mp-create-preference/index.ts
    node supabase/functions/_tests/mp_legacy_netlify_test.mjs

Piezas montadas (SV-0012): con el secreto `VENDER_MONTADAS=false`, Webpay y Mercado Pago rechazan con 409
`pieza_montada` las piezas `en_vehiculo`, antes de crear el pedido o la reserva. Sin el secreto, nada cambia.

    node --experimental-strip-types supabase/functions/_tests/montadas_test.mjs

Mercado Libre, compatibilidades (SV-0070): solo años que ML tiene en su catálogo, 0 creadas es error, el resultado queda en
`metadata.meli_compat` y no se publica una pieza cuyo vehículo ML no tiene (salvo `metadata.ml_sin_compat_ok`).

    node --experimental-strip-types supabase/functions/_tests/meli_publish_compat_test.mjs
