// SV-0132 (etapa 1 del generador desde la base): concilia las páginas fijas repuestos-*.html de dist/
// contra Supabase en cada build, para que lo que lee Google sea lo mismo que ve el cliente.
//   - precio visible de cada tarjeta = price_sale de la base (el precio lo fija Emir en la base; aquí solo se copia);
//   - tarjetas de piezas no vendibles (vendida, reservada, inactiva, borrada, sin stock o inexistente) se quitan,
//     junto con su entrada en el ItemList del JSON-LD;
//   - si la base no responde, o devuelve muy pocas piezas, el build falla y Netlify mantiene el deploy anterior.
// js/apc-vivo.js sigue corrigiendo en el navegador lo que cambie entre un build y otro.
const fs = require('fs');
const path = require('path');

const RE_PAGINA = /^repuestos-.*\.html$/;
// Igual que vendible() de js/apc-vivo.js: si cambia una, cambia la otra.
function vendible(p) {
  return !!p && p.is_active === true && !p.deleted_at && Number(p.price_sale) > 0 && Number(p.stock) > 0 &&
    !/vendid|no_disponible|reservad/i.test(p.part_status || '') && !/^QA-/.test(p.sku || '');
}
const precioCL = (n) => '$' + String(Math.round(Number(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const textoPlano = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

// Devuelve [inicio, fin) del <div ...> que abre en `ini`, contando divs anidados.
function bloqueDiv(html, ini) {
  const re = /<div\b|<\/div>/gi;
  re.lastIndex = ini;
  let prof = 0, m;
  while ((m = re.exec(html))) {
    prof += m[0][1] === '/' ? -1 : 1;
    if (prof === 0) return [ini, m.index + m[0].length];
  }
  return null;
}

function tarjetas(html) {
  const out = [], re = /<div class="repuesto-card\b[^"]*"/g;
  let m;
  while ((m = re.exec(html))) {
    const b = bloqueDiv(html, m.index);
    if (!b) throw new Error('tarjeta sin cierre en la posición ' + m.index);
    const t = html.slice(b[0], b[1]);
    const sku = (t.match(/data-sku="([^"]+)"/) || [])[1] || null;
    const h3 = (t.match(/<h3[^>]*>([\s\S]*?)<\/h3>/) || [])[1];
    out.push({ ini: b[0], fin: b[1], sku, nombre: h3 ? textoPlano(h3) : null });
    re.lastIndex = b[1];
  }
  return out;
}

// Función pura: html + mapa sku->producto (los ausentes se tratan como inexistentes).
function conciliarHtml(html, mapa) {
  const r = { quitadas: [], precios: 0, sinSku: 0, quedan: 0 };
  const lista = tarjetas(html);
  const quitarNombres = [];
  let out = html;
  for (const c of lista.slice().reverse()) { // de atrás hacia adelante para no mover posiciones
    if (!c.sku) { r.sinSku++; r.quedan++; continue; }
    const p = mapa.get(c.sku);
    if (!vendible(p)) {
      let fin = c.fin;
      while (out[fin] === '\n' || out[fin] === '\r') fin++;
      out = out.slice(0, c.ini) + out.slice(fin);
      r.quitadas.push(c.sku);
      if (c.nombre) quitarNombres.push(c.nombre);
      continue;
    }
    r.quedan++;
    const t = out.slice(c.ini, c.fin), nuevo = precioCL(p.price_sale);
    const t2 = t.replace(/(<p class="rcard-price"[^>]*>)([^<]*)(<\/p>)/, (all, a, viejo, z) => {
      if (viejo.trim() !== nuevo) r.precios++;
      return a + nuevo + z;
    });
    if (t2 !== t) out = out.slice(0, c.ini) + t2 + out.slice(c.fin);
  }
  if (quitarNombres.length) {
    out = out.replace(/(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/g, (all, a, js, z) => {
      let d;
      try { d = JSON.parse(js); } catch (e) { return all; }
      if (!d || d['@type'] !== 'ItemList' || !Array.isArray(d.itemListElement)) return all;
      const pend = quitarNombres.slice();
      d.itemListElement = d.itemListElement.filter((it) => {
        const i = pend.indexOf(textoPlano(String(it && it.name || '')));
        if (i < 0) return true;
        pend.splice(i, 1);
        return false;
      });
      d.itemListElement.forEach((it, i) => { if (it && typeof it === 'object') it.position = i + 1; });
      if ('numberOfItems' in d) d.numberOfItems = d.itemListElement.length;
      return a + JSON.stringify(d) + z;
    });
  }
  r.quitadas.reverse();
  return { html: out, ...r };
}

function configBase(root) {
  let url = process.env.SUPABASE_URL, key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    const t = fs.readFileSync(path.join(root, 'js', 'apc-vivo.js'), 'utf8');
    url = url || (t.match(/var URL_ = '([^']+)'/) || [])[1];
    key = key || (t.match(/var KEY = '([^']+)'/) || [])[1];
  }
  if (!url || !key) throw new Error('no encontré la URL o la clave pública de Supabase (js/apc-vivo.js)');
  return { url, key };
}

async function obtenerProductos(skus, { url, key }) {
  const mapa = new Map(), lotes = [];
  for (let i = 0; i < skus.length; i += 80) lotes.push(skus.slice(i, i + 80));
  for (const lote of lotes) {
    const filtro = 'in.(' + lote.map((s) => '"' + s.replace(/"/g, '') + '"').join(',') + ')';
    const q = `${url}/rest/v1/products?select=sku,price_sale,stock,is_active,deleted_at,part_status&sku=${encodeURIComponent(filtro)}`;
    const res = await fetch(q, { headers: { apikey: key, Authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`Supabase respondió ${res.status} al pedir productos`);
    for (const p of await res.json()) mapa.set(p.sku, p);
  }
  return mapa;
}

async function conciliarDist(dist, root, log = console.log) {
  const paginas = fs.readdirSync(dist).filter((f) => RE_PAGINA.test(f));
  const htmls = new Map(paginas.map((f) => [f, fs.readFileSync(path.join(dist, f), 'utf8')]));
  const skus = [...new Set([...htmls.values()].flatMap((h) => tarjetas(h).map((c) => c.sku).filter(Boolean)))];
  const errores = [];
  if (!skus.length) return { errores, resumen: 'sin tarjetas con SKU' };
  const mapa = await obtenerProductos(skus, configBase(root));
  // Si la base devuelve menos de la mitad de los SKU, algo anda mal (consulta, permisos): no se publica.
  if (mapa.size < skus.length / 2) {
    errores.push(`conciliación: la base devolvió ${mapa.size} de ${skus.length} SKU de las páginas de repuestos; no se publica`);
    return { errores, resumen: '' };
  }
  let quitadas = 0, precios = 0, vacias = [];
  for (const [f, h] of htmls) {
    const r = conciliarHtml(h, mapa);
    if (r.html !== h) fs.writeFileSync(path.join(dist, f), r.html);
    quitadas += r.quitadas.length; precios += r.precios;
    if (r.quitadas.length && r.quedan === 0) vacias.push(f);
  }
  const resumen = `${paginas.length} páginas, ${skus.length} SKU: ${precios} precios actualizados desde la base, ${quitadas} tarjetas no vendibles quitadas` +
    (vacias.length ? `; sin piezas a la venta: ${vacias.join(', ')}` : '');
  log('conciliar-repuestos: ' + resumen);
  return { errores, resumen };
}

module.exports = { conciliarHtml, conciliarDist, vendible, precioCL, tarjetas };
