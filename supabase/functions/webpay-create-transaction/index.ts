import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { adminClient, currentEnv, SUPABASE_URL, tbkRequest } from "./webpay_lib.ts";
import { cotizarDespacho } from "../_shared/despacho.ts";
import { preciosOferta } from "../_shared/ofertas.ts";
import { liberarPedido, reservarPedido } from "../_shared/reserva.ts";
import { MSG_LIMITE, revisarLimitePedido } from "../_shared/limite_pedidos.ts";
import { aplicarCupon, cuponSigueDisponible, MSG_CUPON } from "../_shared/cupones.ts";

// Minutos que la pieza queda reservada para este pago. Verificado el 10-12-2026 en
// transbankdevelopers.cl/documentacion/webpay-plus: el token vive 5 minutos desde "Crear una
// transacción" y el formulario de Webpay dura 4 minutos en producción (10 en integración).
// Peor caso en producción: 5 + 4 = 9 minutos; 10 deja un minuto para el retorno y el commit.
// Si el pago llega después de que vence la reserva, descontar_stock_pedido revisa el stock otra vez
// (motivo "pagado_sin_stock"). No bajar de 10 sin revisar de nuevo esa página.
const WEBPAY_RESERVA_MINUTOS = 10;

/**
 * AutopartsChile — Webpay Plus: crea la orden y la transacción en Transbank.
 * Devuelve { order_id, token, url }; el navegador hace POST a url con token_ws=token.
 *
 * Secrets: WEBPAY_ENV ("production" | "integration"; cualquier otro valor = error),
 * WEBPAY_COMMERCE_CODE y WEBPAY_API_KEY (obligatorios en producción).
 *
 * v6 (2026-10-18), tras revisión independiente:
 *  - Ambiente "falla cerrado" y se guarda en la orden (la confirmación usa el mismo ambiente).
 *  - Orden de compra e id de sesión (aleatorio) se guardan ANTES de llamar a Transbank; el token
 *    se guarda con verificación de error (si falla, no se entrega el token al navegador).
 *  - Cantidades por producto se suman antes de validar stock (líneas repetidas).
 *  - Productos internos "QA-" no se pueden comprar en producción.
 *  - Un cliente existente no se sobrescribe; los datos de contacto del pedido van en notes.
 *  - Despacho (2026-12-08): en la RM se cobra la tarifa por comuna calculada aquí (_shared/despacho.ts),
 *    shipping_status 'quoted'; fuera de la RM va Starken por pagar (shipping 0, 'pending_quote').
 */

const CORS = {
  "Access-Control-Allow-Origin": "https://desarmaduriasaravia.cl",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonRes(body: unknown, status: number) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

function normalizeDelivery(delivery: any) {
  const method: "pickup" | "home_delivery" = delivery && delivery.method === "home_delivery" ? "home_delivery" : "pickup";
  if (method === "pickup") return { method, shipping_status: "none" as string, shipping_address: {} as Record<string, unknown> };
  const s = (v: unknown, n: number) => (v == null || v === "" ? null : String(v).slice(0, n));
  return {
    method,
    shipping_status: "pending_quote" as string,
    shipping_address: {
      region: s(delivery?.region, 80),
      comuna: s(delivery?.comuna, 80),
      direccion: s(delivery?.direccion, 200),
      numero: s(delivery?.numero, 20),
      depto: s(delivery?.depto, 40),
      referencia: s(delivery?.referencia, 200),
    } as Record<string, unknown>,
  };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// SV-0012: con el secreto VENDER_MONTADAS=false, las piezas que siguen montadas en el vehículo
// (part_status = en_vehiculo) no se cobran en línea: el cliente consulta por WhatsApp y se confirma
// el desmontaje antes de cobrar. Sin el secreto (o con otro valor) se venden como siempre.
function montadasSoloConsulta(valor: string | undefined = Deno.env.get("VENDER_MONTADAS")): boolean {
  return String(valor ?? "").trim().toLowerCase() === "false";
}
const MSG_MONTADA = "Esta pieza sigue montada en el vehículo: antes de cobrarle confirmamos el desmontaje y el plazo. Escríbanos por WhatsApp al +56 9 5381 7335 y se la dejamos lista.";

// Dominios desde donde se puede pagar. desarmaduriasaravia.cl es el principal desde dic-2026;
// autopartschile.cl sigue aceptado mientras redirige (links viejos, pestañas abiertas).
const ALLOWED_ORIGINS = new Set([
  "https://desarmaduriasaravia.cl",
  "https://www.desarmaduriasaravia.cl",
  "https://autopartschile.cl",
  "https://www.autopartschile.cl",
]);

// Devuelve el Origin real del navegador si está en la lista (CORS solo admite un origen por respuesta).
function withAllowedOrigin(handler: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    const res = await handler(req);
    const origin = req.headers.get("origin") ?? "";
    if (!ALLOWED_ORIGINS.has(origin)) return res;
    const headers = new Headers(res.headers);
    headers.set("Access-Control-Allow-Origin", origin);
    headers.append("Vary", "Origin");
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  };
}

Deno.serve(withAllowedOrigin(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return jsonRes({ error: "Method not allowed" }, 405);

  const envRes = currentEnv();
  if (!envRes.env) {
    console.error("webpay-create-transaction: configuración inválida:", envRes.error);
    return jsonRes({ error: "Webpay no está disponible en este momento" }, 500);
  }
  const env = envRes.env;
  const isProd = env.name === "production";

  try {
    const body = await req.json();
    const rawItems: Array<{ sku: string; quantity?: number; offer_token?: string }> = Array.isArray(body.items) ? body.items : [];
    const customerInput = body.customer ?? {};
    const delivery = normalizeDelivery(body.delivery);

    if (rawItems.length === 0 || rawItems.length > 50) return jsonRes({ error: "items vacío o inválido" }, 400);
    const email = String(customerInput.email ?? "").trim();
    if (!email || email.length > 254 || !EMAIL_RE.test(email)) return jsonRes({ error: "email requerido" }, 400);
    if (delivery.method === "home_delivery" && (!delivery.shipping_address.region || !delivery.shipping_address.comuna || !delivery.shipping_address.direccion)) {
      return jsonRes({ error: "Faltan datos de despacho (región/comuna/dirección)" }, 400);
    }

    // Sumar cantidades por SKU.
    const qtyBySku = new Map<string, number>();
    for (const it of rawItems) {
      const sku = String(it?.sku ?? "").trim();
      if (!sku || sku.length > 64) return jsonRes({ error: "item sin sku" }, 400);
      const q = Math.max(1, Math.floor(Number(it.quantity) || 1));
      qtyBySku.set(sku, (qtyBySku.get(sku) ?? 0) + q);
    }

    const supabase = adminClient();

    const { data: products, error: prodErr } = await supabase
      .from("products")
      .select("id, sku, name, price_sale, stock, is_active, part_status")
      .in("sku", [...qtyBySku.keys()]);
    if (prodErr) throw prodErr;

    const bySku = new Map((products ?? []).map((p: any) => [p.sku, p]));
    const ofertas = await preciosOferta(supabase, rawItems);
    const orderItems: Array<{ product_id: number; sku: string; name: string; quantity: number; unit_price: number; total_price: number }> = [];
    let subtotal = 0;
    for (const [sku, qty] of qtyBySku) {
      const p: any = bySku.get(sku);
      if (!p || p.is_active === false) return jsonRes({ error: `Producto no disponible: ${sku}` }, 400);
      if (isProd && sku.startsWith("QA-")) return jsonRes({ error: `Producto no disponible: ${sku}` }, 400);
      if (p.part_status === "en_vehiculo" && montadasSoloConsulta()) return jsonRes({ error: MSG_MONTADA, code: "pieza_montada", sku }, 409);
      if (qty > 99) return jsonRes({ error: `Cantidad inválida: ${sku}` }, 400);
      if (typeof p.stock === "number" && p.stock < qty) return jsonRes({ error: `Sin stock suficiente: ${sku}` }, 400);
      if (ofertas.has(sku) && qty > 1) return jsonRes({ error: `La oferta aceptada vale para 1 unidad: ${sku}` }, 400);
      const unit = ofertas.get(sku) ?? Number(p.price_sale);
      if (!unit || unit <= 0) return jsonRes({ error: `Producto sin precio válido: ${sku}` }, 400);
      orderItems.push({ product_id: p.id, sku: p.sku, name: p.name, quantity: qty, unit_price: unit, total_price: unit * qty });
      subtotal += unit * qty;
    }

    // Cupón de descuento (29-12): se calcula aquí; el despacho no se descuenta.
    const cupon = await aplicarCupon(supabase, body.cupon, subtotal, ofertas.size > 0, email);
    if (!cupon.ok) return jsonRes({ error: cupon.error, code: "cupon_invalido" }, 400);
    const descuento = cupon.descuento;
    const productos = subtotal - descuento;

    let shipping = 0;
    let carrier: string | null = null;
    if (delivery.method === "home_delivery") {
      const q = cotizarDespacho(delivery.shipping_address.region, delivery.shipping_address.comuna, body.delivery?.carrier, body.delivery?.modalidad, productos);
      if (!q.ok) return jsonRes({ error: q.error }, 400);
      shipping = q.shipping;
      carrier = q.carrier;
      if (q.carrier_nombre) (delivery.shipping_address as Record<string, unknown>).carrier_nombre = q.carrier_nombre;
      delivery.shipping_status = q.shipping_status;
      delivery.shipping_address.comuna = q.comuna;
      delivery.shipping_address.modalidad = q.modalidad;
    }

    // Tope contra pedidos en serie (SV-0220): antes de crear cliente, pedido y reserva.
    const limite = await revisarLimitePedido(supabase, email);
    if (!limite.ok) return jsonRes({ error: MSG_LIMITE, code: "limite_pedidos" }, 429);

    // Cliente: reutilizar si existe (sin modificarlo); crear si es nuevo.
    let customerId: unknown = null;
    const { data: existing, error: findErr } = await supabase.from("customers").select("id").eq("email", email).maybeSingle();
    if (findErr) throw findErr;
    if (existing) {
      customerId = existing.id;
    } else {
      const { data: created, error: insErr } = await supabase
        .from("customers")
        .insert({
          email,
          first_name: customerInput.first_name ? String(customerInput.first_name).slice(0, 100) : null,
          last_name: customerInput.last_name ? String(customerInput.last_name).slice(0, 100) : null,
          phone: customerInput.phone ? String(customerInput.phone).slice(0, 30) : null,
          rut: customerInput.rut ? String(customerInput.rut).slice(0, 15) : null,
          address: delivery.method === "home_delivery" ? delivery.shipping_address : undefined,
        })
        .select("id")
        .single();
      if (insErr) {
        const { data: again } = await supabase.from("customers").select("id").eq("email", email).maybeSingle();
        if (!again) throw insErr;
        customerId = again.id;
      } else {
        customerId = created.id;
      }
    }

    const vin = String(body.vehiculo?.vin ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 17) || null;
    const contactNote = JSON.stringify({
      contacto_pedido: {
        nombre: [customerInput.first_name, customerInput.last_name].filter(Boolean).join(" ").slice(0, 200) || null,
        telefono: customerInput.phone ? String(customerInput.phone).slice(0, 30) : null,
        rut: customerInput.rut ? String(customerInput.rut).slice(0, 15) : null,
      },
      vehiculo: { vin },
    });

    const { data: order, error: orderErr } = await supabase
      .from("orders")
      .insert({
        customer_id: customerId,
        status: "pending",
        source: "direct",
        subtotal,
        descuento,
        cupon_codigo: cupon.codigo,
        shipping,
        total: productos + shipping,
        carrier,
        currency: "CLP",
        payment_method: "webpay",
        webpay_env: env.name,
        delivery_method: delivery.method,
        shipping_status: delivery.shipping_status,
        shipping_address: delivery.shipping_address,
        notes: contactNote,
      })
      .select("id")
      .single();
    if (orderErr) throw orderErr;
    if (cupon.codigo && !(await cuponSigueDisponible(supabase, cupon.codigo, cupon.usosMax ?? 1))) {
      await supabase.from("orders").update({ status: "cancelled", notes: "Cupón usado por otro pedido al mismo tiempo" }).eq("id", order.id);
      return jsonRes({ error: MSG_CUPON, code: "cupon_invalido" }, 409);
    }

    const { error: itemsErr } = await supabase.from("order_items").insert(orderItems.map((oi) => ({ ...oi, order_id: order.id })));
    if (itemsErr) {
      await supabase.from("orders").update({ status: "cancelled", webpay_status: "CREATE_ITEMS_ERROR" }).eq("id", order.id);
      throw itemsErr;
    }

    // Reserva central ANTES de abrir el pago: si otra persona (web, WhatsApp o local) tiene la pieza,
    // no se crea la transacción en Transbank.
    const reserva = await reservarPedido(supabase, order.id, "webpay", WEBPAY_RESERVA_MINUTOS);
    if (!reserva.ok) {
      await supabase.from("orders").update({ status: "cancelled", webpay_status: "SIN_DISPONIBILIDAD", review_reason: null }).eq("id", order.id);
      const cuales = reserva.noDisponibles?.length ? `: ${reserva.noDisponibles.join(", ")}` : "";
      return jsonRes({ error: `Esta pieza ya no está disponible o la está pagando otra persona${cuales}. Escríbanos por WhatsApp y le confirmamos.` }, 409);
    }

    const buyOrder = `APC${order.id}`.slice(0, 26);
    const sessionId = crypto.randomUUID().replace(/-/g, "");
    const amount = Math.round(productos + shipping);

    const { error: preErr } = await supabase.from("orders").update({ webpay_buy_order: buyOrder, webpay_session_id: sessionId, webpay_status: "creating" }).eq("id", order.id);
    if (preErr) {
      await supabase.from("orders").update({ status: "cancelled", webpay_status: "CREATE_DB_ERROR" }).eq("id", order.id);
      await liberarPedido(supabase, order.id, "cancelada", "error al preparar el pago");
      throw preErr;
    }

    console.log("webpay-create-transaction: creando", JSON.stringify({ order_id: order.id, buyOrder, amount, env: env.name }));
    const tbk = await tbkRequest(env, "POST", "", {
      buy_order: buyOrder,
      session_id: sessionId,
      amount,
      return_url: `${SUPABASE_URL}/functions/v1/webpay-confirm`,
    });

    if (tbk.kind !== "ok" || !tbk.data?.token || !tbk.data?.url) {
      const detail = tbk.kind === "ok" ? tbk.data : tbk.kind === "client_error" ? tbk.data : { error: tbk.detail };
      console.error("webpay-create-transaction: Transbank no creó la transacción", JSON.stringify(detail));
      await supabase.from("orders").update({ status: "cancelled", webpay_status: "CREATE_FAILED", webpay_detail: detail }).eq("id", order.id);
      await liberarPedido(supabase, order.id, "cancelada", "Transbank no creó la transacción");
      return jsonRes({ error: "No se pudo iniciar el pago con Webpay. Intenta nuevamente." }, 502);
    }

    const { error: tokErr } = await supabase
      .from("orders")
      .update({ webpay_token: tbk.data.token, webpay_status: "created" })
      .eq("id", order.id);
    if (tokErr) {
      console.error("webpay-create-transaction: no se pudo guardar el token", JSON.stringify(tokErr));
      await supabase.from("orders").update({ status: "cancelled", webpay_status: "CREATE_DB_ERROR" }).eq("id", order.id);
      await liberarPedido(supabase, order.id, "cancelada", "no se guardó el token de Webpay");
      return jsonRes({ error: "No se pudo iniciar el pago. Intenta nuevamente." }, 500);
    }

    return jsonRes({ order_id: order.id, token: tbk.data.token, url: tbk.data.url }, 200);
  } catch (err) {
    console.error("webpay-create-transaction: error", err instanceof Error ? err.stack : JSON.stringify(err));
    return jsonRes({ error: "Error interno" }, 500);
  }
}));
