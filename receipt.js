/* Resultado del pago (Webpay y Mercado Pago) en /pago-exitoso, /pago-pendiente y /pago-fallido.
 * La página nunca da un pago por confirmado sin preguntarle al servidor: con ?order=<id>&k=<clave>
 * consulta el pedido y recién con status "completed" dice "¡Pago confirmado!" y manda purchase a GA4.
 * Sin clave (links viejos) la página queda con su texto neutro: "Estamos confirmando su pago".
 * Todo el texto se inserta con textContent (sin HTML de datos). */
(function () {
  var params = new URLSearchParams(window.location.search);
  var order = params.get("order");
  var key = params.get("k");
  var box = document.getElementById("voucher");
  if (!order || !key || !box) return;

  var ENDPOINT = "https://zlyforhywunqhitrdreo.supabase.co/functions/v1/webpay-receipt";
  var page = document.body.getAttribute("data-result"); // ok | fail | pending
  var url = ENDPOINT + "?order=" + encodeURIComponent(order) + "&k=" + encodeURIComponent(key);
  var qs = "?order=" + encodeURIComponent(order) + "&k=" + encodeURIComponent(key);
  var POLL_MS = window.__apcReceiptPollMs || 5000;
  var POLL_MAX = 36; // ~3 minutos

  function clp(n) {
    return "$" + Math.round(Number(n) || 0).toLocaleString("es-CL") + " CLP";
  }
  function fecha(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleString("es-CL", { timeZone: "America/Santiago", dateStyle: "long", timeStyle: "short" });
  }
  function row(tbody, label, value) {
    if (value === null || value === undefined || value === "") return;
    var tr = document.createElement("tr");
    var th = document.createElement("th");
    var td = document.createElement("td");
    th.textContent = label;
    td.textContent = value;
    tr.appendChild(th);
    tr.appendChild(td);
    tbody.appendChild(tr);
  }
  function setText(sel, text) {
    var el = document.querySelector(sel);
    if (el) el.textContent = text;
  }
  function setIcon(name) {
    var use = document.querySelector(".resultado-icon use");
    if (use) use.setAttribute("href", "/img/i.svg#" + name);
  }
  function esMP(d) { return d.payment_method === "mercadopago"; }
  function pasarela(d) { return esMP(d) ? "Mercado Pago" : "el banco"; }

  // ---- medición: purchase SOLO cuando el servidor confirma el pedido como pagado ----
  // transaction_id = N° de pedido (el mismo en GA4 y en /admin); monto = el del servidor.
  // Se manda una sola vez por pedido en este navegador (y GA4 descarta transaction_id repetidos).
  var SENT_KEY = "apc_ga_sent_v1";
  function alreadySent(tag) {
    try { return (JSON.parse(localStorage.getItem(SENT_KEY) || "[]")).indexOf(tag) !== -1; } catch (e) { return false; }
  }
  function markSent(tag) {
    try {
      var l = JSON.parse(localStorage.getItem(SENT_KEY) || "[]");
      l.push(tag);
      localStorage.setItem(SENT_KEY, JSON.stringify(l.slice(-50)));
    } catch (e) {}
  }
  function ga(eventName, p, tag) {
    if (alreadySent(tag)) return;
    try {
      if (typeof window.gtag !== "function") return;
      window.gtag("event", eventName, p);
      markSent(tag);
    } catch (e) {}
  }
  function gaItemsFrom(d) {
    return (d.items || []).map(function (i) {
      return { item_name: String(i.name || ""), price: Number(i.unit_price) || 0, quantity: Number(i.quantity) || 1 };
    });
  }
  function measure(d) {
    var tx = "web-" + String(d.order_id || order);
    var value = Math.round(Number(d.amount) || 0);
    var tipo = esMP(d) ? "mercadopago" : "webpay";
    if (page === "ok" && d.status === "completed") {
      // En revisión (p. ej. "pagada sin stock": se devuelve) no es venta todavía: no se mide purchase.
      if (!d.in_review) ga("purchase", { transaction_id: tx, value: value, currency: d.currency || "CLP", payment_type: tipo, items: gaItemsFrom(d) }, "purchase:" + tx);
      // Pago recibido por el servidor (también si queda en revisión): se vacía el carrito para que no vuelva a pagar.
      try {
        if (window.apcCart) window.apcCart.clear();
        else localStorage.removeItem("apc_cart_v1");
      } catch (e) {}
    } else if (page === "fail" && (d.status === "cancelled" || d.status === "refunded")) {
      ga("payment_failed", { transaction_id: tx, value: value, currency: d.currency || "CLP", payment_type: tipo, stage: "pasarela" }, "failed:" + tx);
    }
  }

  // Mientras el pago siga "pending", se vuelve a consultar; al resolverse se recarga la página que corresponde.
  function poll(attempt) {
    if (attempt >= POLL_MAX) return;
    setTimeout(function () {
      fetch(url, { cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (d && d.status === "completed") window.location.replace("/pago-exitoso.html" + qs);
          else if (d && (d.status === "cancelled" || d.status === "refunded")) window.location.replace("/pago-fallido.html" + qs);
          else if (d && d.status === "processing") window.location.replace("/pago-exitoso.html" + qs);
          else poll(attempt + 1);
        })
        .catch(function () { poll(attempt + 1); });
    }, POLL_MS);
  }

  function encabezado(d) {
    var enRevision = !!d.in_review || d.status === "processing";
    if (d.status === "completed" && !enRevision) {
      if (page !== "ok") { window.location.replace("/pago-exitoso.html" + qs); return false; }
      setIcon("check");
      setText(".resultado-box h1", "¡Pago confirmado!");
      setText(".resultado-box p", "Recibimos su pago. Le escribiremos por WhatsApp para coordinar el despacho o el retiro de su repuesto.");
      return true;
    }
    if (d.status === "completed" || d.status === "processing") {
      if (page !== "ok") { window.location.replace("/pago-exitoso.html" + qs); return false; }
      setIcon("clock");
      setText(".resultado-box h1", "Recibimos su pago");
      setText(".resultado-box p", "Lo estamos revisando junto con la disponibilidad del repuesto. Le escribiremos por WhatsApp a la brevedad. No vuelva a pagar.");
      return true;
    }
    if (d.status === "cancelled" || d.status === "refunded") {
      if (page !== "fail") { window.location.replace("/pago-fallido.html" + qs); return false; }
      if (d.status === "refunded") {
        setText(".resultado-box h1", "El pago fue anulado");
        setText(".resultado-box p", "Escríbanos por WhatsApp con su número de pedido y le contamos el estado.");
      }
      return true;
    }
    // pending (u otro estado aún sin resolver): nunca se dice "confirmado".
    if (page === "fail") return true; // la pasarela informó rechazo; el pedido aún no se actualiza
    setIcon("clock");
    setText(".resultado-box h1", "Estamos confirmando su pago");
    setText(".resultado-box p", pasarela(d).charAt(0).toUpperCase() + pasarela(d).slice(1) + " aún no nos confirma el resultado. Esto puede tardar unos minutos. No vuelva a pagar: apenas se confirme le escribiremos por WhatsApp.");
    poll(0);
    return true;
  }

  fetch(url, { cache: "no-store" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      if (!d) return;
      if (!encabezado(d)) return;
      measure(d);

      var confirmado = page === "ok" && d.status === "completed";
      var table = document.createElement("table");
      table.className = "voucher-table";
      var tbody = document.createElement("tbody");
      table.appendChild(tbody);

      row(tbody, "Comercio", d.merchant);
      row(tbody, "Medio de pago", esMP(d) ? "Mercado Pago" : "Webpay");
      row(tbody, "Orden de compra", d.buy_order);
      row(tbody, "Monto", clp(d.amount));

      if (confirmado) {
        row(tbody, "Código de autorización", d.authorization_code);
        row(tbody, "Fecha", fecha(d.transaction_date));
        row(tbody, "Tipo de pago", d.payment_type);
        row(tbody, "Tipo de cuotas", d.installments_type);
        if (d.installments_number && d.installments_number > 0) {
          row(tbody, "Cantidad de cuotas", String(d.installments_number));
          if (d.installments_amount) row(tbody, "Monto de cada cuota", clp(d.installments_amount));
        }
        row(tbody, "Tarjeta terminada en", d.card_last4 ? "**** " + d.card_last4 : "");
      } else if (d.transaction_date) {
        row(tbody, "Fecha", fecha(d.transaction_date));
      }

      var desc = (d.items || []).map(function (i) { return i.quantity + " × " + i.name; }).join("; ");
      row(tbody, "Detalle de la compra", desc);

      var title = document.createElement("h2");
      title.className = "voucher-title";
      title.textContent = confirmado ? "Comprobante de pago" : "Detalle del pedido";
      box.appendChild(title);
      box.appendChild(table);

      if (page === "fail" && d.status !== "refunded") {
        var p = document.createElement("p");
        p.className = "voucher-note";
        p.textContent = "Posibles causas: datos de la tarjeta incorrectos, saldo o cupo insuficiente, tarjeta bloqueada o no habilitada para compras por internet, autenticación del banco no completada, o el pago fue anulado o expiró. Si el pago fue rechazado, no se hizo ningún cargo; puede intentar con otra tarjeta.";
        box.appendChild(p);
      }
      box.hidden = false;
    })
    .catch(function () { /* la página ya muestra el mensaje general */ });
})();
