// Prueba SV-0349: modelo.js lee la lista Suzuki desde la copia compartida en la caché de Netlify
// y solo cae a Supabase si esa copia falla. Sin red: se reemplaza fetch global.
const assert = require('assert');
let ok = 0;
const fila = (sku, extra = {}) => ({ sku, name: 'Pieza Suzuki ' + sku, slug: sku.toLowerCase(), price_sale: 1000, images: [], part_status: 'desmontada', stock: 1, vehicle_compatibility: { make: 'Suzuki', model: 'Swift' }, ...extra });
const llamadas = [];
function cargar(modo) {
  for (const k of Object.keys(require.cache)) if (k.includes('netlify/functions')) delete require.cache[k];
  llamadas.length = 0;
  global.fetch = async (url) => {
    llamadas.push(String(url));
    if (String(url).includes('/.netlify/functions/productos-suzuki')) {
      if (modo === 'compartida') return { ok: true, status: 200, json: async () => [fila('A-1'), fila('A-2', { part_status: 'vendida' }), fila('QA-9')] };
      return { ok: false, status: 502, json: async () => ({}) };
    }
    if (String(url).includes('supabase.co/rest/v1/products')) {
      if (modo === 'todo-falla') return { ok: false, status: 500, text: async () => 'x', json: async () => ({}) };
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => [fila('S-1')], text: async () => JSON.stringify([fila('S-1')]) };
    }
    throw new Error('url inesperada ' + url);
  };
  return require('../../netlify/functions/modelo.js');
}
(async () => {
  // 1) copia compartida OK: no se consulta Supabase y se filtran vendidas y QA
  let m = cargar('compartida');
  let r = await m.repuestosSuzuki();
  assert.deepStrictEqual(r.map((p) => p.sku), ['A-1']); ok++;
  assert.ok(!llamadas.some((u) => u.includes('supabase.co')), 'no debe tocar Supabase'); ok++;
  // 2) segunda llamada en la misma instancia: usa la memoria, no vuelve a pedir
  const antes = llamadas.length; await m.repuestosSuzuki();
  assert.strictEqual(llamadas.length, antes, 'segunda llamada desde memoria'); ok++;
  // 3) copia compartida falla: cae a Supabase con la misma consulta de siempre
  m = cargar('falla-compartida');
  r = await m.repuestosSuzuki();
  assert.deepStrictEqual(r.map((p) => p.sku), ['S-1']); ok++;
  const q = require('../../netlify/functions/productos-suzuki.js').Q;
  assert.ok(llamadas.some((u) => u.includes(q)), 'fallback usa la consulta de productos-suzuki'); ok++;
  assert.ok(q.includes('or=(vehicle_compatibility->>make.ilike.suzuki,name.ilike.*suzuki*)') && q.includes('is_active=eq.true') && q.includes('deleted_at=is.null') && q.includes('price_sale=gt.0'), 'misma consulta que antes'); ok++;
  // 4) todo falla: lista vacía, la página no se cae
  m = cargar('todo-falla');
  r = await m.repuestosSuzuki();
  assert.deepStrictEqual(r, []); ok++;
  // 5) la función productos-suzuki responde JSON con caché durable
  cargar('falla-compartida');
  const h = await require('../../netlify/functions/productos-suzuki.js').handler();
  assert.strictEqual(h.statusCode, 200); ok++;
  assert.ok(/durable/.test(h.headers['Netlify-CDN-Cache-Control'])); ok++;
  assert.ok(Array.isArray(JSON.parse(h.body))); ok++;
  console.log('productos-suzuki: ' + ok + '/10 OK');
})().catch((e) => { console.error('FALLO', e.message); process.exit(1); });
