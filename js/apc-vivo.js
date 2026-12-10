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
    document.querySelectorAll('.sx4-lista li').forEach(function (li) {
      var a = li.querySelector('a'); li.textContent = ''; if (a) li.appendChild(a);
      li.appendChild(document.createTextNode(' · consulte precio'));
    });
  }

  function slugDe(el) {
    var a = el.querySelector('a[href^="/repuesto/"]');
    var m = a && a.getAttribute('href').match(/^\/repuesto\/([^?#\/]+)/);
    return m ? m[1] : null;
  }

  function aplicar(cards, lis, rows) {
    var porSku = {}, porSlug = {};
    rows.forEach(function (p) { porSku[p.sku] = p; if (p.slug) porSlug[p.slug] = p; });
    var visibles = 0;
    cards.forEach(function (c) {
      var p = c.sku ? porSku[c.sku] : porSlug[c.slug];
      if (!vendible(p)) { c.card.style.display = 'none'; c.card.setAttribute('data-vivo', 'no'); return; }
      visibles++;
      var precio = Number(p.price_sale);
      var nombre = (c.card.querySelector('h3') || {}).textContent || p.sku;
      var priceEl = c.card.querySelector('.rcard-price');
      if (priceEl) priceEl.textContent = fmt(precio);
      var actions = c.card.querySelector('.rcard-actions');
      if (actions && window.apcMontadaConsulta && window.apcMontadaConsulta(p.part_status)) {
        // Pieza montada en modo consulta (SV-0012): sin Comprar/Agregar, se consulta por WhatsApp.
        actions.querySelectorAll('.rcard-pay, .apc-add-btn, .rcard-buy').forEach(function (b) { b.remove(); });
        var consulta = document.createElement('a');
        consulta.href = window.apcWaConsulta(nombre, p.sku);
        consulta.target = '_blank'; consulta.rel = 'noopener';
        consulta.className = 'rcard-buy apc-consulta';
        consulta.setAttribute('data-lead', 'pieza');
        consulta.textContent = 'Consultar disponibilidad';
        var marcaC = document.createElement('span');
        marcaC.className = 'apc-add-btn';
        marcaC.hidden = true;
        actions.insertBefore(marcaC, actions.firstChild);
        actions.insertBefore(consulta, actions.firstChild);
      } else if (actions) {
        actions.querySelectorAll('.rcard-pay, .apc-add-btn').forEach(function (b) { b.remove(); });
        var comprar = document.createElement('a');
        comprar.href = '/checkout';
        comprar.className = 'rcard-buy';
        comprar.innerHTML = '<svg class="i" aria-hidden="true"><use href="/img/i.svg#card"/></svg> Comprar';
        comprar.addEventListener('click', function (e) {
          if (!window.apcCart) return; // sin carrito, el enlace lleva igual a /checkout
          e.preventDefault();
          var ya = window.apcCart.get().some(function (it) { return it.sku === p.sku; });
          if (!ya) {
            window.apcCart.add(p.sku, nombre, precio, 1);
            var cc = window.apcCart.get();
            cc.forEach(function (it) { if (it.sku === p.sku) it.stock = Number(p.stock); });
            window.apcCart.save(cc);
          }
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
    // Listas de precios escritas a mano (ej. sx4-lista): precio real u ocultar la fila.
    lis.forEach(function (l) {
      var p = porSlug[l.slug];
      if (!vendible(p)) { l.li.style.display = 'none'; return; }
      var a = l.li.querySelector('a');
      l.li.textContent = '';
      if (a) l.li.appendChild(a);
      l.li.appendChild(document.createTextNode(' · ' + fmt(Number(p.price_sale))));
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
    var cards = [], lis = [];
    document.querySelectorAll('.repuesto-card').forEach(function (card) {
      var el = card.querySelector('[data-sku]');
      if (el) { cards.push({ card: card, sku: el.getAttribute('data-sku') }); return; }
      var slug = slugDe(card);
      if (slug) { cards.push({ card: card, slug: slug }); return; }
      // Sin SKU ni enlace a ficha: no se puede validar el precio, se ofrece por WhatsApp.
      var pr = card.querySelector('.rcard-price'); if (pr) pr.textContent = 'Consulte precio por WhatsApp';
      card.querySelectorAll('.rcard-pay, .apc-add-btn').forEach(function (b) { b.remove(); });
      var acts = card.querySelector('.rcard-actions');
      if (acts) { var m = document.createElement('span'); m.className = 'apc-add-btn'; m.hidden = true; acts.appendChild(m); }
    });
    document.querySelectorAll('.sx4-lista li').forEach(function (li) {
      var slug = slugDe(li); if (slug) lis.push({ li: li, slug: slug });
    });
    if (!cards.length && !lis.length) { root.classList.add('vivo-ok'); return; }
    var lim = function (v) { return '"' + String(v).replace(/["\\]/g, '') + '"'; };
    var skus = cards.filter(function (c) { return c.sku; }).map(function (c) { return lim(c.sku); });
    var slugs = cards.filter(function (c) { return c.slug; }).map(function (c) { return lim(c.slug); })
      .concat(lis.map(function (l) { return lim(l.slug); }));
    var conds = [];
    if (skus.length) conds.push('sku.in.(' + skus.join(',') + ')');
    if (slugs.length) conds.push('slug.in.(' + slugs.join(',') + ')');
    var q = URL_ + '/rest/v1/products?select=sku,slug,price_sale,stock,is_active,deleted_at,part_status&or=' + encodeURIComponent('(' + conds.join(',') + ')');
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, 8000);
    fetch(q, { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY }, signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (rows) { clearTimeout(t); aplicar(cards, lis, Array.isArray(rows) ? rows : []); })
      .catch(function () { clearTimeout(t); sinConexion(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
