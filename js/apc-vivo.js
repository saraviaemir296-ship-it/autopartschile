/* Páginas fijas de vehículo (repuestos-*.html): precio y stock en vivo desde la base.
   El HTML de estas páginas tiene precios escritos a mano que quedaron viejos. Este script:
   - pide a la base el precio y el stock real de cada SKU de la página;
   - muestra el precio real y oculta las piezas vendidas, inactivas o que no existen;
   - reemplaza "Pagar ahora" (formulario antiguo) por "Comprar" → carrito → /checkout completo;
   - si la base no responde, oculta precios y deja solo "Consultar" por WhatsApp.
   Nunca cambia precios en la base. */
(function () {
  'use strict';
  var URL_ = 'https://zlyforhywunqhitrdreo.supabase.co';
  var KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpseWZvcmh5d3VucWhpdHJkcmVvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE4MDMyNzUsImV4cCI6MjA5NzM3OTI3NX0.jQs_DTUWevii5dxjFSHVcRGrtT0XnKfoLkkxB9BuJAw';
  var root = document.documentElement;

  function fmt(n) { return '$' + Math.round(n).toLocaleString('es-CL'); }
  function vendible(p) {
    return p && p.is_active && !p.deleted_at && Number(p.price_sale) > 0 && Number(p.stock) > 0 &&
      !/vendid|no_disponible|reservad/i.test(p.part_status || '') && !/^QA-/.test(p.sku || '');
  }

  function sinConexion() {
    root.classList.add('vivo-fail');
    document.querySelectorAll('.repuesto-card .rcard-price').forEach(function (el) { el.textContent = 'Consulte precio por WhatsApp'; });
  }

  function aplicar(cards, rows) {
    var porSku = {};
    rows.forEach(function (p) { porSku[p.sku] = p; });
    var visibles = 0;
    cards.forEach(function (c) {
      var p = porSku[c.sku];
      if (!vendible(p)) { c.card.style.display = 'none'; c.card.setAttribute('data-vivo', 'no'); return; }
      visibles++;
      var precio = Number(p.price_sale);
      var nombre = (c.card.querySelector('h3') || {}).textContent || p.sku;
      var priceEl = c.card.querySelector('.rcard-price');
      if (priceEl) priceEl.textContent = fmt(precio);
      var actions = c.card.querySelector('.rcard-actions');
      if (actions) {
        actions.querySelectorAll('.rcard-pay, .apc-add-btn').forEach(function (b) { b.remove(); });
        var comprar = document.createElement('a');
        comprar.href = '/checkout';
        comprar.className = 'rcard-buy';
        comprar.innerHTML = '<svg class="i" aria-hidden="true"><use href="/img/i.svg#card"/></svg> Comprar';
        comprar.addEventListener('click', function (e) {
          if (!window.apcCart) return; // sin carrito, el enlace lleva igual a /checkout
          e.preventDefault();
          var ya = window.apcCart.get().some(function (it) { return it.sku === p.sku; });
          if (!ya) window.apcCart.add(p.sku, nombre, precio, 1);
          location.href = '/checkout';
        });
        var ver = document.createElement('a');
        ver.href = p.slug ? '/repuesto/' + p.slug : '/catalogo?q=' + encodeURIComponent(p.sku);
        ver.className = 'rcard-ver';
        ver.textContent = 'Ver fotos y detalle';
        // La clase apc-add-btn evita que cart.js agregue su botón "Agregar" con el precio viejo.
        var marca = document.createElement('span');
        marca.className = 'apc-add-btn';
        marca.hidden = true;
        actions.insertBefore(marca, actions.firstChild);
        actions.insertBefore(ver, actions.firstChild);
        actions.insertBefore(comprar, actions.firstChild);
      }
    });
    if (!visibles) {
      var grid = document.getElementById('repuestos-grid');
      if (grid) {
        var aviso = document.createElement('p');
        aviso.className = 'vivo-vacio';
        aviso.textContent = 'Las piezas de esta lista ya no están disponibles en línea. Escríbanos por WhatsApp: puede que tengamos otras piezas de este vehículo que aún no están publicadas.';
        grid.parentNode.insertBefore(aviso, grid);
      }
    }
    root.classList.add('vivo-ok');
  }

  function init() {
    var cards = [];
    document.querySelectorAll('.repuesto-card').forEach(function (card) {
      var el = card.querySelector('[data-sku]');
      if (el) cards.push({ card: card, sku: el.getAttribute('data-sku') });
    });
    if (!cards.length) { root.classList.add('vivo-ok'); return; }
    var skus = cards.map(function (c) { return '"' + c.sku.replace(/"/g, '') + '"'; });
    var q = URL_ + '/rest/v1/products?select=sku,slug,price_sale,stock,is_active,deleted_at,part_status&sku=in.(' + skus.join(',') + ')';
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, 8000);
    fetch(q, { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY }, signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (rows) { clearTimeout(t); aplicar(cards, Array.isArray(rows) ? rows : []); })
      .catch(function () { clearTimeout(t); sinConexion(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
