// Checkout y páginas de pago con la CSP estricta de netlify.toml (SV-0221).
// Sirve cada página con la cabecera que tendrá en Netlify y revisa: cero violaciones de CSP,
// que el JavaScript movido a /js funcione y que un script en línea quede bloqueado (control).
// Corta todo POST: nunca crea pedidos. Uso: BASE=http://localhost:8768 node scripts/pruebas/csp-pago.js
const fs = require('fs');
const path = require('path');
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8768';
const toml = fs.readFileSync(path.join(__dirname, '..', '..', 'netlify.toml'), 'utf8');
function cspPara(ruta) {
  const m = toml.match(new RegExp('for = "' + ruta.replace(/[*]/g, '\\*') + '"\\n  \\[headers.values\\]\\n    Content-Security-Policy = "([^"]+)"'));
  if (!m) throw new Error('sin CSP para ' + ruta);
  return m[1];
}
let fallos = 0;
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLO') + ' ' + m); if (!c) fallos++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.addInitScript(() => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective + ' ' + (e.blockedURI || 'inline') + ' ' + (e.sourceFile || '') + ':' + e.lineNumber));
    try { localStorage.setItem('apc_cart_v1', JSON.stringify([{ sku: 'CELAZ-002', name: 'Parachoques trasero Suzuki Celerio 2008-2014', price: 50000, qty: 1 }])); } catch (e) {}
  });
  const csp = { '/checkout': cspPara('/checkout'), '/pago-': cspPara('/pago-*') };
  ok(!/script-src[^;]*'unsafe-inline'/.test(csp['/checkout']) && !/script-src[^;]*'unsafe-inline'/.test(csp['/pago-']), 'la CSP de checkout y pago-* no trae unsafe-inline en script-src');
  await ctx.route('**/*', async r => {
    const req = r.request();
    if (req.method() !== 'GET') return r.abort();
    const u = new URL(req.url());
    const clave = u.origin === new URL(BASE).origin && req.resourceType() === 'document' ? (u.pathname.startsWith('/checkout') ? '/checkout' : u.pathname.startsWith('/pago-') ? '/pago-' : null) : null;
    if (!clave) return r.continue();
    const resp = await r.fetch();
    return r.fulfill({ response: resp, headers: { ...resp.headers(), 'content-security-policy': csp[clave] } });
  });
  const p = await ctx.newPage();
  const errores = []; p.on('pageerror', e => errores.push(e.message));

  // Checkout
  await p.goto(BASE + '/checkout', { waitUntil: 'networkidle' });
  await p.waitForSelector('#co-form', { state: 'visible', timeout: 8000 });
  await p.click('#co-pay-webpay-btn'); await p.waitForTimeout(600);
  ok(await p.$eval('[data-field="first_name"]', f => f.classList.contains('invalid')), 'checkout: el script movido a /js valida el formulario');
  ok(await p.evaluate(() => typeof window.gtag === 'function' && Array.isArray(window.dataLayer) && window.dataLayer.length > 0), 'checkout: Google Analytics se inicia desde /js');
  await p.click('.nav-toggle'); const abierto = await p.$eval('#nl', n => n.classList.contains('open'));
  await p.click('.nav-toggle'); const cerrado = await p.$eval('#nl', n => !n.classList.contains('open'));
  ok(abierto && cerrado, 'checkout: el botón Menú abre y cierra');
  const propias = await p.evaluate(() => window.__csp.slice());
  ok(propias.length === 0, 'checkout: sin violaciones de CSP ' + propias.join(' | '));
  await p.evaluate(() => { const s = document.createElement('script'); s.textContent = 'window.__inline = 1'; document.body.appendChild(s); });
  await p.waitForTimeout(100);
  ok(await p.evaluate(() => !window.__inline && window.__csp.length === 1), 'control: un script en línea queda bloqueado (la CSP sí está activa)');

  // Resultado de pago
  for (const [pag, txt] of [['pago-exitoso', 'acabo de pagar'], ['pago-fallido', 'tuve un problema'], ['pago-pendiente', 'quedó pendiente']]) {
    await p.goto(BASE + '/' + pag + '?order=123', { waitUntil: 'networkidle' });
    const badge = await p.$eval('#orderBadge', e => e.textContent);
    const href = decodeURIComponent(await p.$eval('#waLink', e => e.getAttribute('href')));
    const viol = await p.evaluate(() => window.__csp);
    ok(badge === 'Pedido #123' && href.includes(txt) && href.endsWith('#123') && viol.length === 0, pag + ': pedido y WhatsApp correctos, sin violaciones ' + viol.join(' | '));
  }
  await p.goto(BASE + '/pago-exitoso', { waitUntil: 'networkidle' });
  ok(await p.$eval('#orderBadge', e => getComputedStyle(e).display === 'none'), 'pago-exitoso sin pedido: oculta el número');
  await p.goto(BASE + '/pago-confirmado?sku=CELAZ-002', { waitUntil: 'networkidle' });
  ok((await p.$eval('#pagoSku', e => e.textContent)) === 'SKU: CELAZ-002' && (await p.evaluate(() => window.__csp)).length === 0, 'pago-confirmado: muestra el SKU, sin violaciones');
  ok(errores.length === 0, 'sin errores JS ' + errores.join(' | '));
  await b.close();
  console.log(fallos ? fallos + ' FALLOS' : 'TODO OK'); process.exit(fallos ? 1 : 0);
})();
