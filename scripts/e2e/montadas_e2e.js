// E2E del modo consulta para piezas montadas (SV-0012): ficha, vehículo y páginas fijas, con el interruptor en "pago" y en "consulta".
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = process.cwd(); // correr desde la raíz del repo: node scripts/e2e/montadas_e2e.js
const V = { id: 3, marca: 'Suzuki', modelo: 'Swift', motor: '1.4 K14B', anio_desde: 2012, anio_hasta: 2017, is_active: true, slug: 'swift-test', color: 'gris' };
const P = (estado, sku) => ({ id: sku === 'TST-M' ? 1 : 2, sku, name: (estado === 'en_vehiculo' ? 'Alternador' : 'Foco trasero') + ' Suzuki Swift 1.4', slug: sku.toLowerCase(), price_sale: 89990, stock: 1, is_active: true, deleted_at: null, part_status: estado, images: [], warranty: 'Garantía 7 días', vehiculo_id: 3, vehicle_compatibility: { make: 'Suzuki', model: 'Swift' }, oem_number: null, updated_at: '2026-12-01' });

async function renderFicha(prod) {
  global.fetch = async (url) => {
    const u = String(url); let body = [];
    if (/products\?.*slug=eq/.test(u)) body = [prod]; else if (/vehiculos\?/.test(u)) body = [V];
    return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) };
  };
  delete require.cache[require.resolve(ROOT + '/netlify/functions/repuesto.js')];
  const r = await require(ROOT + '/netlify/functions/repuesto.js').handler({ path: '/repuesto/' + prod.slug });
  if (r.statusCode !== 200) throw new Error('ficha ' + r.statusCode);
  return r.body;
}

(async () => {
  const fichas = { '/fm.html': await renderFicha(P('en_vehiculo', 'TST-M')), '/fd.html': await renderFicha(P('desmontada', 'TST-D')) };
  const fija = 'repuestos-suzuki-sx4-hatchback.html';
  const htmlFija = fs.readFileSync(path.join(ROOT, fija), 'utf8');
  const skusFija = [...new Set([...htmlFija.matchAll(/data-sku="([^"]+)"/g)].map((m) => m[1]))];
  const slugsFija = [...new Set([...htmlFija.matchAll(/href="\/repuesto\/([^"?#\/]+)/g)].map((m) => m[1]))];
  // Filas para la página fija: alternan desmontada (precio 11.111) y montada (precio 22.222).
  const filasFija = skusFija.map((s) => ({ sku: s })).concat(slugsFija.map((g) => ({ sku: 'SL-' + g, slug: g }))).map((x, i) => ({ ...P(i % 2 ? 'en_vehiculo' : 'desmontada', x.sku), ...x, price_sale: i % 2 ? 22222 : 11111 }));
  const srv = http.createServer((q, r) => {
    const p = decodeURIComponent(q.url.split('?')[0]);
    if (fichas[p]) { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return r.end(fichas[p]); }
    const f = path.join(ROOT, p === '/vehiculo' ? '/vehiculo.html' : p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    const ct = p.endsWith('.js') ? 'application/javascript' : p.endsWith('.svg') ? 'image/svg+xml' : p.endsWith('.css') ? 'text/css' : 'text/html; charset=utf-8';
    r.writeHead(200, { 'content-type': ct }); fs.createReadStream(f).pipe(r);
  }).listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  const b = await chromium.launch();
  const out = {};
  for (const modo of ['pago', 'consulta']) {
    const ctx = await b.newContext();
    if (modo === 'consulta') await ctx.addInitScript(() => { window.APC_FLAGS = { mp: true, montadas: 'consulta' }; });
    await ctx.route('**/*', (rt) => {
      const u = rt.request().url();
      if (u.startsWith(base)) return rt.continue();
      if (/rest\/v1\/vehiculos/.test(u)) return rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([V]) });
      if (/rest\/v1\/products/.test(u)) {
        // Página fija: todas sus piezas como montadas salvo la primera (desmontada).
        if (/or=/.test(u) && skusFija.length) return rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(filasFija) });
        return rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([P('en_vehiculo', 'TST-M'), P('desmontada', 'TST-D')]) });
      }
      return rt.fulfill({ status: 404, body: '' });
    });
    const pg = await ctx.newPage();
    const r = {};
    // 1) Ficha de pieza montada
    await pg.goto(base + '/fm.html'); await pg.waitForTimeout(600);
    r.ficha_montada = await pg.evaluate(() => {
      const vis = (el) => !!el && el.offsetParent !== null && getComputedStyle(el).display !== 'none';
      const c = document.querySelector('.rp-cta a.apc-consulta');
      return { comprar: vis(document.getElementById('rpBuyMain')), agregar: vis(document.getElementById('rpAdd')), consulta: !!c && /wa\.me\/56953817335/.test(c.href) && decodeURIComponent(c.href).includes('TST-M'), pasos_visibles: vis(document.querySelector('.rp-pasos')), sticky_comprar_oculto: document.getElementById('rpBuy') ? getComputedStyle(document.getElementById('rpBuy')).display === 'none' : null, sticky_whatsapp: !!document.querySelector('#rpSticky .rs-wa') };
    });
    // 2) Ficha de pieza desmontada (nunca cambia)
    await pg.goto(base + '/fd.html'); await pg.waitForTimeout(600);
    r.ficha_desmontada = await pg.evaluate(() => ({ comprar: !!document.getElementById('rpBuyMain'), consulta: !!document.querySelector('a.apc-consulta'), sticky_comprar: document.getElementById('rpBuy') && getComputedStyle(document.getElementById('rpBuy')).display !== 'none' }));
    // 3) Página de vehículo
    await pg.goto(base + '/vehiculo.html?slug=swift-test'); await pg.waitForTimeout(1500);
    r.vehiculo = await pg.evaluate(() => {
      const fila = (sku) => document.querySelector('.prow[data-sku="' + sku + '"]');
      const m = fila('TST-M'), d = fila('TST-D');
      return { filas: document.querySelectorAll('.prow').length, montada_agregar: !!(m && m.querySelector('button.btn-add')), montada_consulta: !!(m && m.querySelector('a.btn-consulta[href*="wa.me"]')), desmontada_agregar: !!(d && d.querySelector('button.btn-add')) };
    });
    if (modo === 'consulta' && r.vehiculo.montada_consulta) {
      // Clic en "Consultar": no debe sumar al carrito.
      const [popup] = await Promise.all([pg.waitForEvent('popup', { timeout: 3000 }).catch(() => null), pg.click('.prow[data-sku="TST-M"] a.btn-consulta')]);
      if (popup) await popup.close();
      r.vehiculo.carrito_tras_consultar = await pg.evaluate(() => window.apcCart ? window.apcCart.count() : 'sin carrito');
    }
    // 4) Página fija con apc-vivo
    await pg.goto(base + '/' + fija); await pg.waitForTimeout(2000);
    r.pagina_fija = await pg.evaluate((primera) => {
      const cards = [...document.querySelectorAll('.repuesto-card')].filter((c) => c.style.display !== 'none');
      const conSku = (s) => cards.find((c) => c.querySelector('[data-sku="' + s + '"]'));
      const d = conSku(primera);
      const detalle = cards.map((c) => { const pr = (c.querySelector('.rcard-price') || {}).textContent || ''; const est = /11\.111/.test(pr) ? 'desmontada' : /22\.222/.test(pr) ? 'montada' : '?' + pr; return est + ':' + (c.querySelector('a.apc-consulta') ? 'consulta' : c.querySelector('a.rcard-buy') ? 'comprar' : 'nada'); });
      return { detalle, tarjetas_visibles: cards.length, con_consulta: cards.filter((c) => c.querySelector('a.apc-consulta[href*="wa.me"]')).length, con_comprar: cards.filter((c) => c.querySelector('a.rcard-buy:not(.apc-consulta)')).length, desmontada_comprar: !!(d && d.querySelector('a.rcard-buy:not(.apc-consulta)')), boton_agregar_inyectado: cards.filter((c) => c.querySelector('button.apc-add-btn')).length };
    }, skusFija[0]);
    out[modo] = r;
    await ctx.close();
  }
  console.log(JSON.stringify(out, null, 1));
  await b.close(); srv.close();
  // Lo que se espera en cada modo. "pago" es el comportamiento de hoy y no debe cambiar.
  const P_ = out.pago, C_ = out.consulta, fallas = [];
  const ok = (c, m) => { if (!c) fallas.push(m); };
  ok(P_.ficha_montada.comprar && P_.ficha_montada.agregar && !P_.ficha_montada.consulta && P_.ficha_montada.pasos_visibles, 'pago: la ficha montada debe verse como hoy');
  ok(P_.vehiculo.montada_agregar && !P_.vehiculo.montada_consulta, 'pago: vehículo debe mostrar Agregar');
  ok(JSON.stringify(P_.pagina_fija.detalle).indexOf('consulta') < 0, 'pago: página fija sin Consultar');
  ok(!C_.ficha_montada.comprar && !C_.ficha_montada.agregar && C_.ficha_montada.consulta && !C_.ficha_montada.pasos_visibles && C_.ficha_montada.sticky_comprar_oculto && C_.ficha_montada.sticky_whatsapp, 'consulta: ficha montada sin compra y con WhatsApp');
  ok(C_.ficha_desmontada.comprar && !C_.ficha_desmontada.consulta && C_.ficha_desmontada.sticky_comprar, 'consulta: ficha desmontada intacta');
  ok(!C_.vehiculo.montada_agregar && C_.vehiculo.montada_consulta && C_.vehiculo.desmontada_agregar && C_.vehiculo.carrito_tras_consultar === 0, 'consulta: vehículo');
  ok(C_.pagina_fija.detalle.includes('montada:consulta') && C_.pagina_fija.detalle.includes('desmontada:comprar') && !C_.pagina_fija.detalle.includes('montada:comprar'), 'consulta: página fija');
  console.log(fallas.length ? 'FALLAS: ' + fallas.join(' | ') : 'Todo OK (7/7)');
  process.exit(fallas.length ? 1 : 0);
})().catch((e) => { console.error('ERR', e); process.exit(1); });
