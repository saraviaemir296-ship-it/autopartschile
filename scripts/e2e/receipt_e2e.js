// E2E de las páginas de retorno de pago (SV-0170): receipt.js con respuestas simuladas del servidor.
// Comprueba que nunca se diga "confirmado" ni se mande purchase sin status "completed", que el carrito solo
// se vacíe con el pago confirmado y que cada página redirija a la correcta según el estado real del pedido.
// Correr desde la raíz del repo: node scripts/e2e/receipt_e2e.js
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = process.cwd();
const ENDPOINT = /zlyforhywunqhitrdreo\.supabase\.co\/functions\/v1\/webpay-receipt/;

const base = (over) => Object.assign({
  order_id: 901, status: 'completed', in_review: false, payment_method: 'webpay', merchant: 'Desarmaduría Saravia',
  buy_order: 'PRUEBA-901', amount: 89990, currency: 'CLP', authorization_code: '1213', transaction_date: '2026-12-10T15:00:00Z',
  payment_type: 'Venta Débito', installments_type: 'Sin cuotas', installments_number: 0, card_last4: '6623',
  items: [{ name: 'Pieza de prueba', quantity: 1, unit_price: 89990 }],
}, over);

let fallas = 0, total = 0;
function check(cond, msg) { total++; if (!cond) { fallas++; console.log('  FALLA: ' + msg); } }

(async () => {
  const srv = http.createServer((q, r) => {
    const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    const ct = f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : f.endsWith('.svg') ? 'image/svg+xml' : 'text/html; charset=utf-8';
    r.writeHead(200, { 'content-type': ct }); fs.createReadStream(f).pipe(r);
  }).listen(0);
  const O = 'http://localhost:' + srv.address().port;
  const browser = await chromium.launch();

  // respuestas: lista de cuerpos que el endpoint entrega en orden (el último se repite). null = error 500.
  async function caso(nombre, pagina, respuestas, opciones = {}) {
    console.log('- ' + nombre);
    const ctx = await browser.newContext();
    let n = 0, llamadas = 0;
    await ctx.route(/^https?:\/\/(?!localhost)/, (rt) => {
      if (ENDPOINT.test(rt.request().url())) {
        llamadas++;
        const d = respuestas[Math.min(n++, respuestas.length - 1)];
        return d === null ? rt.fulfill({ status: 500, body: '' }) : rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(d) });
      }
      return rt.abort();
    });
    await ctx.addInitScript((pre) => {
      window.__apcReceiptPollMs = 50;
      try { if (pre.carrito && !sessionStorage.getItem('sembrado')) { localStorage.setItem('apc_cart_v1', '[{"sku":"X","qty":1}]'); sessionStorage.setItem('sembrado', '1'); } } catch (e) {}
      if (pre.yaEnviado) try { localStorage.setItem('apc_ga_sent_v1', JSON.stringify(pre.yaEnviado)); } catch (e) {}
    }, { carrito: opciones.carrito !== false, yaEnviado: opciones.yaEnviado || null });
    const page = await ctx.newPage();
    const qs = opciones.qs != null ? opciones.qs : '?order=901&k=00000000-0000-4000-8000-000000000000';
    await page.goto(O + '/' + pagina + qs);
    await page.waitForTimeout(opciones.espera || 600);
    const r = await page.evaluate(() => ({
      url: location.pathname,
      h1: (document.querySelector('.resultado-box h1') || {}).textContent || '',
      p: (document.querySelector('.resultado-box p') || {}).textContent || '',
      voucherVisible: !document.getElementById('voucher').hidden,
      voucher: document.getElementById('voucher').textContent,
      carrito: localStorage.getItem('apc_cart_v1'),
      eventos: (window.dataLayer || []).map((a) => Array.from(a)).filter((a) => a[0] === 'event').map((a) => ({ e: a[1], p: a[2] })),
    }));
    r.llamadas = llamadas;
    await ctx.close();
    return r;
  }
  const compras = (r) => r.eventos.filter((x) => x.e === 'purchase');
  // cart.js vacía el carrito guardando [] (no borra la clave).
  const vacio = (r) => r.carrito === null || (() => { try { return JSON.parse(r.carrito).length === 0; } catch (e) { return false; } })();

  let r = await caso('exitoso + completed (Webpay)', 'pago-exitoso.html', [base()]);
  check(r.h1 === '¡Pago confirmado!', 'h1 confirmado: ' + r.h1);
  check(compras(r).length === 1 && compras(r)[0].p.transaction_id === 'web-901' && compras(r)[0].p.value === 89990 && compras(r)[0].p.payment_type === 'webpay', 'un purchase con datos del servidor: ' + JSON.stringify(compras(r)));
  check(vacio(r), 'carrito vaciado: ' + r.carrito);
  check(r.voucherVisible && /Comprobante de pago/.test(r.voucher) && /Webpay/.test(r.voucher), 'comprobante visible con medio Webpay');

  r = await caso('exitoso + completed (Mercado Pago)', 'pago-exitoso.html', [base({ payment_method: 'mercadopago' })]);
  check(compras(r).length === 1 && compras(r)[0].p.payment_type === 'mercadopago', 'purchase con payment_type mercadopago');
  check(/Mercado Pago/.test(r.voucher), 'medio de pago Mercado Pago en el detalle');

  r = await caso('exitoso + completed ya medido antes', 'pago-exitoso.html', [base()], { yaEnviado: ['purchase:web-901'] });
  check(compras(r).length === 0, 'no repite purchase');

  r = await caso('exitoso + completed en revisión', 'pago-exitoso.html', [base({ in_review: true })]);
  check(r.h1 === 'Recibimos su pago' && !/confirmado/i.test(r.h1), 'h1 en revisión: ' + r.h1);
  check(compras(r).length === 0, 'sin purchase en revisión');
  check(vacio(r), 'carrito vaciado en revisión: ya pagó y se le pide no volver a pagar');

  r = await caso('exitoso + processing', 'pago-exitoso.html', [base({ status: 'processing' })]);
  check(r.h1 === 'Recibimos su pago', 'h1 processing: ' + r.h1);
  check(compras(r).length === 0 && !vacio(r), 'sin purchase y carrito intacto');
  check(/Detalle del pedido/.test(r.voucher) && !/Código de autorización/.test(r.voucher), 'sin datos de comprobante');

  r = await caso('exitoso + pending que se confirma al consultar de nuevo', 'pago-exitoso.html', [base({ status: 'pending' }), base({ status: 'pending' }), base()], { espera: 1500 });
  check(r.url === '/pago-exitoso.html' && r.h1 === '¡Pago confirmado!', 'termina confirmado tras consultar: ' + r.h1);
  check(compras(r).length === 1, 'purchase una vez al confirmarse');
  check(r.llamadas >= 3, 'consultó de nuevo (' + r.llamadas + ' llamadas)');

  r = await caso('exitoso + pending sin resolver', 'pago-exitoso.html', [base({ status: 'pending' })], { espera: 400 });
  check(r.h1 === 'Estamos confirmando su pago' && !/confirmado!/i.test(r.h1), 'h1 pendiente: ' + r.h1);
  check(/No vuelva a pagar/.test(r.p), 'pide no volver a pagar');
  check(compras(r).length === 0 && !vacio(r), 'sin purchase y carrito intacto');

  r = await caso('exitoso + cancelled redirige a fallido', 'pago-exitoso.html', [base({ status: 'cancelled' })]);
  check(r.url === '/pago-fallido.html', 'redirige a fallido: ' + r.url);
  check(compras(r).length === 0, 'sin purchase');
  check(r.eventos.some((x) => x.e === 'payment_failed'), 'payment_failed en la página de fallo');
  check(!vacio(r), 'carrito intacto');

  r = await caso('fallido + refunded', 'pago-fallido.html', [base({ status: 'refunded' })]);
  check(r.h1 === 'El pago fue anulado', 'h1 anulado: ' + r.h1);

  r = await caso('fallido + completed redirige a exitoso', 'pago-fallido.html', [base()]);
  check(r.url === '/pago-exitoso.html' && r.h1 === '¡Pago confirmado!', 'termina en exitoso confirmado: ' + r.url + ' ' + r.h1);

  r = await caso('pendiente + completed redirige a exitoso', 'pago-pendiente.html', [base()]);
  check(r.url === '/pago-exitoso.html' && r.h1 === '¡Pago confirmado!', 'termina en exitoso confirmado: ' + r.url);

  r = await caso('exitoso sin clave k', 'pago-exitoso.html', [base()], { qs: '?order=901' });
  check(r.llamadas === 0, 'no consulta al servidor sin clave');
  check(!/confirmado!/i.test(r.h1) && compras(r).length === 0 && !vacio(r), 'no confirma, no mide, no vacía: ' + r.h1);

  r = await caso('exitoso con error del servidor', 'pago-exitoso.html', [null]);
  check(!/confirmado!/i.test(r.h1) && compras(r).length === 0 && !vacio(r), 'error 500: no confirma ni mide: ' + r.h1);

  await browser.close(); srv.close();
  console.log(`\n${total - fallas}/${total} comprobaciones OK`);
  process.exit(fallas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
