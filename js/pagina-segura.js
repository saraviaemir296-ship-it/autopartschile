/* Páginas de pago y checkout sin JavaScript en línea (SV-0221): la CSP de esas rutas no permite
 * 'unsafe-inline', así que lo que antes iba en <script> y en onclick/onerror vive aquí.
 * Se carga sin defer en <head>. */
(function () {
  "use strict";
  var yo = document.currentScript;
  // Google Analytics (antes en línea). data-ga-sin-query="1" quita los parámetros de la URL (número de pedido).
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  window.gtag("js", new Date());
  if (yo && yo.getAttribute("data-ga-sin-query") === "1") window.gtag("config", "G-TXKXWQCTZ1", { page_location: location.origin + location.pathname });
  else window.gtag("config", "G-TXKXWQCTZ1");

  // Fotos con data-quitar-si-falla: si no cargan, se quitan (antes onerror="this.remove()").
  function quitarSiFalla(e) {
    var t = e.target;
    if (t && t.tagName === "IMG" && t.hasAttribute("data-quitar-si-falla")) t.remove();
  }
  document.addEventListener("error", quitarSiFalla, true);

  document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll("img[data-quitar-si-falla]").forEach(function (img) {
      if (img.complete && img.naturalWidth === 0) img.remove();
    });
    // Botón Menú (antes onclick en línea).
    document.querySelectorAll("[data-menu-toggle]").forEach(function (b) {
      b.addEventListener("click", function () {
        var nl = document.getElementById(b.getAttribute("data-menu-toggle"));
        if (nl) nl.classList.toggle("open");
      });
    });
    // Encabezado con sombra al hacer scroll (antes en línea al final de la página).
    var header = document.querySelector(".header");
    if (header) {
      var ticking = false;
      var onScroll = function () {
        if (!ticking) {
          window.requestAnimationFrame(function () { header.classList.toggle("is-scrolled", window.scrollY > 30); ticking = false; });
          ticking = true;
        }
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
    }
  });
})();
