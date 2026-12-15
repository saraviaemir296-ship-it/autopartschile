/* Movido desde el HTML (SV-0221): la CSP de pago no permite JavaScript en línea. */
(function(){
  var params = new URLSearchParams(window.location.search);
  var sku = params.get('sku');
  var pendiente = params.get('pendiente');
  if (sku) {
    document.getElementById('pagoSku').textContent = 'SKU: ' + sku;
    var msg = pendiente
      ? 'Hola, mi pago quedó pendiente de confirmación. SKU: ' + sku
      : 'Hola, acabo de pagar el repuesto con SKU: ' + sku + '. Quisiera coordinar la entrega.';
    document.getElementById('pagoWaBtn').href = 'https://wa.me/56953817335?text=' + encodeURIComponent(msg);
  }
  if (pendiente) {
    document.getElementById('pagoBox').classList.add('pendiente');
    document.getElementById('pagoTitulo').innerHTML = '&#8987; Pago en proceso';
    document.getElementById('pagoTexto').textContent = 'Su pago está siendo verificado por Mercado Pago. Le confirmamos por WhatsApp apenas se acredite.';
  }
})();
