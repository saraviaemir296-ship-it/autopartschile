// Prueba de la validación propia del checkout en iPhone 13 (SV-0195).
// Corta todo POST: nunca crea pedidos. Usa en el carrito una pieza real a la venta (CELAZ-002) solo para que el checkout la acepte.
// Uso: BASE=http://localhost:8768 node scripts/pruebas/checkout-validacion.js
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8768';
let fallos = 0;
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLO') + ' ' + m); if (!c) fallos++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.addInitScript(() => { try { localStorage.setItem('apc_cart_v1', JSON.stringify([{ sku: 'CELAZ-002', name: 'Parachoques trasero Suzuki Celerio 2008-2014', price: 50000, qty: 1 }])); localStorage.removeItem('apc_checkout_dir'); } catch (e) {} });
  const p = await ctx.newPage();
  const pagos = [];
  // Todo POST se corta (pago, pedidos, analítica): la prueba nunca escribe en ningún lado.
  await p.route('**/*', r => { if (r.request().method() !== 'GET') { if (!/google|gtag|analytics/.test(r.request().url())) pagos.push(r.request().url()); return r.abort(); } return r.continue(); });
  const errores = []; p.on('pageerror', e => errores.push(e.message));
  await p.goto(BASE + '/checkout', { waitUntil: 'networkidle' });
  await p.waitForSelector('#co-form', { state: 'visible', timeout: 8000 });
  ok(await p.$eval('#co-form', f => f.noValidate), 'el formulario usa validación propia (novalidate)');
  const pagar = () => p.click('#co-pay-webpay-btn');
  const estado = () => p.evaluate(() => ({
    invalidos: [...document.querySelectorAll('.co-field.invalid')].map(f => f.dataset.field),
    pasos: [...document.querySelectorAll('.co-step.invalid')].map(s => (s.querySelector('h2') || {}).textContent || ''),
    foco: document.activeElement && (document.activeElement.name || document.activeElement.id),
    global: getComputedStyle(document.getElementById('co-global-error')).display,
  }));
  const visible = sel => p.$eval(sel, e => { const r = e.getBoundingClientRect(); return getComputedStyle(e).display !== 'none' && r.bottom > 0 && r.top < innerHeight; });

  await pagar(); await p.waitForTimeout(700);
  let s = await estado();
  ok(s.invalidos.includes('first_name') && s.foco === 'first_name', 'formulario vacío: marca Nombre y deja el foco ahí (' + s.invalidos.join(',') + ')');
  ok(await visible('[data-field="first_name"]'), 'formulario vacío: Nombre queda a la vista');

  await p.fill('#co-first_name', 'Juan'); await p.fill('#co-last_name', 'Prueba');
  await p.fill('#co-rut', '11.111.111-1'); await p.fill('#co-email', 'prueba@example.com'); await p.fill('#co-phone', '+56 9 1234 5678');
  await p.evaluate(() => document.querySelectorAll('input[name=delivery_opt]').forEach(r => { r.checked = false; }));
  await pagar(); await p.waitForTimeout(800);
  s = await estado();
  ok(s.invalidos.length === 0 && /recibirlo/.test(s.pasos[0] || ''), 'sin forma de entrega: marca el paso 3 (' + s.pasos.join('|') + ')');
  ok(await visible('#opt-santiago ~ .co-step-err, .co-step.invalid > .co-step-err'), 'sin forma de entrega: el aviso "Elija cómo desea recibir su pedido" se ve en pantalla');

  await p.click('#opt-pickup'); await p.waitForTimeout(200);
  s = await estado();
  ok(!s.pasos.some(t => /recibirlo/.test(t)), 'al elegir retiro se quita el aviso del paso 3');
  await pagar(); await p.waitForTimeout(800);
  s = await estado();
  ok(s.pasos.length === 1 && /pago/i.test(s.pasos[0]) && s.foco === 'acepta_usado', 'sin aceptar condiciones: marca el paso de pago y enfoca la casilla');

  await p.check('input[name=acepta_usado]');
  await pagar(); await p.waitForTimeout(1200);
  s = await estado();
  ok(s.invalidos.length === 0 && s.pasos.length === 0, 'todo completo: no quedan errores y pasa a pagar (llamadas de pago bloqueadas: ' + pagos.length + ')');
  ok(errores.length === 0, 'sin errores JS ' + errores.join(' | '));
  // Tamaño de los radios de entrega
  const radio = await p.$eval('#opt-pickup input', e => e.getBoundingClientRect().width);
  ok(radio >= 20, 'radios de entrega de ' + Math.round(radio) + ' px');
  await b.close();
  console.log(fallos ? fallos + ' FALLOS' : 'TODO OK'); process.exit(fallos ? 1 : 0);
})();
