// Prueba del buscador del catálogo (SV-0183) con un catálogo de ejemplo, sin tocar la base.
// Uso: node scripts/build-public.js && (cd dist && python3 -m http.server 8766 &) && node scripts/pruebas/buscador-catalogo.js
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8766';
const veh = (modelo, motor) => ({ marca: 'Suzuki', modelo, anio_desde: 2012, anio_hasta: 2017, motor });
const fila = (i, name, price, v, dias, cat) => ({ sku: 'T' + i, name, slug: 't-' + i, price_sale: price, images: [], category: cat || 'Motores y componentes', part_status: 'disponible', stock: 1,
  brand: 'Suzuki', vehicle_compatibility: null, created_at: new Date(Date.UTC(2026, 10, 1 + dias)).toISOString(), oem_number: null, tags: [], vehiculos: v });
const rows = [
  fila(1, 'Motor Suzuki Swift 1.4 K14B', 900000, veh('Swift', 'K14B 1.4'), 1),
  fila(2, 'Motor Suzuki Swift 1.2 K12M', 700000, veh('Swift', 'K12M 1.2'), 2),
  fila(3, 'Motor Suzuki Swift 1.5 M15A', 800000, veh('Swift', 'M15A 1.5'), 3),
  fila(4, 'Foco delantero derecho Suzuki Swift', 60000, veh('Swift', ''), 4, 'Ópticos y focos'),
  fila(5, 'Foco delantero izquierdo Suzuki Celerio', 45000, veh('Celerio', ''), 5, 'Ópticos y focos'),
];
for (let i = 6; i < 66; i++) rows.push(fila(i, 'Perno de rueda Suzuki Alto ' + i, 1000 + i * 100, veh('Alto', ''), i, 'Suspensión y dirección'));
const fallas = []; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLA') + ' ' + m); if (!c) fallas.push(m); };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.route(/\/\.netlify\/functions\/catalogo/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) }));
  await p.route(/supabase\.co|googletagmanager|google-analytics|facebook/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  const ver = async (qs) => {
    await p.goto(BASE + '/catalogo.html' + qs); await p.waitForSelector('.apc-grid .apc-card', { timeout: 8000 });
    return p.evaluate(() => ({ names: [...document.querySelectorAll('.apc-card-name')].map((e) => e.textContent), note: document.querySelector('.apc-note').hidden ? '' : document.querySelector('.apc-note').textContent, url: location.search, orden: document.querySelector('[name=orden]').value }));
  };
  let r = await ver('?q=' + encodeURIComponent('motor swift 1.2'));
  ok(/1\.2/.test(r.names[0]), 'motor swift 1.2 → primero el 1.2: ' + r.names.slice(0, 3).join(' | '));
  ok(/motor 1\.2/.test(r.note), 'aviso de otros motores: ' + r.note);
  ok(!r.names.some((n) => /Perno/.test(n)), '"1.2" ya no calza con piezas sin relación');
  r = await ver('?q=' + encodeURIComponent('foco ciaz'));
  ok(r.names.length >= 2 && r.names.every((n) => /Foco/.test(n)), 'foco ciaz → focos más parecidos: ' + r.names.join(' | '));
  ok(/ciaz/.test(r.note) && /no son necesariamente/.test(r.note), 'aviso "no son necesariamente para": ' + r.note);
  r = await ver('?q=' + encodeURIComponent('foco celerio swift'));
  ok(/calza con todo/.test(r.note), 'mezcla parcial sin palabra ausente también avisa: ' + r.note);
  r = await ver('?q=motor&orden=precio-asc');
  ok(r.orden === 'precio-asc' && /1\.2/.test(r.names[0]) && /1\.4/.test(r.names[r.names.length - 1]), 'orden=precio-asc: ' + r.names.join(' | '));
  r = await ver('?q=motor&orden=nuevos');
  ok(/1\.5/.test(r.names[0]), 'orden=nuevos: ' + r.names[0]);
  r = await ver('?q=motor&orden=inventado');
  ok(r.orden === '' && !/orden=/.test(r.url), 'orden desconocido se ignora');
  r = await ver('?q=perno');
  ok(r.names.length === 48, 'primera página 48: ' + r.names.length);
  await p.click('.apc-more'); await p.waitForTimeout(200);
  ok(/pag=2/.test(await p.evaluate(() => location.search)), 'Ver más deja ?pag=2 en la URL');
  r = await ver('?q=perno&pag=2');
  ok(r.names.length === 60 && /pag=2/.test(r.url), 'abrir ?pag=2 muestra hasta la página 2: ' + r.names.length);
  await p.selectOption('[name=orden]', 'precio-desc'); await p.waitForTimeout(200);
  ok(/orden=precio-desc/.test(await p.evaluate(() => location.search)), 'elegir orden lo deja en la URL');
  ok(!errs.length, 'sin errores JS ' + errs.join(' | '));
  await b.close();
  console.log(fallas.length ? fallas.length + ' FALLAS' : 'TODO OK'); process.exit(fallas.length ? 1 : 0);
})();
