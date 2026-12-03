/* Animaciones suaves del sitio (03-12-2026). Sin librerías.
   - Los bloques aparecen al bajar (una sola vez). Lo que ya se ve al cargar no se anima.
   - Si el teléfono o el computador tiene "reducir movimiento", no se anima nada. */
(function () {
  if (!('IntersectionObserver' in window) || !window.requestAnimationFrame) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // Solo bloques y tarjetas de contenido. Las grillas de repuestos NO se animan: con cientos de piezas,
  // al bajar rápido se verían en blanco un instante.
  var SEL = '.section, .info-card, .desarme-card, .review-card-dyn, .promesa-item, .stat-item, .trabajo-card, ' +
    '.apc-row, .footer-col, .faq-item, .carrier-logo-card, .carrier-card, .paso, .ing-card';
  var seen = typeof WeakSet === 'function' ? new WeakSet() : null;
  if (!seen) return;

  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (e.isIntersecting) { e.target.classList.add('rv-in'); io.unobserve(e.target); }
    });
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.05 });

  function scan() {
    var list = document.querySelectorAll(SEL), vh = window.innerHeight, todo = [];
    for (var i = 0; i < list.length && todo.length < 400; i++) {
      var el = list[i];
      if (seen.has(el)) continue;
      seen.add(el);
      if (el.closest('.rv') || el.closest('[aria-hidden="true"]')) continue;
      var r = el.getBoundingClientRect();
      if (r.height === 0 || (r.top < vh && r.bottom > 0)) continue; // ya visible o escondido: sin animación
      todo.push(el);
    }
    // Primero se mide todo y después se escribe, para no trabar el navegador.
    todo.forEach(function (el) {
      var idx = el.parentNode ? Array.prototype.indexOf.call(el.parentNode.children, el) % 4 : 0;
      el.style.setProperty('--rv-d', idx * 60 + 'ms');
      el.classList.add('rv');
      io.observe(el);
    });
  }

  var queued = false;
  function queue() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; scan(); });
  }

  function start() {
    scan();
    // El catálogo y las filas llegan después (desde la base de datos): se revisan cuando aparecen.
    if ('MutationObserver' in window) new MutationObserver(queue).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
