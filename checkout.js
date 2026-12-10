(function () {
  var MP_ENDPOINT = "https://zlyforhywunqhitrdreo.supabase.co/functions/v1/mp-create-preference";
  var WEBPAY_ENDPOINT = "https://zlyforhywunqhitrdreo.supabase.co/functions/v1/webpay-create-transaction";
  var STORAGE_KEY = "apc_checkout_customer";

  // WEBPAY_LIVE (2026-09-03): Webpay Plus sigue corriendo contra el ambiente de
  // INTEGRACIÓN de Transbank (webpay3gint.transbank.cl, código de comercio público
  // de pruebas) — confirmado en vivo el 2026-09-03 vía llamada real a
  // webpay-create-transaction (respondió url=webpay3gint.transbank.cl). Eso significa
  // que ningún cliente real puede completar un pago con tarjeta real por Webpay ahora
  // mismo: la clienta Cecilia Muñoz (orden #23, $389.990) quedó con el pago atascado
  // el 2026-09-02 intentando pagar por este botón. Mientras no exista
  // WEBPAY_ENV=production + credenciales reales de Transbank en Supabase (ver tarea
  // "Pasar Webpay Plus a producción"), se oculta el botón de Webpay en el checkout y
  // se deja Mercado Pago + WhatsApp como alternativas que sí pueden cerrar una venta
  // real. Cuando Transbank apruebe la afiliación comercial y se carguen las
  // credenciales reales, cambiar esta constante a `true` para reactivar el botón.
  // Interruptor único de Mercado Pago: vive en cart.js (window.APC_FLAGS.mp). Se lee al abrir el modal.
  function mpActivo() { return typeof window.apcMpActivo === "function" ? window.apcMpActivo() : true; }
  var WEBPAY_LIVE = true; // 2026-10-19: credenciales productivas Transbank cargadas (WEBPAY_ENV=production)

  function loadSaved() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    } catch (e) {
      return {};
    }
  }
  function saveCustomer(c) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(c));
    } catch (e) {}
  }

  function injectStyles() {
    if (document.getElementById("apc-checkout-styles")) return;
    var css =
      ".apc-modal-overlay{position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:flex-start;justify-content:center;padding:1rem;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}" +
      ".apc-modal{background:#fff;border-radius:14px;max-width:400px;width:100%;padding:1.5rem;box-shadow:0 10px 40px rgba(0,0,0,.25);position:relative;margin:auto 0}" +
      ".apc-modal h3{font-size:1.1rem;font-weight:800;margin:0 0 .3rem;color:#111}" +
      ".apc-modal p.apc-sub{font-size:.85rem;color:#666;margin:0 0 1rem}" +
      ".apc-field{margin-bottom:.75rem}" +
      ".apc-field label{display:block;font-size:.78rem;font-weight:700;color:#333;margin-bottom:.25rem}" +
      ".apc-field input{width:100%;padding:.6rem .7rem;border:1.5px solid #ddd;border-radius:8px;font-size:16px;box-sizing:border-box}" +
      ".apc-field input:focus{outline:none;border-color:#009ee3}" +
      ".apc-modal-actions{display:flex;flex-direction:column;gap:.5rem;margin-top:1.1rem}" +
      ".apc-btn-pay{width:100%;color:#fff;border:none;border-radius:8px;padding:.7rem;font-size:.92rem;font-weight:800;cursor:pointer}" +
      ".apc-btn-mp{background:#009ee3}" +
      ".apc-btn-mp:hover{background:#0088c7}" +
      ".apc-btn-webpay{background:#e2004f}" +
      ".apc-btn-webpay:hover{background:#c40044}" +
      ".apc-btn-pay:disabled{opacity:.6;cursor:default}" +
      ".apc-btn-cancel{background:transparent;border:none;color:#888;font-size:.85rem;cursor:pointer;padding:.5rem}" +
      ".apc-close{position:absolute;top:.35rem;right:.45rem;background:none;border:none;font-size:1.5rem;color:#777;cursor:pointer;line-height:1;width:44px;height:44px}" +
      ".apc-error{color:#c0392b;font-size:.82rem;margin-top:.6rem;display:none}" +
      ".apc-item-summary{background:#f4f6f8;border-radius:8px;padding:.65rem .8rem;margin-bottom:1rem;font-size:.85rem;color:#333}" +
      ".apc-item-summary strong{display:block;font-size:.92rem;color:#111;margin-bottom:.15rem}" +
      ".apc-webpay-note{font-size:.78rem;color:#888;text-align:center;margin:.2rem 0 0}" +
      ".apc-webpay-note a{color:#25D366;font-weight:700;text-decoration:none}" +
      ".btn-prod-buy{flex:1;text-align:center;background:#009ee3;color:#fff;border-radius:6px;padding:.5rem .4rem;font-size:.76rem;font-weight:700;text-decoration:none;display:block;cursor:pointer}" +
      ".btn-prod-buy:hover{background:#0088c7}" +
      ".rcard-pay.btn-prod-buy-detail{display:block;text-align:center;background:#009ee3;color:#fff;border-radius:7px;padding:.45rem .5rem;font-size:.81rem;font-weight:700;text-decoration:none;margin-bottom:.4rem}" +
      ".rcard-pay.btn-prod-buy-detail:hover{background:#0088c7}";
    var style = document.createElement("style");
    style.id = "apc-checkout-styles";
    style.textContent = css;
    document.head.appendChild(style);
  }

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

  function openModal(sku, productName, priceText) {
    injectStyles();
    var saved = loadSaved();

    var webpayActionHtml = WEBPAY_LIVE
      ? '<button type="submit" class="apc-btn-pay apc-btn-webpay" name="gateway" value="webpay">Pagar con Webpay Plus &rarr;</button><div data-apc-pagos="compact"></div>'
      : '<p class="apc-webpay-note">&iquest;Prefieres Webpay o transferencia? <a href="https://wa.me/56953817335" target="_blank" rel="noopener">Escr&iacute;benos por WhatsApp</a></p>';

    var overlay = document.createElement("div");
    overlay.className = "apc-modal-overlay";
    overlay.innerHTML =
      '<div class="apc-modal">' +
      '<button type="button" class="apc-close" aria-label="Cerrar">&times;</button>' +
      "<h3>Elige tu método de pago</h3>" +
      '<p class="apc-sub">Completa tus datos para generar el link de pago seguro.</p>' +
      '<div class="apc-item-summary"><strong>' + (productName || "Repuesto") + "</strong>" + (priceText || "") + "</div>" +
      '<form id="apc-form">' +
      '<div class="apc-field"><label>Nombre</label><input type="text" name="first_name" autocomplete="given-name" required value="' + (saved.first_name || "") + '"></div>' +
      '<div class="apc-field"><label>Apellido</label><input type="text" name="last_name" autocomplete="family-name" value="' + (saved.last_name || "") + '"></div>' +
      '<div class="apc-field"><label>Email</label><input type="email" name="email" autocomplete="email" inputmode="email" required value="' + (saved.email || "") + '"></div>' +
      '<div class="apc-field"><label>Teléfono</label><input type="tel" name="phone" autocomplete="tel" inputmode="tel" placeholder="+56 9 ..." value="' + (saved.phone || "") + '"></div>' +
      '<label class="apc-usado" style="display:flex;gap:.5rem;align-items:flex-start;font-size:.82rem;color:#444;margin:.2rem 0 .8rem;line-height:1.35"><input type="checkbox" name="acepta_usado" required style="margin-top:.15rem;flex-shrink:0"> <span>Entiendo que es un <b>repuesto usado</b>. Piezas mecánicas: <b>7 días de garantía</b>; eléctricas y electrónicas: sin garantía comercial voluntaria adicional; su estado y pruebas se informan antes de la compra, sin limitar mis derechos legales. Tengo <b>derecho a retracto de 10 días</b> desde la recepción, con la pieza sin instalar. <a href="/garantias" target="_blank" rel="noopener" style="color:#D10B0C">Ver condiciones</a></span></label>' +
      '<div class="apc-modal-actions">' +
      (mpActivo() ? '<button type="submit" class="apc-btn-pay apc-btn-mp" name="gateway" value="mercadopago">Pagar con Mercado Pago &rarr;</button>' : "") +
      webpayActionHtml +
      '<button type="button" class="apc-btn-cancel">Cancelar</button>' +
      "</div>" +
      '<p class="apc-error"></p>' +
      "</form>" +
      "</div>";
    document.body.appendChild(overlay);

    function close() {
      overlay.remove();
    }
    overlay.querySelector(".apc-close").addEventListener("click", close);
    overlay.querySelector(".apc-btn-cancel").addEventListener("click", close);
    overlay.addEventListener("click", function (e) {
      if (e.target === overlay) close();
    });

    var form = overlay.querySelector("#apc-form");
    var errorEl = overlay.querySelector(".apc-error");
    var priceNum = parseInt(String(priceText || "").replace(/[^\d]/g, ""), 10) || 0;
    var gaItem = [{ item_id: String(sku), item_name: String(productName || ""), price: priceNum, quantity: 1 }];
    if (window.apcTrack) window.apcTrack.track("begin_checkout", { currency: "CLP", value: priceNum, items: gaItem });
    var chosenBtn = null;
    form.querySelectorAll(".apc-btn-pay").forEach(function (b) {
      b.addEventListener("click", function () { chosenBtn = b; });
    });
    form.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && e.target && e.target.tagName === "INPUT" && e.target.type !== "checkbox") { e.preventDefault(); e.target.blur(); }
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var clickedBtn = (e.submitter && e.submitter.classList && e.submitter.classList.contains("apc-btn-pay")) ? e.submitter : (chosenBtn || form.querySelector(".apc-btn-pay"));
      var gateway = clickedBtn.value || (mpActivo() ? "mercadopago" : "webpay");
      if (gateway === "mercadopago" && !mpActivo()) return; // MP apagado con el interruptor de cart.js
      if (gateway === "webpay" && !WEBPAY_LIVE) {
        return; // salvaguarda: no debería poder dispararse sin el botón, pero por si acaso.
      }
      var fd = new FormData(form);
      var customer = {
        first_name: fd.get("first_name"),
        last_name: fd.get("last_name"),
        email: fd.get("email"),
        phone: fd.get("phone"),
      };
      saveCustomer(customer);

      if (window.apcTrack) window.apcTrack.track("add_payment_info", { currency: "CLP", value: priceNum, payment_type: gateway, items: gaItem });
      var allBtns = form.querySelectorAll(".apc-btn-pay");
      allBtns.forEach(function (b) { b.disabled = true; });
      var originalText = clickedBtn.textContent;
      clickedBtn.textContent = "Generando link...";
      errorEl.style.display = "none";

      var endpoint = gateway === "webpay" ? WEBPAY_ENDPOINT : MP_ENDPOINT;

      fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: [{ sku: sku, quantity: 1 }], customer: customer, condiciones: { version: "2026-12-09-provisional", aceptadas: true } }),
      })
        .then(function (r) {
          return r.json().then(function (data) {
            return { ok: r.ok, data: data };
          });
        })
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
          if (window.apcTrack) window.apcTrack.track("payment_failed", { payment_type: gateway, stage: "crear_pago", reason: String(err.message || "").slice(0, 90) });
          errorEl.textContent = /^(Sin stock suficiente|Producto no disponible|Producto sin precio válido):/.test(String(err.message || ""))
            ? "Este repuesto ya no está disponible para pago en línea (puede haberse vendido). Escríbanos por WhatsApp y le confirmamos disponibilidad."
            : "No pudimos generar el link de pago (" + err.message + "). Puede escribirnos por WhatsApp para coordinar el pago.";
          errorEl.style.display = "block";
          allBtns.forEach(function (b) { b.disabled = false; });
          clickedBtn.textContent = originalText;
        });
    });
  }

  function injectBuyButtons() {
    // Inyecta el botón "Comprar ahora" en cada tarjeta de producto del catálogo
    // (catalogo.html usa .prod-actions / .btn-prod-wa) que todavía no lo tenga.
    // Las páginas de vehículo ya traen su propio botón .rcard-pay[data-sku] en HTML,
    // así que esto no las afecta (usan .rcard-actions, no .prod-actions).
    var actionsBlocks = document.querySelectorAll(".prod-actions");
    if (!actionsBlocks.length) return;
    injectStyles();
    actionsBlocks.forEach(function (actions) {
      if (actions.querySelector(".btn-prod-buy")) return;
      var wa = actions.querySelector(".btn-prod-wa");
      if (!wa) return;
      var buy = document.createElement("a");
      buy.href = "#";
      buy.className = "rcard-pay btn-prod-buy";
      buy.textContent = "🛒 Comprar ahora";
      actions.insertBefore(buy, wa);
    });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", injectBuyButtons);
  } else {
    injectBuyButtons();
  }

  // FIX (2026-09-30): catalogo.html carga ~175 productos dinámicos vía fetch()
  // asíncrono a Supabase DESPUÉS de que DOMContentLoaded ya disparó injectBuyButtons()
  // una sola vez — esas tarjetas nunca recibían el botón "Comprar ahora" (reportado
  // por Emir: "cuando apretas no te aparece eso"). Este observer vuelve a ejecutar
  // injectBuyButtons() cada vez que se agregan nodos al DOM; la función ya es idempotente
  // (chequea .btn-prod-buy antes de insertar), así que no duplica botones ni genera bucle.
  if (typeof MutationObserver !== "undefined" && document.body) {
    var buyObserver = new MutationObserver(function () {
      injectBuyButtons();
    });
    buyObserver.observe(document.body, { childList: true, subtree: true });
  }

  document.addEventListener("click", function (e) {
    var el = e.target.closest && e.target.closest("a.rcard-pay");
    if (!el) return;
    e.preventDefault();
    var card = el.closest(".repuesto-card") || el.closest(".prod-card");
    var sku = el.getAttribute("data-sku");
    var name = el.getAttribute("data-name");
    var price = el.getAttribute("data-price");
    if (!sku && card) {
      var refBtn = card.querySelector("[data-sku]");
      if (refBtn) {
        sku = sku || refBtn.getAttribute("data-sku");
        name = name || refBtn.getAttribute("data-name");
      }
    }
    if (!name && card) {
      name = (card.querySelector("h3") || {}).textContent;
    }
    if (!price && card) {
      price = (card.querySelector(".rcard-price, .prod-price") || {}).textContent;
    }
    if (!sku) return;
    openModal(sku, name, price);
  });
})();
