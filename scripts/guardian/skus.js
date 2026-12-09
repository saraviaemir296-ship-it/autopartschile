// Guardián de integridad del catálogo estático.
// Revisa que CADA referencia a un repuesto en las páginas fijas repuestos-*.html exista en la base:
//  - data-sku="..."  (botones de pago / tarjetas)
//  - /repuesto/<slug> (enlaces a la ficha)
// Si una página publica un SKU o slug que no está en products, sale con código 1.
// Así no vuelve a pasar lo del Dzire 2013 (67 SKU inventados que no existían en la base).
//
// Solo lectura: usa la clave anon (pública) y nunca escribe. Pensado para el job horario del guardián.
// Env: SUPABASE_URL (opcional), SUPABASE_ANON_KEY (opcional; si falta, se lee de js/apc-store.js).

const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const URL = process.env.SUPABASE_URL || 'https://zlyforhywunqhitrdreo.supabase.co';
let KEY = process.env.SUPABASE_ANON_KEY || '';
if (!KEY) { const m = fs.readFileSync(path.join(ROOT, 'js/apc-store.js'), 'utf8').match(/eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+/); KEY = m ? m[0] : ''; }

function refsDeHtml() {
  const skus = new Set(), slugs = new Set();
  for (const f of fs.readdirSync(ROOT).filter((f) => /^repuestos-.*\.html$/.test(f))) {
    const t = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of t.matchAll(/data-sku="([^"]+)"/g)) skus.add(m[1]);
    for (const m of t.matchAll(/\/repuesto\/([a-z0-9][a-z0-9-]+)/g)) slugs.add(m[1]);
  }
  return { skus: [...skus], slugs: [...slugs] };
}

async function todosLos(col) {
  const out = new Set();
  for (let off = 0; off < 8000; off += 1000) {
    const r = await fetch(`${URL}/rest/v1/products?select=${col}&offset=${off}&limit=1000`, { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } });
    if (!r.ok) throw new Error('Supabase ' + r.status);
    const rows = await r.json();
    rows.forEach((p) => p[col] && out.add(p[col]));
    if (rows.length < 1000) break;
  }
  return out;
}

(async () => {
  if (!KEY) { console.error('FALLA: no hay clave anon para consultar la base'); process.exit(1); }
  const { skus, slugs } = refsDeHtml();
  const [baseSku, baseSlug] = await Promise.all([todosLos('sku'), todosLos('slug')]);
  const skuNo = skus.filter((s) => !baseSku.has(s));
  const slugNo = slugs.filter((s) => !baseSlug.has(s));
  console.log(`Revisadas ${skus.length} referencias data-sku y ${slugs.length} slugs /repuesto/ en páginas fijas.`);
  if (skuNo.length || slugNo.length) {
    if (skuNo.length) console.error('SKU publicados que NO existen en la base:\n- ' + skuNo.join('\n- '));
    if (slugNo.length) console.error('slugs /repuesto/ que NO existen en la base:\n- ' + slugNo.join('\n- '));
    process.exit(1);
  }
  console.log('OK: todas las referencias existen en la base.');
})().catch((e) => { console.error('FALLA guardián SKU:', e.message); process.exit(1); });
