// Prueba de fetch-all (SV-0128). Ejecutar: node netlify/functions/lib/fetch-all.test.js
const assert = require('assert');
const { fetchAll, _limpiarCache } = require('./fetch-all');

let llamadas = [];
let modo = 'ok';
global.fetch = async (u) => {
  llamadas.push(u);
  if (modo === 'error') return { ok: false, status: 503, text: async () => 'caido', json: async () => [] };
  const off = Number(/offset=(\d+)/.exec(u)[1]);
  const n = off === 0 ? 1000 : 19; // 1019 filas, como el catálogo real
  return { ok: true, status: 200, json: async () => Array.from({ length: n }, (_, i) => ({ i: off + i })) };
};

const URL = 'https://x.supabase.co/rest/v1/products?select=sku&limit=1000&offset=0';
let fallos = 0;
async function t(nombre, fn) {
  _limpiarCache(); llamadas = []; modo = 'ok';
  try { await fn(); console.log('ok  ', nombre); } catch (e) { fallos++; console.log('FALLA', nombre, '-', e.message); }
}

(async () => {
  await t('pagina de a 1000 hasta traer todo', async () => {
    const r = await fetchAll(URL, {});
    assert.strictEqual(r.length, 1019);
    assert.strictEqual(llamadas.length, 2);
    assert.strictEqual((llamadas[1].match(/offset=/g) || []).length, 1, 'un solo offset por URL');
    assert.ok(/offset=1000$/.test(llamadas[1]));
  });
  await t('quita limit/offset aunque estén al medio de la URL', async () => {
    await fetchAll('https://x.supabase.co/rest/v1/products?limit=50&offset=7&select=sku&order=id.asc', {});
    assert.strictEqual(llamadas[0], 'https://x.supabase.co/rest/v1/products?select=sku&order=id.asc&limit=1000&offset=0');
  });
  await t('segunda llamada dentro del TTL no consulta Supabase', async () => {
    await fetchAll(URL, {});
    const r = await fetchAll(URL, {});
    assert.strictEqual(r.length, 1019);
    assert.strictEqual(llamadas.length, 2);
  });
  await t('dos pedidos simultáneos comparten una sola descarga', async () => {
    const [a, b] = await Promise.all([fetchAll(URL, {}), fetchAll(URL, {})]);
    assert.strictEqual(a.length, 1019); assert.strictEqual(b.length, 1019);
    assert.strictEqual(llamadas.length, 2);
  });
  await t('cada llamada recibe su propio arreglo (modificarlo no toca la caché)', async () => {
    const a = await fetchAll(URL, {});
    a.length = 0;
    const b = await fetchAll(URL, {});
    assert.strictEqual(b.length, 1019);
  });
  await t('ttlMs: 0 desactiva la caché', async () => {
    await fetchAll(URL, {}, { ttlMs: 0 });
    await fetchAll(URL, {}, { ttlMs: 0 });
    assert.strictEqual(llamadas.length, 4);
  });
  await t('TTL vencido vuelve a consultar', async () => {
    await fetchAll(URL, {}, { ttlMs: 1 });
    await new Promise((r) => setTimeout(r, 5));
    await fetchAll(URL, {}, { ttlMs: 1 });
    assert.strictEqual(llamadas.length, 4);
  });
  await t('un error no queda en caché y se propaga', async () => {
    modo = 'error';
    await assert.rejects(fetchAll(URL, {}), /Supabase 503/);
    modo = 'ok';
    const r = await fetchAll(URL, {});
    assert.strictEqual(r.length, 1019);
    assert.strictEqual(llamadas.length, 3);
  });
  await t('URLs distintas no se mezclan', async () => {
    await fetchAll(URL, {});
    await fetchAll(URL.replace('sku', 'slug'), {});
    assert.strictEqual(llamadas.length, 4);
  });
  console.log(fallos ? fallos + ' prueba(s) fallaron' : 'Todo OK (9/9)');
  process.exit(fallos ? 1 : 0);
})();
