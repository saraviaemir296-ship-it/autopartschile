# Cupones de descuento — paquete de despliegue (29-12-2026)

Pedido de Emir: "activa cupones de descuento en el sitio web" (caso: clienta del pedido #60, compresor agotado,
10 % en otro repuesto). Nivel B: toca cobro y checkout. **No se despliega sin la aprobación explícita de Emir.**

## Por qué hay un "parche" aparte
Las funciones de pago que corren hoy (webpay-create-transaction v14 y mp-create-preference v14) son más antiguas
que las de la rama y `main`: estas últimas dependen de las reservas de stock y del tope de pedidos
(funciones `reservar_stock_pedido`, `limite_pedido`, tabla `ofertas_clientes`), que **no existen en producción**
porque esperan aprobación (SV-0005/0147/0148). Desplegar la versión de la rama rompería el checkout.

Por eso el cupón se monta sobre lo que corre hoy:
- `prod-v14/` = copia de lo desplegado hoy (para comparar y para revertir).
- `parche/` = lo mismo + cupones (15 y 17 líneas de diferencia). Es lo que se despliega.
- La rama también tiene los cupones en `supabase/functions/*/index.ts`, para cuando se desplieguen las reservas.

## Qué hace
- Tabla `cupones` (código, %, usos máximos, vencimiento, activo, email opcional). Solo administradores crean cupones.
- El descuento lo calcula el servidor sobre los productos; el despacho no se descuenta y el despacho gratis
  (desde $40.000) se evalúa con el monto ya descontado. El navegador solo muestra.
- Tope 30 %. No se suma a una oferta aceptada. Un pedido cancelado libera el uso; uno pendiente lo ocupa 30 min.
- Si el cupón tiene email, solo ese cliente lo puede usar.
- Webpay: Transbank cobra el total descontado y la confirmación lo compara con `orders.total`.
- Mercado Pago: con cupón, los productos van en una sola línea ya descontada (MP no acepta líneas negativas).

## Orden de despliegue (importa)
1. Migración `supabase/migrations/20261229_cupones_descuento.sql`.
2. Funciones `parche/webpay-create-transaction` y `parche/mp-create-preference` (+ `_shared/cupones.ts`).
3. Recién después, el checkout (`checkout.html`, `js/checkout-pagina.js`) a `main`.
   Si el checkout sale antes que las funciones, la persona vería el descuento y se le cobraría el precio completo.
4. Crear el cupón de la clienta (SQL privado, fuera del repo).

## Pruebas
- `bash supabase/functions/_tests/run_cupones.sh` → 20/20 (y 0/20 contra prod-v14: las pruebas sí detectan el cambio).
- `PGHOST=… bash supabase/tests/cupones/run.sh` → 23/23 en Postgres local, migración aplicada dos veces.
- Sin regresión: `run_webpay.sh` 27/27 (MOTOR=0, MOTOR=1, LIMITE=ok), `montadas_test` 38/38, `mp_interruptor_test` 6/6.
- Checkout en navegador (Playwright, servidor simulado): muestra descuento, total y botón con el monto descontado,
  envía `cupon`, rechaza código ajeno o sin correo, sin errores de JS.

## Cómo revertir
1. Checkout: `git revert` del commit en `main` (el sitio vuelve a no mostrar el campo).
2. Funciones: volver a desplegar `prod-v14/webpay-create-transaction` y `prod-v14/mp-create-preference`.
3. Base (solo si hace falta; las columnas nuevas no molestan a nada):
   `drop function if exists public.cupon_consultar(text, text); drop function if exists public.cupon_usos(text);
   drop function if exists public.cupon_crear(text, int, int, timestamptz, text, text);
   alter table public.orders drop column if exists cupon_codigo, drop column if exists descuento; drop table if exists public.cupones;`
   Ojo: borrar las columnas pierde el registro de qué pedidos usaron cupón. Preferir dejar la base y revertir 1 y 2.
