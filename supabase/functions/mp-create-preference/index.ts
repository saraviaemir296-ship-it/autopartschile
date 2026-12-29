// Versión preparada el 02-12-2026 (aún no desplegada; se despliega junto con una compra de prueba).
// Cliente: se reutiliza si ya existe y se crea si es nuevo, igual que webpay-create-transaction.
// El error 500 devuelve un mensaje genérico; el detalle queda en los logs.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { cotizarDespacho } from "../_shared/despacho.ts";
import { preciosOferta } from "../_shared/ofertas.ts";
import { liberarPedido, reservarPedido } from "../_shared/reserva.ts";
import { MSG_LIMITE, revisarLimitePedido } from "../_shared/limite_pedidos.ts";
import { aplicarCupon, cuponSigueDisponible, MSG_CUPON } from "../_shared/cupones.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const MP_ACCESS_TOKEN = Deno.env.get("MP_ACCESS_TOKEN")!;
const SITE_URL = "https://desarmaduriasaravia.cl";

function getServiceRoleKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed[0].api_key ?? parsed[0].secret ?? String(parsed[0]);
      }
      if (parsed && typeof parsed === "object") {
        const vals = Object.values(parsed);
        if (vals.length > 0) return String(vals[0]);
      }
    } catch (_e) {
      // fall through
    }
  }
  throw new Error("No service role key available (checked SUPABASE_SERVICE_ROLE_KEY and SUPABASE_SECRET_KEYS)");
}

function serializeErr(err: unknown) {
  if (err instanceof Error) return { message: err.message, stack: err.stack };
  try {
    return JSON.parse(JSON.stringify(err));
  } catch (_e) {
    return { raw: String(err) };
  }
}

const CORS = {
  "Access-Control-Allow-Origin": "https://desarmaduriasaravia.cl",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// delivery.method: 'pickup' (retiro en tienda, $0) o 'home_delivery' (despacho a domicilio, costo se cotiza después).
// Despacho (2026-12-08): en la RM se cobra la tarifa por comuna calculada en el servidor (_shared/despacho.ts);
// fuera de la RM va Starken por pagar (shipping 0, 'pending_quote'). Nunca se usa un monto enviado por el navegador.
function normalizeDelivery(delivery: any): {
  method: "pickup" | "home_delivery";
  shipping_status: "none" | "pending_quote" | "quoted";
  shipping_address: Record<string, unknown>;
} {
  const method = delivery && delivery.method === "home_delivery" ? "home_delivery" : "pickup";
  if (method === "pickup") {
    return { method, shipping_status: "none", shipping_address: {} };
  }
  return {
    method,
    shipping_status: "pending_quote",
    shipping_address: {
      region: delivery?.region ?? null,
      comuna: delivery?.comuna ?? null,
      direccion: delivery?.direccion ?? null,
      numero: delivery?.numero ?? null,
      depto: delivery?.depto ?? null,
      referencia: delivery?.referencia ?? null,
    },
  };
}

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// Dominios desde donde se puede pagar. desarmaduriasaravia.cl es el principal desde dic-2026;
// autopartschile.cl sigue aceptado mientras redirige (links viejos, pestañas abiertas).
// Minutos de vigencia del link de pago de Mercado Pago (propuesta operativa, no plazo oficial de MP).
const MP_LINK_MINUTOS = 15;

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

// SV-0012: con el secreto VENDER_MONTADAS=false, las piezas que siguen montadas en el vehículo
// (part_status = en_vehiculo) no se cobran en línea: el cliente consulta por WhatsApp y se confirma
// el desmontaje antes de cobrar. Sin el secreto (o con otro valor) se venden como siempre.
function montadasSoloConsulta(valor: string | undefined = Deno.env.get("VENDER_MONTADAS")): boolean {
  return String(valor ?? "").trim().toLowerCase() === "false";
}
const MSG_MONTADA = "Esta pieza sigue montada en el vehículo: antes de cobrarle confirmamos el desmontaje y el plazo. Escríbanos por WhatsApp al +56 9 5381 7335 y se la dejamos lista.";

function mpDeshabilitado(valor: string | undefined = Deno.env.get("MP_ENABLED")): boolean {
  return String(valor ?? "").trim().toLowerCase() === "false";
}

// SV-0220: los productos internos de prueba (SKU "QA-..." o "TBK-PRUEBA...", los mismos que
// excluye v_ventas_sin_pruebas) no se pueden comprar por Mercado Pago.
// Webpay los bloquea en producción mirando el entorno; esta función no sabe en qué entorno corre,
// así que el bloqueo es siempre, salvo que el secreto MP_PERMITIR_QA=1 lo abra a propósito
// (solo en un proyecto de pruebas). Se revisa antes de consultar la base.
const PREFIJOS_PRUEBA = ["QA-", "TBK-PRUEBA"];
function esSkuDePrueba(sku: string): boolean {
  const s = sku.toUpperCase();
  return PREFIJOS_PRUEBA.some((p) => s.startsWith(p));
}
function qaPermitido(valor: string | undefined = Deno.env.get("MP_PERMITIR_QA")): boolean {
  return String(valor ?? "").trim() === "1";
}

Deno.serve(withAllowedOrigin(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  // Interruptor de servidor (SV-0002): con el secreto MP_ENABLED=false no se crean pagos nuevos
  // por Mercado Pago, aunque un navegador tenga el botón en caché o se llame la función directo.
  // Sin el secreto (o con cualquier otro valor) sigue funcionando como siempre. No afecta a
  // mp-webhook: los pagos ya iniciados se siguen confirmando.
  if (mpDeshabilitado()) {
    return json({ error: "Mercado Pago no está disponible por ahora. Puede pagar con Webpay o escribirnos por WhatsApp al +56 9 5381 7335.", code: "mp_deshabilitado" }, 503);
  }

  try {
    const body = await req.json();
    const items: Array<{ sku: string; quantity?: number; offer_token?: string }> = body.items ?? [];
    const customerInput = body.customer ?? {};
    const delivery = normalizeDelivery(body.delivery);
    const email = String(customerInput.email ?? "").trim().toLowerCase().slice(0, 254);

    if (!Array.isArray(items) || items.length === 0) return json({ error: "items vacío" }, 400);
    if (items.length > 50) return json({ error: "Demasiados ítems en el carrito" }, 400);
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "email requerido" }, 400);
    if (delivery.method === "home_delivery" && (!delivery.shipping_address.region || !delivery.shipping_address.comuna || !delivery.shipping_address.direccion)) {
      return json({ error: "Faltan datos de despacho (región/comuna/dirección)" }, 400);
    }

    const supabase = createClient(SUPABASE_URL, getServiceRoleKey(), { auth: { persistSession: false } });

    // Sumar cantidades por SKU (SV-0220): dos líneas de la misma pieza no pueden pasar cada una el
    // control de stock por separado. Mismo criterio que webpay-create-transaction.
    const qtyBySku = new Map<string, number>();
    for (const it of items) {
      const sku = String(it?.sku ?? "").trim();
      if (!sku || sku.length > 64) return json({ error: "item sin sku" }, 400);
      if (esSkuDePrueba(sku) && !qaPermitido()) return json({ error: `Producto no disponible: ${sku}` }, 400);
      const q = Math.max(1, Math.floor(Number(it.quantity) || 1));
      qtyBySku.set(sku, (qtyBySku.get(sku) ?? 0) + q);
    }

    const skus = [...qtyBySku.keys()];
    const { data: products, error: prodErr } = await supabase
      .from("products")
      .select("id, sku, name, price_sale, stock, is_active, part_status")
      .in("sku", skus);
    if (prodErr) {
      console.error("prodErr", JSON.stringify(prodErr));
      throw prodErr;
    }
    if (!products || products.length === 0) return json({ error: "Productos no encontrados" }, 404);

    const productBySku = new Map(products.map((p) => [p.sku, p]));
    const ofertas = await preciosOferta(supabase, items);
    const orderItems: Array<{ product_id: number; sku: string; name: string; quantity: number; unit_price: number; total_price: number }> = [];
    let subtotal = 0;

    for (const [sku, qty] of qtyBySku) {
      const p = productBySku.get(sku);
      if (!p || p.is_active === false) return json({ error: `Producto no disponible: ${sku}` }, 400);
      if (p.part_status === "en_vehiculo" && montadasSoloConsulta()) return json({ error: MSG_MONTADA, code: "pieza_montada", sku }, 409);
      if (qty > 99) return json({ error: `Cantidad inválida: ${sku}` }, 400);
      if (typeof p.stock === "number" && p.stock < qty) return json({ error: `Sin stock suficiente: ${sku}` }, 400);
      if (ofertas.has(p.sku) && qty > 1) return json({ error: `La oferta aceptada vale para 1 unidad: ${sku}` }, 400);
      const unitPrice = ofertas.get(p.sku) ?? Number(p.price_sale);
      if (!unitPrice || unitPrice <= 0) return json({ error: `Producto sin precio válido: ${sku}` }, 400);
      const totalPrice = unitPrice * qty;
      subtotal += totalPrice;
      orderItems.push({ product_id: p.id, sku: p.sku, name: p.name, quantity: qty, unit_price: unitPrice, total_price: totalPrice });
    }

    // Cupón de descuento (29-12): se calcula aquí; el despacho no se descuenta.
    const cupon = await aplicarCupon(supabase, body.cupon, subtotal, ofertas.size > 0, email);
    if (!cupon.ok) return json({ error: cupon.error, code: "cupon_invalido" }, 400);
    const descuento = cupon.descuento;
    const productos = subtotal - descuento;

    let shipping = 0;
    let carrier: string | null = null;
    if (delivery.method === "home_delivery") {
      const q = cotizarDespacho(delivery.shipping_address.region, delivery.shipping_address.comuna, body.delivery?.carrier, body.delivery?.modalidad, productos);
      if (!q.ok) return json({ error: q.error }, 400);
      shipping = q.shipping;
      carrier = q.carrier;
      if (q.carrier_nombre) (delivery.shipping_address as Record<string, unknown>).carrier_nombre = q.carrier_nombre;
      delivery.shipping_status = q.shipping_status;
      delivery.shipping_address.comuna = q.comuna;
      delivery.shipping_address.modalidad = q.modalidad;
    }

    // Tope contra pedidos en serie (SV-0220): antes de crear cliente, pedido y reserva.
    const limite = await revisarLimitePedido(supabase, email);
    if (!limite.ok) return json({ error: MSG_LIMITE, code: "limite_pedidos" }, 429);

    // Cliente: reutilizar si existe (sin modificarlo); crear si es nuevo. Mismo patrón que webpay-create-transaction.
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
        payment_method: "mercadopago",
        delivery_method: delivery.method,
        shipping_status: delivery.shipping_status,
        shipping_address: delivery.shipping_address,
        notes: vin ? JSON.stringify({ vehiculo: { vin } }) : null,
      })
      .select()
      .single();
    if (orderErr) {
      console.error("orderErr", JSON.stringify(orderErr));
      throw orderErr;
    }
    if (cupon.codigo && !(await cuponSigueDisponible(supabase, cupon.codigo, cupon.usosMax ?? 1))) {
      await supabase.from("orders").update({ status: "cancelled", notes: "Cupón usado por otro pedido al mismo tiempo" }).eq("id", order.id);
      return json({ error: MSG_CUPON, code: "cupon_invalido" }, 409);
    }

    const { error: itemsErr } = await supabase.from("order_items").insert(orderItems.map((oi) => ({ ...oi, order_id: order.id })));
    if (itemsErr) {
      console.error("itemsErr", JSON.stringify(itemsErr));
      throw itemsErr;
    }

    // Reserva central ANTES de crear el link de pago (misma duración que el vencimiento del link).
    const reserva = await reservarPedido(supabase, order.id, "mercadopago", MP_LINK_MINUTOS);
    if (!reserva.ok) {
      await supabase.from("orders").update({ status: "cancelled", notes: "Sin disponibilidad al crear el pago" }).eq("id", order.id);
      const cuales = reserva.noDisponibles?.length ? `: ${reserva.noDisponibles.join(", ")}` : "";
      return json({ error: `Esta pieza ya no está disponible o la está pagando otra persona${cuales}. Escríbanos por WhatsApp y le confirmamos.` }, 409);
    }

    const mpPayload = {
      items: [
        // Con cupón, Mercado Pago no acepta líneas negativas: los productos van en una sola línea ya descontada.
        ...(descuento > 0
          ? [{ title: `Pedido #${order.id} (${orderItems.length} repuesto${orderItems.length > 1 ? "s" : ""}, cupón ${cupon.codigo} -${cupon.porcentaje}%)`.slice(0, 250), quantity: 1, unit_price: productos, currency_id: "CLP" }]
          : orderItems.map((oi) => ({ title: oi.name, quantity: oi.quantity, unit_price: oi.unit_price, currency_id: "CLP" }))),
        ...(shipping > 0 ? [{ title: `Despacho ${delivery.shipping_address.modalidad === "economico" ? "económico " : ""}a ${delivery.shipping_address.comuna}`, quantity: 1, unit_price: shipping, currency_id: "CLP" }] : []),
      ],
      payer: {
        email,
        name: customerInput.first_name ? String(customerInput.first_name).slice(0, 100) : undefined,
        surname: customerInput.last_name ? String(customerInput.last_name).slice(0, 100) : undefined,
      },
      external_reference: String(order.id),
      // receipt_key (10-dic): con la clave la página de retorno consulta el pedido real (webpay-receipt)
      // y solo dice "¡Pago confirmado!" y manda purchase a GA4 cuando el webhook lo dejó "completed".
      back_urls: {
        success: `${SITE_URL}/pago-exitoso.html?order=${order.id}&k=${order.receipt_key}`,
        failure: `${SITE_URL}/pago-fallido.html?order=${order.id}&k=${order.receipt_key}`,
        pending: `${SITE_URL}/pago-pendiente.html?order=${order.id}&k=${order.receipt_key}`,
      },
      auto_return: "approved",
      // P0 (10-dic-2026): cada pieza es única. Un link de pago sin vencimiento puede pagarse semanas
      // después, cuando la pieza ya se vendió por otro canal (caso real: pedidos #37/#38/#52/#57 quedaron
      // "pending" con links vigentes). El link vence a los MP_LINK_MINUTOS y se excluyen los medios que
      // quedan "pendientes" por días (efectivo/cupón), que no sirven para una pieza única.
      expires: true,
      expiration_date_from: new Date(Date.now() - 60_000).toISOString(),
      expiration_date_to: new Date(Date.now() + MP_LINK_MINUTOS * 60_000).toISOString(),
      payment_methods: { excluded_payment_types: [{ id: "ticket" }, { id: "atm" }] },
      notification_url: `${SUPABASE_URL}/functions/v1/mp-webhook`,
      statement_descriptor: "AUTOPARTSCHILE",
    };

    const mpRes = await fetch("https://api.mercadopago.com/checkout/preferences", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${MP_ACCESS_TOKEN}` },
      body: JSON.stringify(mpPayload),
    });
    const mpData = await mpRes.json();

    if (!mpRes.ok) {
      console.error("mpErr", mpRes.status, JSON.stringify(mpData));
      await supabase.from("orders").update({ status: "cancelled", notes: JSON.stringify(mpData) }).eq("id", order.id);
      await liberarPedido(supabase, order.id, "cancelada", "Mercado Pago no creó la preferencia");
      return json({ error: "Error creando preferencia de pago" }, 502);
    }

    await supabase.from("orders").update({ mp_preference_id: mpData.id }).eq("id", order.id);

    return json({ order_id: order.id, preference_id: mpData.id, init_point: mpData.init_point, sandbox_init_point: mpData.sandbox_init_point });
  } catch (err) {
    console.error("fatal", JSON.stringify(serializeErr(err)));
    return json({ error: "Error interno" }, 500);
  }
}));
