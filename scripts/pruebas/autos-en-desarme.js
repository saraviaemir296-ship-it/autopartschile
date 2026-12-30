// Prueba: /vehiculos-en-desarme armado en el servidor (netlify/functions/autos-en-desarme.js). Sin red.
// Cuida: los autos de la base salen escritos en el HTML; los datos se escapan; las tarjetas fijas siguen;
// el JavaScript de la página no las repite; si la base falla se entrega la plantilla y no queda en caché.
const assert = require('assert');
const path = require('path');
const F = path.join(__dirname, '../../netlify/functions/autos-en-desarme.js');
let ok = 0; const t = (c, m) => { assert.ok(c, m); ok++; };
const V = (slug, marca, modelo, x = {}) => ({ id: 1, slug, marca, modelo, motor: '1.5', anio_desde: 2022, anio_hasta: 2022, color: 'Gris', images: ['/img/repuestos/' + slug + '/a-portada.jpg'], fecha_ingreso: '2026-12-28', products: [], ...x });
const ROWS = [V('dfsk-500', 'DFSK', '500'), V('asx', 'Mitsubishi', 'ASX', { products: [{ sku: 'a' }, { sku: 'b' }] }), V('sin-foto', 'Kia', 'Rio', { images: [] }), V('malo', 'X<script>', '"y"', { images: ['https://x.cl/a.jpg'] }), V('foto-mala', 'Z', 'Z', { images: ["/img/a'onerror=1.jpg"] })];
let modo = 'ok';
global.fetch = async () => (modo === 'ok' ? { ok: true, status: 200, json: async () => ROWS, text: async () => '' } : { ok: false, status: 500, text: async () => 'x', json: async () => ({}) });
const nuevo = () => { for (const k of Object.keys(require.cache)) if (k.includes('netlify/functions')) delete require.cache[k]; return require(F); };
(async () => {
  let r = await nuevo().handler();
  t(r.statusCode === 200 && /<h3>DFSK 500 1\.5<\/h3>/.test(r.body) && /href="\/vehiculo\?slug=dfsk-500"/.test(r.body), 'auto de la base escrito en el HTML');
  t(/2 repuestos con precio/.test(r.body) && /Precios por WhatsApp/.test(r.body), 'con y sin precio');
  t(!/slug=sin-foto|slug=foto-mala/.test(r.body), 'sin foto propia o con foto inválida no sale');
  t(/X&lt;script&gt;/.test(r.body) && !/X<script>/.test(r.body), 'los datos se escapan');
  t(/data-servidor="1"/.test(r.body) && !r.body.includes("className+=' dg-cargando'"), 'grilla visible sin JavaScript');
  t(/Suzuki Vitara 1\.6 \(azul\)/.test(r.body) && r.body.indexOf('DFSK 500 1.5') < r.body.indexOf('Suzuki Vitara 1.6 (azul)'), 'las tarjetas fijas siguen, después');
  const ld = [...r.body.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  t(ld.some((x) => x['@type'] === 'ItemList' && x.numberOfItems === 3), 'lista para buscadores');
  t(/getAttribute\('data-servidor'\)\) return/.test(r.body), 'el JavaScript no repite las tarjetas');
  const { dias } = nuevo()._prueba;
  t(dias('2026-12-30', new Date('2026-12-31T02:00:00Z')) === 0 && dias('2026-12-29', new Date('2026-12-30T12:00:00Z')) === 1, 'los días se cuentan en hora de Chile');
  modo = 'falla'; r = await nuevo().handler();
  t(r.statusCode === 200 && r.headers['Cache-Control'] === 'no-store' && !r.headers['Netlify-CDN-Cache-Control'] && r.body.includes("className+=' dg-cargando'") && !/data-servidor="1"/.test(r.body), 'base caída: plantilla original y sin caché');
  console.log('autos-en-desarme: ' + ok + ' comprobaciones OK');
})().catch((e) => { console.error('FALLO', e.message); process.exit(1); });
