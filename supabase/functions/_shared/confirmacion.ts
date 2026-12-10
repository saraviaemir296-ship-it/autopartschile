import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";

/**
 * Confirmación escrita de la compra a distancia (Ley 19.496, art. 12 A): correo al cliente con el
 * pedido, el medio de pago y las condiciones que aceptó. Un solo mecanismo para Webpay, Mercado Pago
 * y cualquier otro canal que marque el pedido como pagado.
 *
 * PREPARADO, NO ACTIVO: solo envía si existen los secretos BREVO_API_KEY y CONFIRM_FROM_EMAIL.
 * Reglas:
 *  - Nunca toca status, stock ni montos: una falla del correo no afecta el pago ni el pedido.
 *  - Idempotente: si ya figura "enviado", no vuelve a enviar.
 *  - Sin duplicados en paralelo: antes de enviar "reserva" el envío con un update condicionado
 *    (solo gana quien ve el mismo notes que leyó). Si dos avisos llegan juntos, uno solo envía.
 *  - Reintentos controlados: máximo MAX_INTENTOS; cada intento queda registrado en notes.
 *  - Datos personales: el registro guarda solo estado, id del mensaje, versión y fechas; el correo
 *    del comprador no se copia a notes ni a logs.
 */
export const CONDICIONES_VERSION = "2026-12-09-provisional";
export const MAX_INTENTOS = 3;
const ENVIO_COLGADO_MS = 10 * 60 * 1000; // un "enviando" más viejo que esto se considera caído

/**
 * Texto ÍNTEGRO de cada versión de condiciones. Nunca se edita una versión publicada: se agrega una nueva.
 * Así, con la versión guardada en el pedido, siempre se recupera exactamente lo que el cliente aceptó.
 */
export const CONDICIONES: Record<string, string> = {
  "2026-12-09-provisional": `
<ul>
<li>Repuesto original <b>usado</b>, en el estado informado en la ficha, las fotos, el video y el chat (art. 14 de la Ley 19.496). Esto no limita los demás derechos que correspondan conforme a la ley.</li>
<li><b>Derecho a retracto:</b> las compras realizadas mediante nuestro sitio web u otros canales de contratación a distancia están sujetas al derecho a retracto de la Ley N.º 19.496 y su normativa complementaria. Cuando corresponda, puede ejercerlo dentro de los 10 días siguientes a la recepción del producto, sin perjuicio de las extensiones de plazo que contempla la ley. Las excepciones legalmente aplicables se informan de manera expresa y destacada antes de la compra. En componentes instalados, intervenidos, modificados o utilizados más allá de su inspección, se evalúan las circunstancias particulares conforme a la normativa vigente. El derecho a retracto es independiente de las garantías legales o voluntarias.</li>
<li><b>Garantía voluntaria:</b> piezas mecánicas, de carrocería e interior: 7 días de garantía de funcionamiento desde la entrega. Piezas eléctricas y electrónicas usadas: no incluyen garantía comercial voluntaria adicional; su estado y las pruebas realizadas se informan antes de la compra. Lo anterior no limita los derechos que correspondan conforme a la legislación vigente.</li>
<li><b>Cambio voluntario por incompatibilidad:</b> si la compatibilidad no se confirmó con foto del padrón y del número de parte, puede pedir otra pieza o un abono avisando dentro de 5 días desde la recepción, sin instalar ni intervenir. Este plazo no limita el retracto ni otros derechos legales.</li>
<li>Si nos equivocamos (pieza distinta, estado distinto al informado o compatibilidad confirmada por escrito que no corresponde), le cambiamos la pieza o devolvemos el 100% de lo pagado por ella y pagamos el envío de vuelta.</li>
<li>Para ejercer sus derechos: WhatsApp +56 9 5381 7335, indicando su número de pedido. Condiciones completas en desarmaduriasaravia.cl/garantias.</li>
</ul>`,
};

const MEDIO: Record<string, string> = { webpay: "Webpay (tarjeta)", mercadopago: "Mercado Pago" };

type Registro = { estado: "enviando" | "enviado" | "error" | "incierto" | "prueba"; destino?: "cliente" | "prueba"; intentos: number; message_id?: string | null; version: string; medio_pago: string; at: string; error?: string };
export type ResultadoConfirmacion = "enviado" | "ya_enviado" | "omitido" | "en_curso" | "agotado" | "error" | "incierto" | "prueba";

/**
 * Modo de envío. Cargar los secretos de Brevo NO activa envíos a clientes:
 *  - CONFIRM_MODO = "real"  → se envía al correo del cliente (requiere autorización de Emir).
 *  - cualquier otro valor   → solo se envía a CONFIRM_TEST_TO (correo autorizado de prueba), con asunto [PRUEBA].
 *    Sin CONFIRM_TEST_TO no se envía nada.
 */
function modoEnvio(): { real: boolean; destinoPrueba: string | null } {
  const real = Deno.env.get("CONFIRM_MODO") === "real";
  return { real, destinoPrueba: real ? null : (Deno.env.get("CONFIRM_TEST_TO") || null) };
}

function esc(s: unknown) {
  return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
}

function leerNotes(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try { const v = JSON.parse(raw); return v && typeof v === "object" ? v : { notas_previas: raw }; } catch { return { notas_previas: raw }; }
}

/** Datos de condiciones aceptadas para guardar en notes al crear el pedido (Webpay y Mercado Pago). */
export function condicionesAceptadas(input: unknown) {
  const c = (input ?? {}) as { version?: unknown; aceptadas?: unknown };
  return {
    version: String(c.version ?? "sin-version").slice(0, 40),
    aceptadas: c.aceptadas === true,
    registradas_at: new Date().toISOString(),
  };
}

export async function enviarConfirmacion(supabase: SupabaseClient, orderId: number, medioPago: string): Promise<ResultadoConfirmacion> {
  const key = Deno.env.get("BREVO_API_KEY");
  const from = Deno.env.get("CONFIRM_FROM_EMAIL");
  // Razón social y RUT reales de quien vende: se cargan como secretos; sin ellos no se envía (no se inventan).
  const razon = Deno.env.get("VENDEDOR_RAZON_SOCIAL");
  const rutVend = Deno.env.get("VENDEDOR_RUT");
  if (!key || !from || !razon || !rutVend) return "omitido";
  const modo = modoEnvio();
  if (!modo.real && !modo.destinoPrueba) return "omitido";
  try {
    const { data: order } = await supabase.from("orders").select("id, status, total, subtotal, shipping, delivery_method, carrier, notes, customer_id, created_at").eq("id", orderId).single();
    if (!order || order.status !== "completed") return "omitido"; // solo pedidos pagados
    const notes = leerNotes(order.notes);
    const prev = notes.confirmacion_escrita as Registro | undefined;
    if (prev?.estado === "enviado") return "ya_enviado";
    if (prev?.estado === "prueba" && !modo.real) return "ya_enviado"; // en modo prueba, una sola copia por pedido
    // Incierto: Brevo pudo haber aceptado el correo y se perdió la respuesta. No se reenvía solo (podría duplicar):
    // queda para revisión humana (ver el registro en Brevo por número de pedido).
    if (prev?.estado === "incierto") return "incierto";
    if (prev?.estado === "enviando") {
      if (Date.now() - Date.parse(prev.at) < ENVIO_COLGADO_MS) return "en_curso";
      const marcado: Registro = { ...prev, estado: "incierto", error: "proceso caído durante el envío: revisar en Brevo antes de reenviar" };
      await supabase.from("orders").update({ notes: JSON.stringify({ ...notes, confirmacion_escrita: marcado }) }).eq("id", orderId).eq("notes", order.notes);
      return "incierto";
    }
    const intentos = (prev?.intentos ?? 0) + 1;
    if (intentos > MAX_INTENTOS) return "agotado";

    // Reserva del envío: update condicionado al notes leído. Si otro proceso escribió antes, no enviamos.
    const reservando: Registro = { estado: "enviando", destino: modo.real ? "cliente" : "prueba", intentos, version: CONDICIONES_VERSION, medio_pago: medioPago, at: new Date().toISOString() };
    const notesReserva = JSON.stringify({ ...notes, confirmacion_escrita: reservando });
    let q = supabase.from("orders").update({ notes: notesReserva }).eq("id", orderId);
    q = order.notes === null ? q.is("notes", null) : q.eq("notes", order.notes);
    const { data: claim, error: claimErr } = await q.select("id");
    if (claimErr || !claim || claim.length === 0) return "en_curso";

    const { data: cust } = await supabase.from("customers").select("email").eq("id", order.customer_id).single();
    const { data: items } = await supabase.from("order_items").select("sku, name, quantity, unit_price, total_price, metadata").eq("order_id", orderId);
    // Condición por pieza: primero la instantánea guardada en el pedido (order_items.metadata.instantanea);
    // si no existe, products.condicion. Nunca se supone "usado": si no hay dato verificado se dice que no está registrada.
    const skus = (items ?? []).map((i) => i.sku).filter(Boolean);
    const condPorSku: Record<string, string> = {};
    for (const i of items ?? []) {
      const c = (i as { metadata?: { instantanea?: { condicion?: string } } }).metadata?.instantanea?.condicion;
      if (c && c !== "no_informada") condPorSku[i.sku] = c;
    }
    const faltan = skus.filter((k) => !condPorSku[k]);
    if (faltan.length) {
      const { data: prods } = await supabase.from("products").select("sku, condicion").in("sku", faltan);
      for (const pr of prods ?? []) {
        const c = String(pr.condicion ?? "").trim().toLowerCase();
        if (/^nuev/.test(c)) condPorSku[pr.sku] = "nuevo";
        else if (/^usad/.test(c)) condPorSku[pr.sku] = "usado";
        else if (/^reacond|^refacc/.test(c)) condPorSku[pr.sku] = "reacondicionado";
      }
    }
    const aceptadas = notes.condiciones as { version?: string; registradas_at?: string } | undefined;

    let final: Registro;
    if (!cust?.email) {
      final = { ...reservando, estado: "error", error: "pedido sin correo" };
    } else {
      const pesos = (n: unknown) => "$" + Number(n ?? 0).toLocaleString("es-CL");
      const filas = (items ?? []).map((i) => `<tr><td>${esc(i.name)} (SKU ${esc(i.sku)}) — ${condPorSku[i.sku] ?? "condición según la ficha publicada (no registrada en el pedido)"}</td><td>${esc(i.quantity)}</td><td>${pesos(i.unit_price)}</td><td>${pesos(i.total_price)}</td></tr>`).join("");
      const version = aceptadas?.version && CONDICIONES[aceptadas.version] ? aceptadas.version : CONDICIONES_VERSION;
      const fechaCompra = new Date(order.created_at).toLocaleString("es-CL", { timeZone: "America/Santiago" });
      const despacho = order.delivery_method === "home_delivery" ? `Despacho a domicilio${order.carrier ? " (" + esc(order.carrier) + ")" : ""}: ${pesos(order.shipping)}` : "Retiro en Av. Lo Blanco 1072, La Pintana, coordinando día y hora por WhatsApp";
      const html = `<p>Gracias por su compra. Esta es la confirmación escrita de su contrato.</p>
<p><b>Vendedor:</b> ${esc(razon)} · RUT ${esc(rutVend)} · Av. Lo Blanco 1072, La Pintana, Santiago · nombre comercial Desarmaduría Saravia</p>
<p><b>Pedido #${esc(order.id)}</b> · Fecha de compra: ${esc(fechaCompra)} · Pagado con ${esc(MEDIO[medioPago] ?? medioPago)}</p>
<table border="1" cellpadding="4" cellspacing="0"><tr><th>Repuesto</th><th>Cant.</th><th>Precio unitario</th><th>Total</th></tr>${filas}</table>
<p>Subtotal: ${pesos(order.subtotal)} · ${despacho} · <b>Total pagado: ${pesos(order.total)}</b></p>
<p><b>Condiciones de su compra</b> (versión ${esc(version)}${aceptadas?.registradas_at ? `, aceptadas el ${esc(new Date(aceptadas.registradas_at).toLocaleString("es-CL", { timeZone: "America/Santiago" }))}` : ""}). Copia íntegra:</p>${CONDICIONES[version]}
<p>Contacto: WhatsApp +56 9 5381 7335 · desarmaduriasaravia.cl</p>
<p>Guarde o imprima este correo como confirmación escrita de su compra.</p>`;
      let res: Response | null = null;
      let out: { messageId?: string; message?: string } = {};
      let sinRespuesta = false;
      try {
        res = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({
            sender: { name: "Desarmaduría Saravia", email: from },
            to: [{ email: modo.real ? cust.email : modo.destinoPrueba! }],
            subject: `${modo.real ? "" : "[PRUEBA] "}Confirmación de su compra #${order.id} — Desarmaduría Saravia`,
            htmlContent: html,
          }),
        });
        out = await res.json().catch(() => ({}));
      } catch (e) {
        out = { message: String(e).slice(0, 120) };
        sinRespuesta = res === null; // la petición pudo llegar a Brevo: no sabemos si aceptó
      }
      // "enviado" = Brevo ACEPTÓ el correo, no que llegó. La entrega real se confirma con el evento de Brevo.
      final = res?.ok
        ? { ...reservando, estado: modo.real ? "enviado" : "prueba", message_id: out.messageId ?? null }
        : sinRespuesta
          ? { ...reservando, estado: "incierto", error: `sin respuesta de Brevo: ${String(out.message ?? "").slice(0, 100)}` }
          : { ...reservando, estado: "error", error: `brevo ${res?.status}: ${String(out.message ?? "").slice(0, 120)}` };
    }
    await supabase.from("orders").update({ notes: JSON.stringify({ ...notes, confirmacion_escrita: final }) }).eq("id", orderId).eq("notes", notesReserva);
    return final.estado === "enviado" ? "enviado" : final.estado === "prueba" ? "prueba" : final.estado === "incierto" ? "incierto" : "error";
  } catch (_e) {
    return "error";
  }
}

/** Reintento controlado de confirmaciones fallidas (lo llama el reconciliador que ya existe). */
export async function reintentarConfirmaciones(supabase: SupabaseClient, limite = 10): Promise<number> {
  if (!Deno.env.get("BREVO_API_KEY") || !Deno.env.get("CONFIRM_FROM_EMAIL") || !Deno.env.get("VENDEDOR_RAZON_SOCIAL") || !Deno.env.get("VENDEDOR_RUT")) return 0;
  const desde = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
  const { data } = await supabase.from("orders").select("id, payment_method, notes").eq("status", "completed").gte("created_at", desde).limit(200);
  let n = 0;
  for (const o of data ?? []) {
    if (n >= limite) break;
    const reg = leerNotes(o.notes).confirmacion_escrita as Registro | undefined;
    if (reg?.estado === "enviado" || reg?.estado === "incierto" || reg?.estado === "prueba") continue;
    if ((reg?.intentos ?? 0) >= MAX_INTENTOS) continue;
    await enviarConfirmacion(supabase, o.id, String(o.payment_method ?? "web"));
    n++;
  }
  return n;
}
