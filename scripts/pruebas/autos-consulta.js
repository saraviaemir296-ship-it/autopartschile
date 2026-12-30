// Prueba: autos en desarme sin precio publicado (lib/autos-consulta.js) en ficha, marca, modelo, sitemap, llms.txt y llms-full.txt.
// Sin red: se reemplaza fetch con una base mínima. Lo que cuida:
//   - la lista para consultar NUNCA lleva precio ni ofrece piezas vendidas, reservadas o no disponibles;
//   - un auto sin precio con suficientes piezas se indexa y entra al sitemap; uno vacío sigue fuera;
//   - si la base falla, llms.txt entrega el archivo fijo y nada queda guardado en la caché larga.
const assert = require('assert');
const path = require('path');
const FN = path.join(__dirname, '../../netlify/functions');
let ok = 0;
const t = (c, m) => { assert.ok(c, m); ok++; };

const V = (id, marca, modelo, x = {}) => ({ id, slug: 'desarme-' + (marca + '-' + modelo).toLowerCase().replace(/[^a-z0-9]+/g, '-'), marca, modelo, motor: '1.5', transmision: 'Mecánica', anio_desde: 2022, anio_hasta: 2022, color: 'Gris', images: ['https://desarmaduriasaravia.cl/img/repuestos/x/a.jpg'], en_desarme: true, is_active: true, descripcion: 'Auto en desarme.', updated_at: '2026-12-28T00:00:00Z', ...x });
const VEHS = [V(54, 'DFSK', '500'), V(34, 'Suzuki', 'S-Cross', { motor: '1.6 M16A', anio_desde: 2017, anio_hasta: 2021 }), V(23, 'Suzuki', 'SX4', { motor: 'M16A 1.6' }), V(90, 'Audi', 'A4', {}), V(91, 'Kia', 'Rio', { en_desarme: false })];
const PRODS = [];
let n = 0;
const P = (vehiculo_id, name, x = {}) => { n++; PRODS.push({ id: n, sku: 'T-' + n, name, slug: 'p-' + n, vehiculo_id, category: 'Carrocería', price_sale: 777777, stock: 1, is_active: false, deleted_at: null, images: [], part_status: 'en_vehiculo', part_catalog: null, vehicle_compatibility: {}, updated_at: '2026-12-28T00:00:00Z', oem_number: null, warranty: '', lado: null, ...x }); };
// DFSK: 35 del catálogo, sin precio; una vendida y una reservada no se ofrecen; una repetida sale una vez.
for (let i = 0; i < 35; i++) P(54, 'Pieza' + i + ' DFSK 500', { price_sale: 0, part_catalog: { pieza: 'Pieza de prueba ' + i, sistema: i < 20 ? 'Motor' : 'Frenos', orden: i + 1 } });
P(54, 'x', { part_status: 'vendida', part_catalog: { pieza: 'Turbo vendido', sistema: 'Motor', orden: 1 } });
P(54, 'x', { part_status: 'reservada', part_catalog: { pieza: 'Capot reservado', sistema: 'Motor', orden: 1 } });
P(54, 'x', { part_catalog: { pieza: 'Pieza de prueba 0', sistema: 'Motor', orden: 90 } });
// S-Cross 34: precios ocultos y sin catálogo; el nombre se corta antes de la marca.
for (let i = 0; i < 40; i++) P(34, 'Repuesto oculto ' + i + ' Suzuki S-Cross 1.6 M16A 2017-2021');
// SX4 con precio publicado.
P(23, 'Alternador Suzuki SX4', { is_active: true, price_sale: 99990, vehicle_compatibility: { make: 'Suzuki', model: 'SX4' } });
// Audi en desarme con 3 piezas: muy poco, sigue sin indexar.
for (let i = 0; i < 3; i++) P(90, 'Cosa ' + i + ' Audi A4');

let modo = 'ok';
global.fetch = async (url) => {
  const u = decodeURIComponent(String(url));
  const r = (rows) => ({ ok: true, status: 200, json: async () => rows, text: async () => JSON.stringify(rows) });
  if (u.includes('/.netlify/functions/productos-suzuki')) return { ok: false, status: 502, json: async () => ({}) };
  if (!u.includes('supabase.co/rest/v1/')) throw new Error('url inesperada ' + u);
  if (modo === 'falla') return { ok: false, status: 500, text: async () => 'x', json: async () => ({}) };
  const tabla = u.match(/rest\/v1\/(\w+)/)[1];
  let rows = tabla === 'vehiculos' ? VEHS : PRODS;
  const ids = u.match(/(?:vehiculo_id|[?&]id)=in\.\(([\d,]+)\)/);
  if (tabla === 'products') {
    if (/is_active=eq\.true/.test(u)) rows = rows.filter((p) => p.is_active);
    if (/price_sale=gt\.0/.test(u)) rows = rows.filter((p) => p.price_sale > 0);
    if (ids) rows = rows.filter((p) => ids[1].split(',').map(Number).includes(p.vehiculo_id));
    if (/make=ilike\.dfsk|make=ilike\.audi/i.test(u)) rows = [];
  } else {
    if (/is_active=eq\.true/.test(u)) rows = rows.filter((v) => v.is_active);
    const s = u.match(/slug=eq\.([a-z0-9-]+)/); if (s) rows = rows.filter((v) => v.slug === s[1]);
    const m = u.match(/marca=ilike\.([^&]+)/); if (m) rows = rows.filter((v) => v.marca.toLowerCase() === m[1].toLowerCase());
    const md = u.match(/modelo=ilike\.([^&]+)/); if (md) rows = rows.filter((v) => v.modelo.toLowerCase() === md[1].toLowerCase());
    const or = u.match(/or=\(modelo\.ilike\.\*([^*]+)\*/); if (or) rows = rows.filter((v) => v.modelo.toLowerCase().includes(or[1].toLowerCase()));
  }
  const off = Number((u.match(/offset=(\d+)/) || [])[1] || 0);
  return r(rows.slice(off, off + 1000));
};
const nuevo = (f) => { for (const k of Object.keys(require.cache)) if (k.includes('netlify/functions')) delete require.cache[k]; return require(path.join(FN, f)); };
const sinPrecioFalso = (s, donde) => t(!/777\.777/.test(s), donde + ' no muestra el precio oculto');

(async () => {
  const q = (slug) => ({ queryStringParameters: { slug }, path: '/vehiculo' });
  // 1) ficha de auto sin precio
  let r = await nuevo('vehiculo.js').handler(q('desarme-dfsk-500'));
  t(r.statusCode === 200 && /content="index,follow"/.test(r.body), 'la ficha sin precio se indexa');
  t(/Pieza de prueba 7/.test(r.body) && /id="veh-consulta"/.test(r.body), 'lista las piezas para consultar');
  t(!/Turbo vendido|Capot reservado/.test(r.body), 'no ofrece vendidas ni reservadas');
  t(r.body.split('Pieza de prueba 0,').length === 2, 'no repite piezas');
  t(!/\b0 repuestos|con precio, desde|con precio \|/.test(r.body.replace(/<script[\s\S]*?<\/script>/g, '')), 'no dice "0 repuestos con precio"');
  t(/FAQPage/.test(r.body) && !/garant[ií]a/i.test(r.body.match(/<section class="page-content" id="veh-consulta"[\s\S]*?<\/section>/)[0]), 'preguntas frecuentes sin la palabra garantía');
  const lds = [...r.body.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  t(lds.length > 0, 'datos estructurados válidos');
  // 2) S-Cross con precios ocultos: nombres sí, precios no
  r = await nuevo('vehiculo.js').handler(q('desarme-suzuki-s-cross'));
  t(/Repuesto oculto 5/.test(r.body), 'S-Cross lista piezas'); sinPrecioFalso(r.body, 'ficha S-Cross');
  // 3) auto con muy pocas piezas: noindex
  r = await nuevo('vehiculo.js').handler(q('desarme-audi-a4'));
  t(/noindex,follow/.test(r.body) && !/id="veh-consulta"/.test(r.body), 'auto casi vacío sigue sin indexar');
  // 4) auto con precios: igual que antes
  r = await nuevo('vehiculo.js').handler(q('desarme-suzuki-sx4'));
  t(/\$99\.990/.test(r.body) && /content="index,follow"/.test(r.body), 'auto con precio sin cambios');
  // 5) marca y modelo
  const marca = nuevo('marca.js');
  r = await marca.handler({ path: '/repuestos/dfsk/500' });
  t(r.statusCode === 200 && /35 piezas para consultar/.test(r.body) && /Pieza de prueba 9/.test(r.body), 'página DFSK 500');
  r = await marca.handler({ path: '/repuestos' });
  t(/Autos en desarme ahora/.test(r.body) && /no sabe si lo tenemos/.test(r.body) && /DFSK/.test(r.body), 'índice /repuestos');
  r = await nuevo('modelo.js').handler({ path: '/suzuki/s-cross' });
  t(/40 piezas para consultar/.test(r.body), 'página S-Cross'); sinPrecioFalso(r.body, 'página S-Cross');
  // 6) sitemap
  r = await nuevo('sitemap-repuestos.js').handler();
  t(/desarme-dfsk-500/.test(r.body) && /desarme-suzuki-s-cross/.test(r.body) && !/desarme-audi-a4/.test(r.body) && !/kia-rio/.test(r.body), 'sitemap con los autos correctos');
  // 7) llms-full
  r = await nuevo('llms-full.js').handler();
  t(/consultar por WhatsApp/.test(r.body) && /- Motor: Pieza de prueba 0, Pieza de prueba 1/.test(r.body) && /Repuesto oculto 3/.test(r.body), 'llms-full con autos sin precio');
  sinPrecioFalso(r.body, 'llms-full'); t(!/Turbo vendido/.test(r.body), 'llms-full sin vendidas');
  // 8) llms.txt en vivo
  r = await nuevo('llms.js').handler();
  t(/## Hoy en el desarme/.test(r.body) && /DFSK 500 1\.5 2022/.test(r.body) && /# Desarmaduría Saravia/.test(r.body) && !/hoy:inicio/.test(r.body), 'llms.txt en vivo');
  t(/1 repuesto con precio desde \$99\.990/.test(r.body), 'llms.txt con precio real'); sinPrecioFalso(r.body, 'llms.txt');
  // 9) IndexNow avisa los autos en desarme
  const env = []; const f0 = global.fetch;
  global.fetch = async (u, o) => { if (String(u).includes('indexnow.org')) { env.push(...JSON.parse(o.body).urlList); return { status: 200 }; } return f0(u, o); };
  await nuevo('indexnow-diario.js').handler(); global.fetch = f0;
  t(env.some((u) => u.includes('desarme-dfsk-500')), 'IndexNow incluye el DFSK');
  // 10) base caída
  modo = 'falla';
  r = await nuevo('llms.js').handler();
  t(r.statusCode === 200 && /Datos del negocio/.test(r.body) && r.headers['Cache-Control'] === 'no-store' && !/hoy:inicio/.test(r.body), 'llms.txt sobrevive a la base caída');
  console.log('autos-consulta: ' + ok + ' comprobaciones OK');
})().catch((e) => { console.error('FALLO', e.message); process.exit(1); });
