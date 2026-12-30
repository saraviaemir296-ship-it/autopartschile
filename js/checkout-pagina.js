/* Movido desde el HTML (SV-0221): la CSP de pago no permite JavaScript en línea. */
(function () {
  "use strict";
  var MP_ENDPOINT = "https://zlyforhywunqhitrdreo.supabase.co/functions/v1/mp-create-preference";
  var WEBPAY_ENDPOINT = "https://zlyforhywunqhitrdreo.supabase.co/functions/v1/webpay-create-transaction";
  var STORAGE_KEY = "apc_checkout_customer";
  // Clave pública (rol anon) de Supabase: solo lectura de catálogo y RPC públicas.
  var SB_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpseWZvcmh5d3VucWhpdHJkcmVvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE4MDMyNzUsImV4cCI6MjA5NzM3OTI3NX0.jQs_DTUWevii5dxjFSHVcRGrtT0XnKfoLkkxB9BuJAw";

  // WEBPAY_LIVE (2026-09-21): mismo flag y mismo motivo que ya existe en checkout.js —
  // Webpay Plus sigue corriendo contra el ambiente de INTEGRACIÓN de Transbank
  // (confirmado con un diagnóstico real: WEBPAY_ENV/WEBPAY_COMMERCE_CODE/WEBPAY_API_KEY
  // no están seteados en Supabase). Esta página de checkout completo mostraba el botón
  // de Webpay sin ningún guard mientras checkout.js (el modal del carrito) ya lo ocultaba
  // desde esa fecha — un cliente real podía llegar aquí y usar un método de pago que
  // nunca cobra de verdad. Cuando se configuren las credenciales reales de Transbank en
  // Supabase (WEBPAY_ENV=production + WEBPAY_COMMERCE_CODE + WEBPAY_API_KEY), cambiar a true.
  var WEBPAY_LIVE = true; // 2026-10-19: credenciales productivas Transbank cargadas (WEBPAY_ENV=production)
  if (!WEBPAY_LIVE) {
    var webpayBtn = document.getElementById("co-pay-webpay-btn");
    var webpayNote = document.getElementById("co-webpay-note");
    if (webpayBtn) webpayBtn.style.display = "none";
    if (webpayNote) webpayNote.style.display = "block";
  }

  function loadSavedCustomer() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); } catch (e) { return {}; }
  }
  function saveCustomer(c) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(c)); } catch (e) {}
  }
  function getCart() {
    try { var raw = JSON.parse(localStorage.getItem("apc_cart_v1") || "[]"); return Array.isArray(raw) ? raw : []; } catch (e) { return []; }
  }
  function formatPrice(n) {
    n = Math.round(Number(n) || 0);
    return "$" + n.toLocaleString("es-CL");
  }

  function validRut(rutRaw) {
    var rut = String(rutRaw || "").replace(/[.\s]/g, "").toUpperCase();
    var m = rut.match(/^(\d{1,8})-?([0-9K])$/);
    if (!m) return false;
    var body = m[1], dv = m[2];
    var sum = 0, mul = 2;
    for (var i = body.length - 1; i >= 0; i--) {
      sum += parseInt(body[i], 10) * mul;
      mul = mul === 7 ? 2 : mul + 1;
    }
    var res = 11 - (sum % 11);
    var expected = res === 11 ? "0" : res === 10 ? "K" : String(res);
    return dv === expected;
  }
  function validEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v || ""); }
  function validPhone(v) { return String(v || "").replace(/[^\d]/g, "").length >= 8; }

  function redirectPost(url, params) {
    var form = document.createElement("form");
    form.method = "POST";
    form.action = url;
    Object.keys(params).forEach(function (key) {
      var input = document.createElement("input");
      input.type = "hidden";
      input.name = key;
      input.value = params[key];
      form.appendChild(input);
    });
    document.body.appendChild(form);
    form.submit();
  }

  var formEl = document.getElementById("co-form");
  var emptyEl = document.getElementById("co-empty");
  var cartItemsEl = document.getElementById("co-cart-items");
  var addressFields = document.getElementById("co-address-fields");
  var optPickup = document.getElementById("opt-pickup");
  var sumProducts = document.getElementById("co-sum-products");
  var sumShipping = document.getElementById("co-sum-shipping");
  var sumTotal = document.getElementById("co-sum-total");
  var sumTotalLabel = document.getElementById("co-sum-total-label");
  var disclaimerEl = document.getElementById("co-disclaimer");
  var globalErrorEl = document.getElementById("co-global-error");

  function renderCart() {
    var cart = getCart();
    if (cart.length === 0) {
      emptyEl.style.display = "block";
      formEl.style.display = "none";
      var stk = document.getElementById("co-sticky"); if (stk) stk.classList.remove("on");
      return false;
    }
    emptyEl.style.display = "none";
    formEl.style.display = "block";
    cartItemsEl.innerHTML = "";
    var subtotal = 0;
    cart.forEach(function (it) {
      subtotal += it.price * it.qty;
      var row = document.createElement("div");
      row.className = "co-cart-row";
      var nameSpan = document.createElement("span");
      nameSpan.textContent = it.name + (it.offer ? " (precio de su oferta) " : " ");
      var qtySpan = document.createElement("span");
      qtySpan.className = "qty";
      qtySpan.textContent = "x" + it.qty;
      nameSpan.appendChild(qtySpan);
      var priceSpan = document.createElement("span");
      priceSpan.className = "price";
      priceSpan.textContent = formatPrice(it.price * it.qty);
      row.appendChild(nameSpan);
      row.appendChild(priceSpan);
      var quitar = document.createElement("button");
      quitar.type = "button";
      quitar.className = "co-quitar";
      quitar.setAttribute("aria-label", "Quitar " + it.name);
      quitar.textContent = "Quitar";
      quitar.addEventListener("click", function () {
        var c = getCart().filter(function (x) { return x.sku !== it.sku; });
        if (window.apcCart && window.apcCart.save) window.apcCart.save(c); else try { localStorage.setItem("apc_cart_v1", JSON.stringify(c)); } catch (e) {}
        try { gtag("event", "remove_from_cart", { currency: "CLP", value: it.price * it.qty, items: [{ item_id: it.sku, item_name: it.name, price: it.price, quantity: it.qty }] }); } catch (e) {}
        if (renderCart()) { updateSummary(); guide(); }
      });
      row.appendChild(quitar);
      cartItemsEl.appendChild(row);
    });
    sumProducts.textContent = formatPrice(subtotal);
    updateSummary();
    return true;
  }

  // Entrega: 3 opciones (santiago / regiones / pickup). La tarifa de Santiago viene de
  // /js/tarifas-despacho.js solo para mostrarla; el cobro real lo calcula el servidor.
  var TARIFAS = window.APC_TARIFAS_RM || {};
  var TARIFAS_ECO = window.APC_TARIFAS_RM_ECO || {};
  var GRATIS_DESDE = window.APC_GRATIS_ECO_DESDE || Infinity;
  var DKEY = "apc_checkout_delivery";
  var comunaRM = document.getElementById("co-comuna-rm");
  var regionSel = document.getElementById("co-region");
  Object.keys(TARIFAS).sort(function (a, b) { return a.localeCompare(b, "es"); }).forEach(function (c) {
    var o = document.createElement("option");
    o.value = c;
    o.textContent = c + " — " + formatPrice(TARIFAS[c]);
    comunaRM.appendChild(o);
  });
  var CARRIER_TXT = { starken: "Starken", chilexpress: "Chilexpress", bluexpress: "Blue Express", tvp: "TVP", varmontt: "Varmontt" };

  function currentOpt() {
    var c = formEl.querySelector('input[name="delivery_opt"]:checked');
    return c ? c.value : "";
  }
  function currentDeliveryMethod() {
    var o = currentOpt();
    return o === "santiago" || o === "regiones" ? "home_delivery" : "pickup";
  }
  function currentModalidad() {
    var c = formEl.querySelector('input[name="modalidad"]:checked');
    return c ? c.value : "express";
  }
  function currentCarrier() {
    var c = formEl.querySelector('input[name="carrier"]:checked');
    return c ? c.value : "starken";
  }

  // Cupón de descuento (29-12). Aquí solo se muestra; el descuento real lo calcula el servidor de pago.
  var cupon = null; // { codigo, porcentaje }
  var cuponInput = document.getElementById("co-cupon-input");
  var cuponBtn = document.getElementById("co-cupon-btn");
  var cuponMsg = document.getElementById("co-cupon-msg");
  function descuentoCupon(sub) { return cupon ? Math.min(Math.round(sub * cupon.porcentaje / 100), sub) : 0; }
  function cuponAviso(txt, ok) { if (!cuponMsg) return; cuponMsg.textContent = txt; cuponMsg.className = "co-cupon-msg" + (txt ? (ok ? " ok" : " err") : ""); }
  function quitarCupon(txt) {
    cupon = null;
    try { sessionStorage.removeItem("apc_cupon"); } catch (e) {}
    cuponAviso(txt || "", false);
    updateSummary(); guide();
  }
  function aplicarCupon(codigo, silencioso) {
    codigo = String(codigo || "").trim().toUpperCase();
    if (!codigo) { quitarCupon(""); return; }
    if (!/^[A-Z0-9-]{4,32}$/.test(codigo)) { quitarCupon("El código no es válido."); return; }
    var email = String((formEl.querySelector('[name="email"]') || {}).value || "").trim().toLowerCase();
    if (cuponBtn) cuponBtn.disabled = true;
    fetch("https://zlyforhywunqhitrdreo.supabase.co/rest/v1/rpc/cupon_consultar", {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SB_ANON, Authorization: "Bearer " + SB_ANON },
      body: JSON.stringify({ p_codigo: codigo, p_email: email || null }),
    })
      .then(function (r) { return r.ok ? r.json() : { valido: false }; })
      .then(function (d) {
        if (d && d.valido) {
          cupon = { codigo: d.codigo, porcentaje: Number(d.porcentaje) };
          try { sessionStorage.setItem("apc_cupon", d.codigo); } catch (e) {}
          cuponAviso("Cupón " + d.codigo + " aplicado: " + d.porcentaje + "% de descuento en los productos.", true);
          if (cuponInput) cuponInput.value = d.codigo;
          updateSummary(); guide();
        } else if (!silencioso) {
          quitarCupon(email ? "El código no es válido para este correo o ya fue utilizado." : "Escriba primero su correo en el paso 1 y vuelva a aplicar el código.");
        } else { cupon = null; updateSummary(); guide(); }
      })
      .catch(function () { if (!silencioso) quitarCupon("No pudimos revisar el código. Intente de nuevo."); })
      .then(function () { if (cuponBtn) cuponBtn.disabled = false; });
  }
  if (cuponBtn) cuponBtn.addEventListener("click", function () { aplicarCupon(cuponInput && cuponInput.value); });
  if (cuponInput) cuponInput.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); aplicarCupon(cuponInput.value); } });
  (function precargarCupon() {
    var c = "";
    try { c = new URLSearchParams(location.search).get("cupon") || sessionStorage.getItem("apc_cupon") || ""; } catch (e) {}
    if (!c || !cuponInput) return;
    cuponInput.value = String(c).toUpperCase().slice(0, 32);
    var det = document.getElementById("co-cupon"); if (det) det.open = true;
    setTimeout(function () { aplicarCupon(cuponInput.value, true); }, 0);
  })();
  (function () {
    var em = formEl.querySelector('[name="email"]');
    if (em) em.addEventListener("change", function () { if (cuponInput && cuponInput.value && em.value.trim()) aplicarCupon(cuponInput.value, false); });
  })();

  function updateSummary() {
    var cart = getCart();
    var bruto = cart.reduce(function (n, it) { return n + it.price * it.qty; }, 0);
    var desc = descuentoCupon(bruto);
    var subtotal = bruto - desc; // lo que se cobra por productos (igual que el servidor)
    var opt = currentOpt();
    sumProducts.textContent = formatPrice(bruto);
    var cupRow = document.getElementById("co-sum-cupon");
    if (cupRow) {
      cupRow.hidden = !desc;
      if (desc) {
        document.getElementById("co-sum-cupon-lbl").textContent = "Descuento cupón " + cupon.codigo + " (" + cupon.porcentaje + "%)";
        document.getElementById("co-sum-cupon-v").textContent = "-" + formatPrice(desc);
      }
    }
    document.getElementById("co-tag-stgo").textContent = subtotal >= GRATIS_DESDE ? "gratis en 2 a 4 días" : "desde $5.000";
    ["santiago", "regiones", "pickup"].forEach(function (k) {
      document.getElementById("opt-" + k).classList.toggle("selected", opt === k);
    });
    addressFields.classList.toggle("show", opt === "santiago" || opt === "regiones");
    addressFields.classList.toggle("is-santiago", opt === "santiago");
    addressFields.classList.toggle("is-regiones", opt === "regiones");
    sumTotalLabel.textContent = "Total";
    sumTotal.textContent = formatPrice(subtotal);
    disclaimerEl.style.display = "block";
    if (opt === "santiago") {
      var fee = TARIFAS[comunaRM.value];
      var feeEco = TARIFAS_ECO[comunaRM.value];
      var speedBox = document.getElementById("co-speed");
      var gratis = subtotal >= GRATIS_DESDE;
      var hayEco = typeof feeEco === "number" && (gratis || feeEco < fee);
      if (gratis) feeEco = 0;
      speedBox.classList.toggle("on", typeof fee === "number" && hayEco);
      if (typeof fee === "number") {
        document.getElementById("co-fee-express").textContent = formatPrice(fee);
        document.getElementById("co-fee-eco").textContent = hayEco ? (feeEco === 0 ? "GRATIS" : formatPrice(feeEco)) : "";
        var eco = hayEco && currentModalidad() === "economico";
        var f = eco ? feeEco : fee;
        sumShipping.textContent = f === 0 ? "Gratis" : formatPrice(f);
        sumTotal.textContent = formatPrice(subtotal + f);
        disclaimerEl.textContent = eco
          ? "Despacho económico a " + comunaRM.value + ": llega en 2 a 4 días hábiles o el sábado, en nuestra ruta. Le avisamos el día por WhatsApp."
          : "Despacho a " + comunaRM.value + ": llega al otro día hábil. Le avisamos por WhatsApp cuando salga.";
      } else {
        sumShipping.innerHTML = '<span class="tbc">Elija su comuna</span>';
        disclaimerEl.textContent = "Valor fijo según su comuna. Llega al otro día hábil.";
      }
    } else if (opt === "regiones") {
      var name = CARRIER_TXT[currentCarrier()] || "Starken";
      sumShipping.innerHTML = '<span class="tbc">' + name + ' por pagar</span>';
      disclaimerEl.textContent = "Enviamos por " + name + " el día hábil siguiente al pago. El flete lo paga al recibir.";
    } else if (opt === "pickup") {
      sumShipping.textContent = "$0";
      disclaimerEl.textContent = "Retire en La Pintana. Le avisamos por WhatsApp cuando esté listo.";
    } else {
      sumShipping.innerHTML = '<span class="tbc">Elija cómo desea recibirlo</span>';
      disclaimerEl.style.display = "none";
    }
  }

  formEl.addEventListener("change", function (e) {
    var n = e.target && e.target.name;
    if (n === "delivery_opt" || n === "carrier" || n === "modalidad" || n === "comuna_rm" || n === "region") updateSummary();
  });

  // Recordar la entrega de la compra anterior (menos campos que llenar).
  function saveDelivery(fd) {
    try {
      var d = {};
      ["delivery_opt", "comuna_rm", "region", "comuna", "carrier", "modalidad", "direccion", "depto", "referencia"].forEach(function (k) { d[k] = fd.get(k) || ""; });
      localStorage.setItem(DKEY, JSON.stringify(d));
    } catch (e) {}
  }
  (function prefillDelivery() {
    var d = {};
    try { d = JSON.parse(localStorage.getItem(DKEY) || "{}"); } catch (e) {}
    ["comuna_rm", "region", "comuna", "direccion", "depto", "referencia"].forEach(function (k) {
      var el = formEl.querySelector('[name="' + k + '"]');
      if (el && d[k]) el.value = d[k];
    });
    ["delivery_opt", "carrier", "modalidad"].forEach(function (k) {
      if (!d[k]) return;
      var r = formEl.querySelector('input[name="' + k + '"][value="' + d[k] + '"]');
      if (r) r.checked = true;
    });
  })();

  function clearErrors() {
    formEl.querySelectorAll(".co-field.invalid,.co-step.invalid").forEach(function (f) { f.classList.remove("invalid"); });
    globalErrorEl.style.display = "none";
  }
  // Al corregir la entrega o marcar la casilla, se quita el aviso de ese paso.
  formEl.addEventListener("change", function (e) {
    var t = e.target;
    if (t && (t.name === "delivery_opt" || t.name === "acepta_usado")) { var st = t.closest(".co-step"); if (st) st.classList.remove("invalid"); }
  });
  function markInvalid(fieldName) {
    var field = formEl.querySelector('[data-field="' + fieldName + '"]');
    if (field) field.classList.add("invalid");
  }

  // Validación propia (el formulario lleva novalidate): marca cada error en su campo,
  // lleva la pantalla al primero y deja el foco ahí.
  function validate(fd) {
    clearErrors();
    var ok = true, first = null;
    function bad(name) { markInvalid(name); ok = false; if (!first) first = formEl.querySelector('[data-field="' + name + '"]'); }
    function badStep(input) { var st = input && input.closest(".co-step"); if (!st) return; st.classList.add("invalid"); ok = false; if (!first) first = st; }
    if (!fd.get("first_name")) bad("first_name");
    if (!fd.get("last_name")) bad("last_name");
    if (!validRut(fd.get("rut"))) bad("rut");
    if (!validEmail(fd.get("email"))) bad("email");
    if (!validPhone(fd.get("phone"))) bad("phone");
    var opt = currentOpt();
    if (!opt) badStep(formEl.querySelector('input[name="delivery_opt"]'));
    if (opt === "santiago" && typeof TARIFAS[fd.get("comuna_rm")] !== "number") bad("comuna_rm");
    if (opt === "regiones") {
      if (!fd.get("region")) bad("region");
      if (!String(fd.get("comuna") || "").trim()) bad("comuna");
    }
    if ((opt === "santiago" || opt === "regiones") && String(fd.get("direccion") || "").trim().length < 4) bad("direccion");
    if (!fd.get("acepta_usado")) badStep(formEl.querySelector('input[name="acepta_usado"]'));
    if (!ok) {
      globalErrorEl.textContent = "Revise lo marcado en rojo para continuar.";
      globalErrorEl.style.display = "block";
      if (first) {
        first.scrollIntoView({ block: "center", behavior: "smooth" });
        var foco = first.querySelector("input:not([type=hidden]),select");
        if (foco) try { foco.focus({ preventScroll: true }); } catch (e) { foco.focus(); }
      }
    }
    return ok;
  }

  // Prellenar datos guardados de una compra anterior (mismo patrón que checkout.js)
  (function prefill() {
    var saved = loadSavedCustomer();
    ["first_name", "last_name", "email", "phone"].forEach(function (k) {
      if (saved[k]) {
        var el = formEl.querySelector('[name="' + k + '"]');
        if (el) el.value = saved[k];
      }
    });
  })();

  // Interruptor de Mercado Pago (definido en cart.js, que corre antes de DOMContentLoaded).
  function mpActivo() { return typeof window.apcMpActivo === "function" ? window.apcMpActivo() : true; }
  function aplicarInterruptorMp() {
    if (mpActivo()) return;
    formEl.querySelectorAll('.co-pay-btn[value="mercadopago"]').forEach(function (b) { b.remove(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", aplicarInterruptorMp);
  else aplicarInterruptorMp();

  // Botón de pago elegido. Enter/"Ir" del teclado no paga: pasa al campo siguiente
  // (antes pagaba siempre con Mercado Pago, el primer botón del formulario).
  var chosenBtn = null;
  formEl.querySelectorAll(".co-pay-btn").forEach(function (b) {
    b.addEventListener("click", function () { chosenBtn = b; });
  });
  formEl.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" || !e.target || e.target.tagName !== "INPUT" || e.target.type === "checkbox") return;
    e.preventDefault();
    var fields = Array.prototype.filter.call(formEl.querySelectorAll("input:not([type=hidden]):not([type=radio]),select"), function (el) { return el.offsetParent !== null; });
    var i = fields.indexOf(e.target);
    if (i >= 0 && i + 1 < fields.length) fields[i + 1].focus(); else e.target.blur();
  });

  // Medición: llegó al checkout con productos.
  (function () {
    // SV-0216: una sola begin_checkout por sesión (recargar o volver del pago no la repite).
    var c = getCart();
    if (!c.length) return;
    try { if (sessionStorage.getItem("apc_bc_enviado")) return; } catch (e) {}
    function enviar() {
      if (!window.apcTrack || !window.apcTrack.cartEvent) return;
      window.apcTrack.cartEvent("begin_checkout", getCart());
      try { sessionStorage.setItem("apc_bc_enviado", "1"); } catch (e) {}
    }
    if (window.apcTrack && window.apcTrack.cartEvent) enviar();
    else document.addEventListener("DOMContentLoaded", enviar);
  })();

  // "Sin stock suficiente: SKU" → mensaje con el nombre del repuesto.
  function friendlyError(msg, cart) {
    msg = String(msg || "");
    var m = msg.match(/^(Sin stock suficiente|Producto no disponible|Producto sin precio válido):\s*(.+)$/);
    if (!m) return "No pudimos generar el link de pago (" + msg + "). Puede escribirnos por WhatsApp para coordinar el pago.";
    var it = (cart || []).filter(function (x) { return x.sku === m[2]; })[0];
    var nombre = it ? it.name : m[2];
    return "«" + nombre + "» ya no está disponible para pago en línea (puede haberse vendido). Quítelo del carrito o escríbanos por WhatsApp y le confirmamos disponibilidad.";
  }

  formEl.addEventListener("submit", function (e) {
    e.preventDefault();
    var fd = new FormData(formEl);
    if (!validate(fd)) return;

    var clickedBtn = (e.submitter && e.submitter.classList && e.submitter.classList.contains("co-pay-btn")) ? e.submitter : (chosenBtn || formEl.querySelector(".co-pay-btn"));
    var gateway = clickedBtn.value || (mpActivo() ? "mercadopago" : "webpay");
    if (gateway === "mercadopago" && !mpActivo()) gateway = "webpay";
    var cart = getCart();
    var customer = {
      first_name: fd.get("first_name"),
      last_name: fd.get("last_name"),
      rut: fd.get("rut"),
      email: fd.get("email"),
      phone: fd.get("phone"),
    };
    saveCustomer(customer);

    var method = currentDeliveryMethod();
    var opt = currentOpt();
    var delivery = { method: method };
    if (method === "home_delivery") {
      delivery.region = opt === "santiago" ? "Metropolitana de Santiago" : fd.get("region");
      delivery.comuna = opt === "santiago" ? fd.get("comuna_rm") : String(fd.get("comuna") || "").trim();
      delivery.direccion = String(fd.get("direccion") || "").trim();
      delivery.depto = fd.get("depto") || null;
      delivery.referencia = fd.get("referencia") || null;
      if (opt === "regiones") delivery.carrier = currentCarrier();
      if (opt === "santiago") delivery.modalidad = currentModalidad();
    }
    saveDelivery(fd);

    var payload = {
      items: cart.map(function (it) { return it.offer ? { sku: it.sku, quantity: 1, offer_token: it.offer } : { sku: it.sku, quantity: it.qty }; }),
      customer: customer,
      delivery: delivery,
      vehiculo: { vin: String(fd.get("vin") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 17) || null },
      // Corrección legal 10-12 (main fa4b28c): versión de condiciones aceptadas queda registrada en el pedido.
      condiciones: { version: "2026-12-09-provisional", aceptadas: !!fd.get("acepta_usado") },
    };
    if (cupon) payload.cupon = cupon.codigo;

    var btns = formEl.querySelectorAll(".co-pay-btn");
    btns.forEach(function (b) { b.disabled = true; });
    if (window.apcTrack && window.apcTrack.track) {
      var gaParams = { currency: "CLP", value: cart.reduce(function (n, it) { return n + it.price * it.qty; }, 0), items: window.apcTrack.gaItems(cart) };
      window.apcTrack.track("add_shipping_info", Object.assign({ shipping_tier: currentOpt() }, gaParams));
      window.apcTrack.track("add_payment_info", Object.assign({ payment_type: gateway }, gaParams));
    }
    var originalText = clickedBtn.textContent;
    clickedBtn.textContent = "Generando pago...";
    globalErrorEl.style.display = "none";

    var endpoint = gateway === "webpay" ? WEBPAY_ENDPOINT : MP_ENDPOINT;

    fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
      .then(function (r) { return r.json().then(function (data) { return { ok: r.ok, data: data }; }); })
      .then(function (res) {
        if (gateway === "webpay") {
          if (!res.ok || !res.data.url || !res.data.token) {
            throw new Error((res.data && res.data.error) || "No se pudo generar el pago");
          }
          redirectPost(res.data.url, { token_ws: res.data.token });
          return;
        }
        if (!res.ok || !res.data.init_point) {
          throw new Error((res.data && res.data.error) || "No se pudo generar el pago");
        }
        window.location.href = res.data.init_point;
      })
      .catch(function (err) {
        if (window.apcTrack && window.apcTrack.track) window.apcTrack.track("payment_failed", { payment_type: gateway, stage: "crear_pago", reason: String(err.message || "").slice(0, 90) });
        if (cupon && /cup[oó]n/i.test(String(err.message || ""))) { quitarCupon(err.message); }
        globalErrorEl.textContent = friendlyError(err.message, cart);
        globalErrorEl.style.display = "block";
        btns.forEach(function (b) { b.disabled = false; });
        clickedBtn.textContent = originalText;
        guide();
      });
  });

  // Guía de compra: pasos, barra de despacho gratis, checks verdes, total en el botón y barra fija.
  var LOCK = '<svg class="i" aria-hidden="true"><use href="/img/i.svg#lock"/></svg>';
  function fieldOk(name, v) {
    v = String(v || "").trim();
    if (name === "rut") return validRut(v);
    if (name === "email") return validEmail(v);
    if (name === "phone") return validPhone(v);
    if (name === "comuna_rm") return typeof TARIFAS[v] === "number";
    if (name === "direccion") return v.length >= 4;
    return v.length > 0;
  }
  var lastDone = {};
  function guide() {
    var cart = getCart();
    if (!cart.length) return;
    var sub = cart.reduce(function (n, it) { return n + it.price * it.qty; }, 0);
    sub -= descuentoCupon(sub);
    var opt = currentOpt();
    var fd = new FormData(formEl);
    // Barra de despacho gratis (solo tiene sentido en Santiago)
    var fb = document.getElementById("co-free");
    if (opt === "regiones" || opt === "pickup" || !isFinite(GRATIS_DESDE)) fb.style.display = "none";
    else {
      var won = sub >= GRATIS_DESDE;
      fb.style.display = "block";
      fb.classList.toggle("won", won);
      document.getElementById("co-free-txt").innerHTML = won
        ? "🎉 <b>¡Su despacho en Santiago es GRATIS!</b> Llega en 2 a 4 días hábiles o el sábado."
        : "Le faltan <b>" + formatPrice(GRATIS_DESDE - sub) + "</b> para despacho <b>GRATIS</b> en Santiago. " + (document.getElementById("co-sug").hidden ? "<a href=\"/catalogo\">Ver más repuestos</a>" : "<a href=\"#co-sug\">Vea piezas del mismo auto</a>");
      document.getElementById("co-free-fill").style.width = Math.min(100, Math.round(sub / GRATIS_DESDE * 100)) + "%";
    }
    // Despacho y ahorro
    var ship = null, save = 0;
    if (opt === "pickup" || opt === "regiones") ship = 0;
    else if (opt === "santiago") {
      var fee = TARIFAS[comunaRM.value], eco0 = TARIFAS_ECO[comunaRM.value];
      if (typeof fee === "number") {
        var gratis = sub >= GRATIS_DESDE;
        var isEco = typeof eco0 === "number" && (gratis || eco0 < fee) && currentModalidad() === "economico";
        ship = isEco ? (gratis ? 0 : eco0) : fee;
        if (isEco && gratis) save = eco0;
      }
    }
    var saveRow = document.getElementById("co-sum-save");
    saveRow.style.display = save > 0 ? "flex" : "none";
    document.getElementById("co-sum-save-v").textContent = formatPrice(save);
    var total = ship === null ? null : sub + ship;
    formEl.querySelectorAll(".co-pay-btn").forEach(function (b) {
      if (b.disabled) return;
      b.innerHTML = '<span class="co-pay-logo"><img src="' + b.getAttribute("data-logo") + '" alt=""></span><span>' + LOCK + "Pagar " + (total !== null ? formatPrice(total) : b.getAttribute("data-label")) + "</span>";
    });
    // Checks verdes en cada campo bien llenado
    ["first_name", "last_name", "rut", "email", "phone", "comuna_rm", "region", "comuna", "direccion"].forEach(function (k) {
      var f = formEl.querySelector('[data-field="' + k + '"]');
      if (f) f.classList.toggle("ok", fieldOk(k, fd.get(k)));
    });
    // Pasos
    var datos = ["first_name", "last_name", "rut", "email", "phone"].every(function (k) { return fieldOk(k, fd.get(k)); });
    var entrega = opt === "pickup" ||
      (opt === "santiago" && fieldOk("comuna_rm", fd.get("comuna_rm")) && fieldOk("direccion", fd.get("direccion"))) ||
      (opt === "regiones" && fieldOk("region", fd.get("region")) && fieldOk("comuna", fd.get("comuna")) && fieldOk("direccion", fd.get("direccion")));
    var pago = !!fd.get("acepta_usado");
    var st = { datos: datos, entrega: entrega, pago: pago }, firstOpen = null;
    document.querySelectorAll("#co-progress li").forEach(function (li) {
      var k = li.getAttribute("data-s");
      li.classList.toggle("done", st[k]);
      if (!st[k] && !firstOpen) firstOpen = k;
      li.classList.toggle("active", firstOpen === k && !st[k]);
    });
    var steps = formEl.querySelectorAll(".co-step");
    var map = [true, datos, entrega, total !== null, pago];
    steps.forEach(function (el, i) { el.classList.toggle("done", !!map[i]); });
    // Barra fija (móvil)
    document.getElementById("co-sticky-total").textContent = formatPrice(total !== null ? total : sub);
    document.getElementById("co-sticky-lbl").textContent = total === null ? "Productos" : (opt === "regiones" ? "Total (flete por pagar)" : "Total");
    document.getElementById("co-sticky-btn").innerHTML = firstOpen ? "Continuar &rarr;" : "Ir a pagar &rarr;";
    guide.target = firstOpen === "datos" ? steps[1] : firstOpen === "entrega" ? steps[2] : steps[4];
  }
  formEl.addEventListener("input", guide);
  formEl.addEventListener("change", function () { setTimeout(guide, 0); });
  document.getElementById("co-sticky-btn").addEventListener("click", function () {
    var t = guide.target || formEl.querySelectorAll(".co-step")[4];
    t.scrollIntoView({ behavior: "smooth", block: "start" });
    var inp = t.querySelector("input:not([type=hidden]):not([type=radio]):not([type=checkbox]),select");
    if (inp && !inp.value) setTimeout(function () { inp.focus({ preventScroll: true }); }, 450);
  });
  (function () {
    var sticky = document.getElementById("co-sticky");
    var payStep = formEl.querySelectorAll(".co-step")[4];
    if (!("IntersectionObserver" in window) || !payStep) return;
    new IntersectionObserver(function (es) {
      sticky.classList.toggle("on", !es[0].isIntersecting && formEl.style.display !== "none");
    }).observe(payStep);
  })();

  // Sugerencias del mismo vehículo: otras piezas reales y disponibles del auto de donde salió lo que está en el carrito.
  (function sugerencias() {
    var SB = "https://zlyforhywunqhitrdreo.supabase.co/rest/v1/";
    var KEY = SB_ANON;
    var H = { headers: { apikey: KEY, Authorization: "Bearer " + KEY } };
    var box = document.getElementById("co-sug"), list = document.getElementById("co-sug-list");
    var cart = getCart();
    if (!box || !cart.length) return;
    var q = function (s) { return '"' + String(s).replace(/["\\]/g, "") + '"'; };
    var skus = cart.map(function (i) { return i.sku; });
    var mini = function (u) { var m = String(u || "").match(/^((?:https:\/\/desarmaduriasaravia\.cl)?\/img\/.+)\.(?:jpe?g|png)(?:\?.*)?$/i); return m ? m[1] + "-t.webp" : u; };
    fetch(SB + "products?select=vehiculo_id&sku=in.(" + encodeURIComponent(skus.map(q).join(",")) + ")", H).then(function (r) { return r.ok ? r.json() : []; }).then(function (rows) {
      var veh = rows.map(function (r) { return r.vehiculo_id; }).filter(function (v, i, a) { return v != null && a.indexOf(v) === i; });
      if (!veh.length) return null;
      return fetch(SB + "products?select=sku,name,slug,price_sale,images,part_status&is_active=eq.true&stock=gt.0&price_sale=gt.0&vehiculo_id=in.(" + veh.join(",") + ")&sku=not.in.(" + skus.map(q).join(",") + ")&order=price_sale.asc&limit=60", H).then(function (r) { return r.ok ? r.json() : []; });
    }).then(function (items) {
      if (!items || !items.length) return;
      items = items.filter(function (p) { return p.part_status !== "vendida" && p.part_status !== "no_disponible" && p.slug; });
      var foto = function (p) { return Array.isArray(p.images) ? p.images.filter(function (u) { return typeof u === "string" && u && !/favicon|placeholder|logo/i.test(u); })[0] : null; };
      var sub = cart.reduce(function (n, it) { return n + it.price * it.qty; }, 0);
      var falta = isFinite(GRATIS_DESDE) ? GRATIS_DESDE - sub : 0;
      // Primero las que tienen foto; entre ellas, si falta poco para el despacho gratis, las que lo completan.
      items.sort(function (a, b) {
        var fa = foto(a) ? 0 : 1, fb = foto(b) ? 0 : 1;
        if (fa !== fb) return fa - fb;
        if (falta > 0) { var ca = a.price_sale >= falta ? 0 : 1, cb = b.price_sale >= falta ? 0 : 1; if (ca !== cb) return ca - cb; }
        return a.price_sale - b.price_sale;
      });
      items.slice(0, 3).forEach(function (p) {
        var row = document.createElement("div"); row.className = "co-sug-it";
        var u = foto(p), img;
        if (u) { img = document.createElement("img"); img.loading = "lazy"; img.alt = ""; img.src = mini(u); img.onerror = function () { img.onerror = null; img.src = u; }; }
        else { img = document.createElement("span"); img.className = "ph"; }
        var tx = document.createElement("div"); tx.className = "tx";
        var a = document.createElement("a"); a.href = "/repuesto/" + encodeURIComponent(p.slug); a.target = "_blank"; a.rel = "noopener"; a.textContent = p.name;
        var b = document.createElement("b"); b.textContent = formatPrice(p.price_sale);
        tx.appendChild(a); tx.appendChild(b);
        if (falta > 0 && p.price_sale >= falta) { var em = document.createElement("em"); em.textContent = "Con esta pieza su despacho en Santiago queda gratis"; tx.appendChild(em); }
        var btn = document.createElement("button"); btn.type = "button"; btn.textContent = "+ Agregar";
        btn.addEventListener("click", function () {
          var c = getCart();
          if (!c.some(function (x) { return x.sku === p.sku; })) c.push({ sku: p.sku, name: p.name, price: Number(p.price_sale), qty: 1 });
          if (window.apcCart && window.apcCart.save) window.apcCart.save(c); else try { localStorage.setItem("apc_cart_v1", JSON.stringify(c)); } catch (e) {}
          btn.disabled = true; btn.textContent = "✓ Agregada";
          try { gtag("event", "add_to_cart", { currency: "CLP", value: Number(p.price_sale), items: [{ item_id: p.sku, item_name: p.name, price: Number(p.price_sale), quantity: 1 }], origen: "checkout_mismo_auto" }); } catch (e) {}
          renderCart(); updateSummary(); guide();
        });
        row.appendChild(img); row.appendChild(tx); row.appendChild(btn); list.appendChild(row);
      });
      if (list.children.length) { box.hidden = false; guide(); }
    }).catch(function () {});
  })();

  renderCart();
  updateSummary();
  guide();

  // Precio y stock al día: el carrito guarda el precio del momento en que se agregó la pieza.
  // Antes de pagar se compara con la base: se actualiza el precio, se limita la cantidad al stock
  // y se quitan las piezas que ya no están disponibles, avisando al cliente. El cobro real lo
  // calcula siempre el servidor; esto solo evita que el cliente vea un monto distinto.
  (function precioAlDia() {
    var cart = getCart();
    var normales = cart.filter(function (it) { return !it.offer; });
    if (!normales.length) return;
    var consultados = {};
    normales.forEach(function (i) { consultados[i.sku] = true; });
    var SB = "https://zlyforhywunqhitrdreo.supabase.co/rest/v1/";
    var KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpseWZvcmh5d3VucWhpdHJkcmVvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE4MDMyNzUsImV4cCI6MjA5NzM3OTI3NX0.jQs_DTUWevii5dxjFSHVcRGrtT0XnKfoLkkxB9BuJAw";
    var q = function (s) { return '"' + String(s).replace(/["\\]/g, "") + '"'; };
    fetch(SB + "products?select=sku,price_sale,stock,is_active,deleted_at,part_status&sku=in.(" + encodeURIComponent(normales.map(function (i) { return q(i.sku); }).join(",")) + ")", { headers: { apikey: KEY, Authorization: "Bearer " + KEY } })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (rows) {
        var porSku = {};
        rows.forEach(function (p) { porSku[p.sku] = p; });
        var avisos = [];
        var nuevo = [];
        getCart().forEach(function (it) {
          if (it.offer || !consultados[it.sku]) { nuevo.push(it); return; }
          var p = porSku[it.sku];
          var ok = p && p.is_active && !p.deleted_at && Number(p.price_sale) > 0 && Number(p.stock) > 0 && !/vendid|no_disponible|reservad/i.test(p.part_status || "");
          if (!ok) { avisos.push(it.name + ": ya no está disponible y se quitó del carrito."); return; }
          var precio = Number(p.price_sale), stock = Number(p.stock);
          if (precio !== Number(it.price)) { avisos.push(it.name + ": el precio vigente es " + formatPrice(precio) + "."); it.price = precio; }
          if (it.qty > stock) { avisos.push(it.name + ": solo hay " + stock + (stock === 1 ? " unidad." : " unidades.")); it.qty = stock; }
          it.stock = stock;
          nuevo.push(it);
        });
        if (window.apcCart && window.apcCart.save) window.apcCart.save(nuevo); else try { localStorage.setItem("apc_cart_v1", JSON.stringify(nuevo)); } catch (e) {}
        if (renderCart()) { updateSummary(); guide(); }
        if (avisos.length) {
          var box = document.createElement("div");
          box.className = "co-aviso-cambios";
          box.setAttribute("role", "status");
          var t = document.createElement("strong"); t.textContent = "Actualizamos su carrito:"; box.appendChild(t);
          var ul = document.createElement("ul");
          avisos.forEach(function (a) { var li = document.createElement("li"); li.textContent = a; ul.appendChild(li); });
          box.appendChild(ul);
          var ref = nuevo.length ? cartItemsEl : emptyEl;
          ref.parentNode.insertBefore(box, ref);
        }
      })
      .catch(function () {});
  })();
})();
