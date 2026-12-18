(function(){try{var h=location.hash;if(/access_token=|error_description=|type=(signup|recovery|magiclink)/.test(h)&&location.pathname.indexOf("/cuenta")!==0&&location.pathname.indexOf("/admin")!==0){location.replace("/cuenta"+h);}}catch(e){}})();
// INTERRUPTOR ÚNICO de medios de pago (SV-0002). mp: true = Mercado Pago visible;
// mp: false = se oculta en el checkout, en el modal de compra y en la franja de medios de pago.
// Esto solo cambia la vista: el bloqueo real es el secreto MP_ENABLED=false en la función
// mp-create-preference de Supabase. Webpay no depende de este interruptor.
//
// INTERRUPTOR de piezas montadas (SV-0012). montadas: "pago" = como hoy (se compran en línea);
// montadas: "consulta" = las piezas que siguen en el vehículo (part_status en_vehiculo) muestran
// "Consultar disponibilidad" por WhatsApp en vez de Comprar/Agregar. Solo cambia la vista: el bloqueo
// real es el secreto VENDER_MONTADAS=false en webpay-create-transaction y mp-create-preference.
window.APC_FLAGS = window.APC_FLAGS || { mp: true, montadas: "pago" };
window.apcMpActivo = function () { return !(window.APC_FLAGS && window.APC_FLAGS.mp === false); };
window.apcMontadaConsulta = function (estado) { return estado === "en_vehiculo" && !!(window.APC_FLAGS && window.APC_FLAGS.montadas === "consulta"); };
window.apcWaConsulta = function (nombre, sku) {
  return "https://wa.me/56953817335?text=" + encodeURIComponent("Hola, me interesa " + (nombre || "esta pieza") + (sku ? " (código " + sku + ")" : "") + ". Sigue montada en el vehículo: ¿me confirman la disponibilidad y el plazo de desmontaje?");
};

(function () {
  "use strict";

  var CART_KEY = "apc_cart_v1";

  // ---------- estado del carrito (localStorage, compartido por todas las paginas) ----------

  function getCart() {
    try {
      var raw = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch (e) {
      return [];
    }
  }
  function saveCart(cart) {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch (e) {}
    updateBadge();
    renderPanelItems();
  }
  function cartCount(cart) {
    return (cart || getCart()).reduce(function (n, it) { return n + it.qty; }, 0);
  }
  function cartSubtotal(cart) {
    return (cart || getCart()).reduce(function (n, it) { return n + it.price * it.qty; }, 0);
  }

  // offer: token de una oferta aceptada (estilo eBay). El servidor valida el precio con ese token.
  function addToCart(sku, name, price, qty, offer) {
    qty = qty || 1;
    var cart = getCart();
    var existing = cart.find(function (it) { return it.sku === sku; });
    if (offer) {
      cart = cart.filter(function (it) { return it.sku !== sku; });
      cart.push({ sku: sku, name: name, price: price, qty: 1, offer: offer });
    } else if (existing) {
      if (!existing.offer) existing.qty += qty;
    } else {
      cart.push({ sku: sku, name: name, price: price, qty: qty });
    }
    saveCart(cart);
    openPanel();
  }
  function removeFromCart(sku) {
    var cart = getCart().filter(function (it) { return it.sku !== sku; });
    saveCart(cart);
  }
  function setQty(sku, qty) {
    qty = Math.max(1, Math.floor(qty) || 1);
    var cart = getCart();
    var it = cart.find(function (x) { return x.sku === sku; });
    if (it && it.stock > 0) qty = Math.min(qty, it.stock); // piezas únicas: no más que el stock conocido
    if (it) it.qty = it.offer ? 1 : qty;
    saveCart(cart);
  }

  // Expuesto globalmente: lo usa /checkout para leer y vaciar el carrito.
  window.apcCart = {
    get: getCart,
    save: saveCart,
    add: addToCart,
    remove: removeFromCart,
    setQty: setQty,
    count: cartCount,
    subtotal: cartSubtotal,
    clear: function () { saveCart([]); },
  };

  // ---------- utilidades de precio (formato chileno: "$1.078.990") ----------

  function parsePriceText(text) {
    if (!text) return 0;
    var digits = String(text).replace(/[^\d]/g, "");
    return digits ? parseInt(digits, 10) : 0;
  }
  function formatPrice(n) {
    n = Math.round(Number(n) || 0);
    return "$" + n.toLocaleString("es-CL");
  }
  window.apcFormatPrice = formatPrice;

  // ---------- estilos (negro / blanco / rojo, coherente con styles.css) ----------

  function injectStyles() {
    if (document.getElementById("apc-cart-styles")) return;
    var css =
      ".apc-cart-btn{position:relative;display:inline-flex;align-items:center;gap:.35rem;background:var(--black,#111);color:#fff;border:none;border-radius:var(--r,8px);padding:.55rem .85rem;font-size:.85rem;font-weight:700;cursor:pointer;text-decoration:none;margin-left:.5rem}" +
      ".apc-cart-btn:hover{background:var(--red,#E31E24)}" +
      ".apc-cart-badge{position:absolute;top:-7px;right:-7px;background:var(--red,#E31E24);color:#fff;border-radius:999px;min-width:18px;height:18px;font-size:.68rem;font-weight:800;display:flex;align-items:center;justify-content:center;padding:0 4px;line-height:1}" +
      ".apc-cart-badge.hidden{display:none}" +
      ".apc-panel-overlay{position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:9998;opacity:0;pointer-events:none;transition:opacity .2s}" +
      ".apc-panel-overlay.open{opacity:1;pointer-events:auto}" +
      ".apc-panel{position:fixed;top:0;right:0;bottom:0;width:100%;max-width:400px;background:#fff;z-index:9999;box-shadow:-4px 0 24px rgba(0,0,0,.2);transform:translateX(100%);transition:transform .25s ease;display:flex;flex-direction:column}" +
      ".apc-panel.open{transform:translateX(0)}" +
      ".apc-panel-head{display:flex;align-items:center;justify-content:space-between;padding:1rem 1.1rem;border-bottom:1px solid var(--gray-border,#E0E0E0)}" +
      ".apc-panel-head h3{margin:0;font-size:1.05rem;font-weight:800;color:var(--black,#111)}" +
      ".apc-panel-close{background:none;border:none;font-size:1.4rem;color:#888;cursor:pointer;line-height:1;min-width:44px;min-height:44px;margin:-.6rem -.6rem -.6rem 0}" +
      ".apc-panel-items{flex:1;overflow-y:auto;padding:.5rem 1.1rem}" +
      ".apc-panel-empty{color:#777;font-size:.9rem;padding:2rem 0;text-align:center}" +
      ".apc-item{display:flex;gap:.7rem;padding:.85rem 0;border-bottom:1px solid var(--gray-border,#E0E0E0)}" +
      ".apc-item-info{flex:1;min-width:0}" +
      ".apc-item-info h4{margin:0 0 .25rem;font-size:.88rem;font-weight:700;color:var(--black,#111);line-height:1.25}" +
      ".apc-item-price{font-size:.85rem;color:var(--red,#E31E24);font-weight:800;margin:0 0 .4rem}" +
      ".apc-item-qty{display:flex;align-items:center;gap:.4rem}" +
      ".apc-qty-btn{width:44px;height:44px;font-size:1rem;border:1px solid var(--gray-border,#E0E0E0);background:#fff;border-radius:6px;cursor:pointer;font-weight:800;color:var(--black,#111);line-height:1}" +
      ".apc-qty-val{min-width:20px;text-align:center;font-size:.85rem;font-weight:700}" +
      ".apc-item-remove{background:none;border:none;color:#777;font-size:.82rem;cursor:pointer;text-decoration:underline;margin-top:.3rem;padding:.55rem .2rem;min-height:44px}" +
      ".apc-panel-foot{border-top:1px solid var(--gray-border,#E0E0E0);padding:1rem 1.1rem;background:var(--gray-light,#F5F5F5)}" +
      ".apc-subtotal-row{display:flex;justify-content:space-between;align-items:center;margin-bottom:.85rem}" +
      ".apc-subtotal-row span:first-child{font-size:.85rem;color:#555;font-weight:600}" +
      ".apc-subtotal-row span:last-child{font-size:1.15rem;font-weight:800;color:var(--black,#111)}" +
      ".apc-checkout-btn{display:block;width:100%;text-align:center;background:var(--red,#E31E24);color:#fff;border:none;border-radius:var(--r,8px);padding:.8rem;font-size:.95rem;font-weight:800;cursor:pointer;text-decoration:none}" +
      ".apc-checkout-btn:hover{background:#C41A1F}" +
      ".apc-add-btn{flex:1;text-align:center;background:var(--black,#111);color:#fff;border-radius:6px;padding:.5rem .4rem;font-size:.76rem;font-weight:700;text-decoration:none;display:block;cursor:pointer;border:none}" +
      ".apc-add-btn:hover{background:var(--red,#E31E24)}" +
      ".apc-add-btn.added{background:var(--red,#E31E24)}";
    var style = document.createElement("style");
    style.id = "apc-cart-styles";
    style.textContent = css;
    document.head.appendChild(style);
  }

  // ---------- icono en el header ----------

  var badgeEl = null;

  function updateBadge() {
    if (!badgeEl) return;
    var n = cartCount();
    var prev = badgeEl.textContent;
    badgeEl.textContent = String(n);
    badgeEl.classList.remove("hidden"); // siempre visible, incluso en 0 (aprobado por Emir)
    // Salto corto del contador al agregar algo (03-12-2026).
    if (prev !== String(n) && Number(n) > Number(prev || 0)) {
      badgeEl.classList.remove("bump"); void badgeEl.offsetWidth; badgeEl.classList.add("bump");
    }
  }

  function injectCartIcon() {
    if (document.getElementById("apc-cart-icon")) return;
    var waBtn = document.querySelector(".btn-wa-header");
    var headerInner = document.querySelector(".header-inner");
    if (!headerInner) return;
    injectStyles();

    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "apc-cart-icon";
    btn.className = "apc-cart-btn";
    btn.setAttribute("aria-label", "Ver carrito");
    btn.innerHTML = '<svg class=i aria-hidden=true><use href=/img/i.svg#cart></use></svg> Carrito<span class="apc-cart-badge hidden">0</span>';
    if (waBtn && waBtn.parentNode) {
      waBtn.parentNode.insertBefore(btn, waBtn.nextSibling);
    } else {
      headerInner.appendChild(btn);
    }
    badgeEl = btn.querySelector(".apc-cart-badge");
    // Acceso a la cuenta de cliente
    if (!document.getElementById("apc-acct-link")) {
      var acct = document.createElement("a");
      acct.id = "apc-acct-link";
      acct.href = "/cuenta";
      acct.className = "apc-cart-btn apc-acct-btn";
      acct.setAttribute("aria-label", "Mi cuenta");
      var logged = false;
      try { logged = !!JSON.parse(localStorage.getItem("sb-zlyforhywunqhitrdreo-auth-token") || "null"); } catch (e) {}
      acct.innerHTML = '<svg class=i aria-hidden=true><use href=/img/i.svg#user></use></svg><span class="apc-acct-txt">' + (logged ? "Mi cuenta" : "Ingresar") + "</span>";
      btn.parentNode.insertBefore(acct, btn);
    }
    btn.addEventListener("click", function () { openPanel(); cartEvent("view_cart"); });
    updateBadge();
  }

  // ---------- panel lateral ----------

  var panelEl = null;
  var overlayEl = null;

  function buildPanel() {
    if (panelEl) return;
    injectStyles();
    overlayEl = document.createElement("div");
    overlayEl.className = "apc-panel-overlay";
    overlayEl.addEventListener("click", closePanel);

    panelEl = document.createElement("div");
    panelEl.className = "apc-panel";
    panelEl.innerHTML =
      '<div class="apc-panel-head"><h3>Su carrito</h3><button type="button" class="apc-panel-close" aria-label="Cerrar">&times;</button></div>' +
      '<div class="apc-panel-items"></div>' +
      '<div class="apc-panel-foot">' +
      '<div class="apc-subtotal-row"><span>Subtotal</span><span class="apc-subtotal-val">$0</span></div>' +
      '<a href="/checkout" class="apc-checkout-btn">Ir a checkout &rarr;</a>' +
      "</div>";
    document.body.appendChild(overlayEl);
    document.body.appendChild(panelEl);
    panelEl.querySelector(".apc-panel-close").addEventListener("click", closePanel);
    renderPanelItems();
  }

  function renderPanelItems() {
    if (!panelEl) return;
    var itemsEl = panelEl.querySelector(".apc-panel-items");
    var subtotalEl = panelEl.querySelector(".apc-subtotal-val");
    var cart = getCart();
    if (cart.length === 0) {
      itemsEl.innerHTML = '<p class="apc-panel-empty">Su carrito está vacío.</p>';
    } else {
      itemsEl.innerHTML = "";
      cart.forEach(function (it) {
        var row = document.createElement("div");
        row.className = "apc-item";
        row.innerHTML =
          '<div class="apc-item-info">' +
          "<h4>" + escapeHtml(it.name) + "</h4>" +
          '<p class="apc-item-price">' + formatPrice(it.price) + (it.offer ? ' <span style="color:#1a8f3c;font-size:.75rem">· precio de su oferta</span>' : "") + "</p>" +
          '<div class="apc-item-qty">' +
          '<button type="button" class="apc-qty-btn apc-qty-minus">-</button>' +
          '<span class="apc-qty-val">' + it.qty + "</span>" +
          '<button type="button" class="apc-qty-btn apc-qty-plus">+</button>' +
          "</div>" +
          '<button type="button" class="apc-item-remove">Eliminar</button>' +
          "</div>";
        row.querySelector(".apc-qty-minus").addEventListener("click", function () {
          setQty(it.sku, it.qty - 1 <= 0 ? 1 : it.qty - 1);
          if (it.qty - 1 <= 0) { removeFromCart(it.sku); cartEvent("remove_from_cart", [it]); }
        });
        row.querySelector(".apc-qty-plus").addEventListener("click", function () {
          setQty(it.sku, it.qty + 1);
        });
        row.querySelector(".apc-item-remove").addEventListener("click", function () {
          removeFromCart(it.sku);
          cartEvent("remove_from_cart", [it]);
        });
        itemsEl.appendChild(row);
      });
    }
    subtotalEl.textContent = formatPrice(cartSubtotal(cart));
  }

  function escapeHtml(s) {
    var d = document.createElement("div");
    d.textContent = s || "";
    return d.innerHTML;
  }

  function openPanel() {
    buildPanel();
    renderPanelItems();
    overlayEl.classList.add("open");
    panelEl.classList.add("open");
  }
  function closePanel() {
    if (!panelEl) return;
    overlayEl.classList.remove("open");
    panelEl.classList.remove("open");
  }
  window.apcOpenCart = openPanel;

  // ---------- botones "Agregar al carrito" en las tarjetas de producto ----------
  // Reutiliza el mismo patrón que checkout.js: lee data-sku / data-name / data-price
  // del boton "Pagar ahora" ya presente en .rcard-actions / .prod-actions, y agrega
  // al lado un boton nuevo que suma al carrito en vez de ir directo a pago.

  function priceFromCard(card) {
    var priceEl = card && card.querySelector(".rcard-price, .prod-price");
    return priceEl ? parsePriceText(priceEl.textContent) : 0;
  }
  function nameFromCard(card) {
    var h = card && card.querySelector("h3");
    return h ? h.textContent.trim() : "Repuesto";
  }

  function injectAddButtons() {
    var actionBlocks = document.querySelectorAll(".rcard-actions, .prod-actions");
    if (!actionBlocks.length) return;
    injectStyles();
    actionBlocks.forEach(function (actions) {
      if (actions.querySelector(".apc-add-btn")) return;
      var payBtn = actions.querySelector("[data-sku]");
      if (!payBtn) return;
      var card = actions.closest(".repuesto-card") || actions.closest(".prod-card");
      var sku = payBtn.getAttribute("data-sku");
      var name = payBtn.getAttribute("data-name") || nameFromCard(card);
      var price = payBtn.getAttribute("data-price");
      price = price ? parsePriceText(price) : priceFromCard(card);
      if (!sku || !price) return;

      var addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "apc-add-btn";
      addBtn.innerHTML = "<svg class=i aria-hidden=true><use href=/img/i.svg#cart></use></svg> Agregar";
      actions.insertBefore(addBtn, payBtn);

      addBtn.addEventListener("click", function (e) {
        e.preventDefault();
        addToCart(sku, name, price, 1);
        track("add_to_cart", { currency: "CLP", value: price, items: [{ item_id: String(sku), item_name: String(name || ""), price: price, quantity: 1 }] });
        var original = addBtn.innerHTML;
        addBtn.textContent = "✓ Agregado";
        addBtn.classList.add("added");
        setTimeout(function () {
          addBtn.innerHTML = original;
          addBtn.classList.remove("added");
        }, 1200);
      });
    });
  }

  // ---------- medición (GA4 → importable como conversión en Google Ads) ----------
  // generate_lead: clic a WhatsApp o teléfono. add_to_cart / view_cart / remove_from_cart: carrito.
  // purchase: ya NO se manda desde aquí. 04-12: antes se disparaba con cualquier visita a
  // /pago-exitoso y el monto guardado en el navegador (sin saber si el banco aprobó). Ahora lo
  // manda receipt.js solo cuando el servidor confirma el pedido como pagado (Webpay), con el
  // N° de pedido y el monto del servidor.
  var PENDING_KEY = "apc_pending_purchase";

  function track(eventName, params) {
    try {
      if (typeof window.gtag === "function") window.gtag("event", eventName, params || {});
    } catch (e) {}
  }

  function gaItems(cart) {
    return (cart || []).map(function (it) {
      return { item_id: String(it.sku || ""), item_name: String(it.name || ""), price: Number(it.price) || 0, quantity: Number(it.qty) || 1 };
    });
  }
  function cartEvent(eventName, cart) {
    cart = cart || getCart();
    track(eventName, { currency: "CLP", value: cartSubtotal(cart), items: gaItems(cart) });
  }

  // Se mantiene por compatibilidad (páginas con checkout.js antiguo en caché); ya no guarda nada.
  function rememberPurchase() {}

  // Al volver de la pasarela: limpia el registro viejo y vacía el carrito SOLO si el pago fue aprobado.
  // Webpay: lo vacía receipt.js cuando el servidor confirma. Mercado Pago (sin comprobante del
  // servidor): se vacía cuando MP devuelve status=approved; no se manda purchase (no está verificado).
  function handlePaymentReturn() {
    try { localStorage.removeItem(PENDING_KEY); } catch (e) {}
    if (!/\/pago-(exitoso|confirmado)/.test(window.location.pathname)) return;
    var params = new URLSearchParams(window.location.search);
    if (params.get("k")) return; // Webpay: decide receipt.js con el estado del servidor
    var st = params.get("collection_status") || params.get("status");
    if (st === "approved") saveCart([]);
  }

  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[href]");
    if (!a) return;
    var href = a.getAttribute("href") || "";
    // Único lugar que cuenta el clic a WhatsApp (antes la ficha y la página de vehículo lo contaban otra vez: leads dobles).
    if (/wa\.me|api\.whatsapp\.com/.test(href)) {
      track("generate_lead", { method: "whatsapp", page: window.location.pathname, lead_source: a.getAttribute("data-lead") || "" });
    } else if (/^tel:/.test(href)) {
      track("generate_lead", { method: "telefono", page: window.location.pathname });
    }
  }, true);


  // ---------- Píxel de Meta (08-12) ----------
  // Se apaga solo mientras META_PIXEL_ID esté vacío. Cuando Emir cree el píxel en el Administrador
  // de eventos, se pega aquí el número (solo dígitos) y queda activo en todo el sitio.
  // No duplica código: copia a Meta los mismos eventos que ya van a GA4 (incluido el view_item
  // que la ficha manda antes de que cargue este archivo, y el purchase que receipt.js manda solo
  // cuando el servidor confirma el pago).
  var META_PIXEL_ID = "";
  var META_MAP = {
    view_item: "ViewContent",
    add_to_cart: "AddToCart",
    begin_checkout: "InitiateCheckout",
    add_payment_info: "AddPaymentInfo",
    generate_lead: "Contact",
    purchase: "Purchase"
  };
  function metaParams(p) {
    p = p || {};
    var items = Array.isArray(p.items) ? p.items : [];
    var out = { currency: p.currency || "CLP", value: Math.round(Number(p.value) || 0) };
    var ids = items.map(function (i) { return String(i.item_id || ""); }).filter(Boolean);
    if (ids.length) { out.content_ids = ids; out.content_type = "product"; }
    if (items.length) out.num_items = items.reduce(function (n, i) { return n + (Number(i.quantity) || 1); }, 0);
    if (items.length === 1 && items[0].item_name) out.content_name = String(items[0].item_name);
    return out;
  }
  function metaSend(name, params) {
    var ev = META_MAP[name];
    if (!ev || typeof window.fbq !== "function") return;
    try {
      var opts = (ev === "Purchase" && params && params.transaction_id) ? { eventID: String(params.transaction_id) } : undefined;
      if (ev === "Contact") window.fbq("track", "Contact", {}, opts);
      else window.fbq("track", ev, metaParams(params), opts);
    } catch (e) {}
  }
  function initMetaPixel() {
    if (!/^\d{6,20}$/.test(META_PIXEL_ID)) return;
    if (/^\/(admin|cuenta)/.test(location.pathname)) return;
    if (!window.fbq) {
      var n = window.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
      if (!window._fbq) window._fbq = n;
      n.push = n; n.loaded = true; n.version = "2.0"; n.queue = [];
      var t = document.createElement("script");
      t.async = true; t.src = "https://connect.facebook.net/en_US/fbevents.js";
      document.head.appendChild(t);
    }
    window.fbq("init", META_PIXEL_ID);
    window.fbq("track", "PageView");
    // Eventos que GA4 recibió antes de que cargara este archivo (p. ej. view_item de la ficha).
    var dl = window.dataLayer || [];
    for (var i = 0; i < dl.length; i++) {
      var a = dl[i];
      if (a && a[0] === "event" && typeof a[1] === "string") metaSend(a[1], a[2]);
    }
    // Desde ahora, cada gtag("event", ...) también va a Meta.
    var orig = window.gtag;
    window.gtag = function () {
      if (arguments[0] === "event") metaSend(arguments[1], arguments[2]);
      if (typeof orig === "function") return orig.apply(this, arguments);
      (window.dataLayer = window.dataLayer || []).push(arguments);
    };
  }
  try { initMetaPixel(); } catch (e) {}

  window.apcTrack = { rememberPurchase: rememberPurchase, track: track, cartEvent: cartEvent, gaItems: gaItems };

  function loadScript(src) {
    if (document.querySelector('script[src^="' + src.split("?")[0] + '"]')) return;
    var s = document.createElement("script");
    s.src = src;
    s.defer = true;
    document.head.appendChild(s);
  }
  function loadPagos() {
    loadScript("/js/apc-pagos.js?v=20261210a");
    // OFERTAS_ON: activar cuando exista la migración supabase/migrations/20261020_fidelizacion_ofertas.sql
    var OFERTAS_ON = false;
    if (OFERTAS_ON && (document.querySelector("[data-apc-oferta]") || /^\/(producto|repuesto)/.test(location.pathname))) loadScript("/js/apc-oferta.js?v=20261210a");
  }

  // Piezas montadas en modo consulta (SV-0012). En la ficha, el bloque de compra lleva data-apc-montada
  // (con data-sku y data-name) y lo que no aplica sin pago en línea lleva data-apc-montada-ocultar.
  function aplicarModoMontadas() {
    if (!window.apcMontadaConsulta("en_vehiculo")) return;
    document.querySelectorAll("[data-apc-montada]:not([data-apc-montada-listo])").forEach(function (el) {
      el.setAttribute("data-apc-montada-listo", "1");
      var href = window.apcWaConsulta(el.getAttribute("data-name") || "", el.getAttribute("data-sku") || "").replace(/"/g, "&quot;");
      el.innerHTML = '<a class="rp-buy apc-consulta" target="_blank" rel="noopener" data-lead="pieza" href="' + href + '">Consultar disponibilidad por WhatsApp</a>' +
        '<p class="apc-consulta-nota" style="margin:.5rem 0 0;font-size:.85rem;color:#33404d">Esta pieza sigue montada en el vehículo. Le confirmamos por WhatsApp la disponibilidad y el plazo de desmontaje antes de que pague.</p>';
    });
    document.querySelectorAll("[data-apc-montada-ocultar]").forEach(function (el) { el.style.display = "none"; });
  }

  function init() {
    aplicarModoMontadas();
    loadPagos();
    injectCartIcon();
    injectAddButtons();
    updateBadge();
    handlePaymentReturn();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  // FIX (2026-09-30): igual que en checkout.js — las tarjetas de producto cargadas
  // async (catalogo.html vía fetch a Supabase) se insertan al DOM después de que
  // init() ya corrió una sola vez, así que nunca recibían el botón "Agregar". Este
  // observer vuelve a llamar injectAddButtons() cuando se agregan nodos nuevos;
  // la función ya es idempotente (chequea .apc-add-btn existente), así que no duplica.
  if (typeof MutationObserver !== "undefined" && document.body) {
    var addBtnObserver = new MutationObserver(function () {
      aplicarModoMontadas();
      injectAddButtons();
    });
    addBtnObserver.observe(document.body, { childList: true, subtree: true });
  }
})();

// Origen del lead en el mensaje de WhatsApp. No guarda datos personales.
//  - Visita desde un anuncio pagado: '(Ref G…)' Google o '(Ref M…)' Meta (se recuerda en la sesión).
//  - Cualquier otra visita a la web: '(Ref W)', o '(Ref W-<código>)' si está en la ficha de una pieza.
// Así se cuenta cuántos chats nacen de la web aunque el cliente no pague en línea (SV-0339, 18-12-2026):
// en una desarmaduría la gente confirma compatibilidad y disponibilidad por WhatsApp antes de comprar.
(function(){try{
  var q=new URLSearchParams(location.search),s=(q.get('utm_source')||'').toLowerCase(),m=(q.get('utm_medium')||'').toLowerCase(),pago=/cpc|ppc|paid|ads/.test(m),ref='';
  if(q.get('gclid')||q.get('gbraid')||q.get('wbraid')||(s==='google'&&pago))ref='G';else if(/^(meta|facebook|instagram|fb|ig)$/.test(s)&&pago)ref='M';
  if(ref){var c=(q.get('utm_campaign')||'').replace(/[^a-z0-9-]/gi,'').slice(0,12);if(c)ref+='-'+c;try{sessionStorage.setItem('apc_ref',ref)}catch(e){}}
  else{try{ref=sessionStorage.getItem('apc_ref')||''}catch(e){}}
  function refWeb(){
    // En la ficha (/repuesto/...) el código de la pieza ya es público en la página (data-sku).
    var el=/^\/repuesto\//.test(location.pathname)&&document.querySelector('[data-sku]');
    var sku=el?String(el.getAttribute('data-sku')||'').replace(/[^a-z0-9-]/gi,'').slice(0,24):'';
    return sku?'W-'+sku:'W';
  }
  document.addEventListener('click',function(e){
    var a=e.target&&e.target.closest&&e.target.closest('a[href*="wa.me"],a[href*="api.whatsapp.com"]');if(!a)return;
    var h=a.getAttribute('href');if(h.indexOf('Ref%20')>-1)return;
    var x=encodeURIComponent(' (Ref '+(ref||refWeb())+')');
    a.setAttribute('href',/[?&]text=/.test(h)?h.replace(/([?&]text=)([^&#]*)/,function(_,p,v){var i=v.indexOf('%0A');return i>-1?p+v.slice(0,i)+x+v.slice(i):p+v+x}):h+(h.indexOf('?')>-1?'&':'?')+'text='+encodeURIComponent('Hola')+x);
  },true);
}catch(e){}})();
