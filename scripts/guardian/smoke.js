// Guardián: abre el sitio como un cliente (local, con datos reales de Supabase) y falla si algo se rompe.
const { chromium } = require('playwright');
const { serve } = require('./serve.js');
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpseWZvcmh5d3VucWhpdHJkcmVvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE4MDMyNzUsImV4cCI6MjA5NzM3OTI3NX0.jQs_DTUWevii5dxjFSHVcRGrtT0XnKfoLkkxB9BuJAw';
const fails = [];
const check = (ok, msg) => { console.log((ok ? 'OK   ' : 'FALLA') + ' ' + msg); if (!ok) fails.push(msg); };
(async () => {
  const r = await fetch('https://zlyforhywunqhitrdreo.supabase.co/rest/v1/products?select=slug,price_sale&is_active=eq.true&deleted_at=is.null&stock=gt.0&price_sale=gt.0&slug=not.is.null&order=price_sale.desc&limit=1', { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } });
  const [prod] = await r.json();
  check(!!prod, 'Supabase entrega al menos un repuesto a la venta');
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  // No se envía nada real: pagos, ofertas y formularios quedan bloqueados.
  await p.route('**/functions/v1/**', r => r.fulfill({ status: 418, body: '{}' }));
  await p.route('**/rest/v1/rpc/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await p.route(/googletagmanager|google-analytics|facebook|connect\.facebook/, r => r.abort());
  // Las fotos que siguen en Supabase no se bajan en la prueba: gastaban la cuota de tráfico sin validar nada.
  await p.route(/supabase\.co\/storage\//, r => r.abort());
  await p.route('http://local.test/**', serve);
  const pages = ['/', '/catalogo', '/checkout', '/vehiculos-en-desarme'];
  for (const u of pages) {
    const res = await p.goto('http://local.test' + u, { waitUntil: 'domcontentloaded' });
    check(res && res.status() === 200, `${u} responde 200`);
  }
  if (prod) {
    const u = '/repuesto/' + prod.slug;
    const res = await p.goto('http://local.test' + u, { waitUntil: 'networkidle' });
    check(res && res.status() === 200, `ficha ${u} responde 200`);
    const html = await p.content();
    const precio = '$' + Number(prod.price_sale).toLocaleString('es-CL');
    check(html.includes(precio), `la ficha muestra el precio real ${precio}`);
    check(/Comprar ahora/i.test(html), 'la ficha tiene "Comprar ahora"');
    const add = p.locator('[data-add-cart], .add-to-cart, button:has-text("Agregar al carrito")').first();
    if (await add.count()) {
      await add.click();
      const cart = await p.evaluate(() => localStorage.getItem('apc_cart_v1') || '');
      check(cart.length > 2, 'agregar al carrito guarda el repuesto');
      await p.goto('http://local.test/checkout', { waitUntil: 'networkidle' });
      check(/Webpay/i.test(await p.content()), 'el checkout muestra Webpay');
    } else check(false, 'la ficha tiene botón Agregar al carrito');
  }
  check(errs.length === 0, 'sin errores de JavaScript' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await b.close();
  if (fails.length) { console.error('\n' + fails.length + ' problema(s)'); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
