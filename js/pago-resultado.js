/* Movido desde el HTML (SV-0221): la CSP de pago no permite JavaScript en línea.
 * El texto del WhatsApp viene en data-wa-msg del <script> (cambia entre exitoso, fallido y pendiente). */
(function(){
  var msg = (document.currentScript && document.currentScript.getAttribute('data-wa-msg')) || 'Hola, mi número de pedido es #';
  var params = new URLSearchParams(window.location.search);
  var order = params.get('order');
  if (order) {
    document.getElementById('orderBadge').textContent = 'Pedido #' + order;
    document.getElementById('waLink').href = 'https://wa.me/56953817335?text=' + encodeURIComponent(msg + order);
  } else {
    document.getElementById('orderBadge').style.display = 'none';
  }
})();
