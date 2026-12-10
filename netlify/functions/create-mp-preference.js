/**
 * Desarmaduría Saravia — enlace antiguo "Pagar ahora con Mercado Pago" (retirado; SEC-01 / SV-0002).
 * Ruta: /.netlify/functions/create-mp-preference?sku=XXX
 *
 * Antes creaba un cobro de Mercado Pago directo por SKU, sin crear el pedido, sin reservar la
 * pieza y sin pasar por el webhook (external_reference era el SKU, no el pedido). Un pago así
 * podía quedar aprobado sin pedido y sin stock. Ya no cobra nada:
 *   - con un SKU válido, redirige a la ficha del repuesto, donde el cliente paga por el checkout
 *     normal (pedido + reserva + confirmación);
 *   - sin SKU, o con uno inválido, redirige a WhatsApp.
 * Se mantiene la ruta para que los enlaces viejos (mensajes y publicaciones) no den 404.
 * La variable MP_ACCESS_TOKEN de Netlify ya no se usa aquí.
 */

const SITE_URL = 'https://desarmaduriasaravia.cl';
const WHATSAPP = 'https://wa.me/56953817335?text=';

function redirect(location) {
  return { statusCode: 302, headers: { Location: location, 'Cache-Control': 'no-store' }, body: '' };
}

exports.handler = async function (event) {
  if (event.httpMethod !== 'GET' && event.httpMethod !== 'HEAD') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }
  const sku = String((event.queryStringParameters || {}).sku || '').trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,59}$/.test(sku)) {
    return redirect(WHATSAPP + encodeURIComponent('Hola, quiero comprar un repuesto. ¿Me ayudan con el pago?'));
  }
  return redirect(SITE_URL + '/producto.html?sku=' + encodeURIComponent(sku));
};
