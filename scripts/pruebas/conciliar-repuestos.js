// Pruebas de scripts/conciliar-repuestos.js sin red: node scripts/pruebas/conciliar-repuestos.js
const assert = require('assert');
const { conciliarHtml, precioCL, vendible } = require('../conciliar-repuestos');

const card = (sku, nombre, precio) => `<div class="repuesto-card">
  <div class="rcard-img-wrap"><img src="/x.webp" alt=""></div>
  <div class="rcard-info">
    <h3>${nombre}</h3>
    <p class="rcard-price">${precio}</p>
    <div class="rcard-actions">${sku ? `<a href="#" class="rcard-pay" data-sku="${sku}">Pagar</a>` : ''}<a href="https://wa.me/x" class="rcard-btn">Consultar</a></div>
  </div>
</div>
`;
const ld = (nombres) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'ItemList', numberOfItems: nombres.length,
  itemListElement: nombres.map((n, i) => ({ '@type': 'ListItem', position: i + 1, name: n })) })}</script>`;
const bc = '<script type="application/ld+json">{"@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Inicio"}]}</script>';

const html = `<html><head>${bc}${ld(['Foco derecho', 'Parachoques &amp; soporte', 'Radiador', 'Espejo', 'Motor', 'Consulta'])}</head><body><div class="grid">
${card('A-1', 'Foco derecho', '$57.990')}${card('A-2', 'Parachoques &amp; soporte', '$10.000')}${card('A-3', 'Radiador', '$80.000')}${card('A-4', 'Espejo', '$5.000')}${card('A-5', 'Motor', '$1')}${card(null, 'Consulta', 'Consultar')}</div></body></html>`;

const ok = (o) => ({ is_active: true, deleted_at: null, stock: 1, part_status: 'desmontada', ...o });
const mapa = new Map([
  ['A-1', ok({ sku: 'A-1', price_sale: '50000.00' })],                 // precio cambió
  ['A-2', ok({ sku: 'A-2', price_sale: 10000, stock: 0, part_status: 'vendida' })], // vendida
  ['A-3', ok({ sku: 'A-3', price_sale: 80000 })],                      // igual
  ['A-4', ok({ sku: 'A-4', price_sale: 5000, part_status: 'reservada' })], // reservada
  // A-5 no existe en la base
]);

let n = 0; const t = (nombre, fn) => { fn(); n++; console.log('OK   ', nombre); };
const r = conciliarHtml(html, mapa);

t('precio CL con puntos', () => { assert.strictEqual(precioCL('1078990.00'), '$1.078.990'); assert.strictEqual(precioCL(5000), '$5.000'); });
t('vendible igual que apc-vivo', () => { assert.ok(!vendible(null)); assert.ok(!vendible(ok({ sku: 'QA-1', price_sale: 1 }))); assert.ok(vendible(ok({ sku: 'B', price_sale: 1 }))); });
t('precio actualizado desde la base', () => { assert.ok(r.html.includes('<p class="rcard-price">$50.000</p>')); assert.ok(!r.html.includes('$57.990')); });
t('cuenta solo precios que cambiaron', () => assert.strictEqual(r.precios, 1));
t('quita vendida, reservada e inexistente', () => assert.deepStrictEqual(r.quitadas, ['A-2', 'A-4', 'A-5']));
t('no quedan sus botones de pago', () => { for (const s of ['A-2', 'A-4', 'A-5']) assert.ok(!r.html.includes(`data-sku="${s}"`)); });
t('tarjeta sin SKU intacta', () => { assert.strictEqual(r.sinSku, 1); assert.ok(r.html.includes('<h3>Consulta</h3>')); });
t('quedan 3 tarjetas y el HTML sigue balanceado', () => {
  assert.strictEqual(r.quedan, 3);
  assert.strictEqual((r.html.match(/<div\b/g) || []).length, (r.html.match(/<\/div>/g) || []).length);
});
t('ItemList sin las quitadas, renumerado', () => {
  const j = JSON.parse(r.html.match(/<script type="application\/ld\+json">(\{"@context[\s\S]*?)<\/script>/)[1]);
  assert.deepStrictEqual(j.itemListElement.map((x) => x.name), ['Foco derecho', 'Radiador', 'Consulta']);
  assert.deepStrictEqual(j.itemListElement.map((x) => x.position), [1, 2, 3]);
  assert.strictEqual(j.numberOfItems, 3);
});
t('BreadcrumbList intacto', () => assert.ok(r.html.includes(bc)));
t('sin cambios si todo calza', () => {
  const m2 = new Map([['X', ok({ sku: 'X', price_sale: 1000 })]]);
  const h = `<p>${card('X', 'Pieza', '$1.000')}</p>`;
  const r2 = conciliarHtml(h, m2);
  assert.strictEqual(r2.html, h); assert.strictEqual(r2.precios, 0);
});
console.log(`${n} pruebas OK`);
