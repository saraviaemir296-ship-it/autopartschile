/**
 * /vehiculos-en-desarme con las tarjetas de los autos del patio ya escritas en el HTML.
 * Redirect en netlify.toml: /vehiculos-en-desarme -> /.netlify/functions/autos-en-desarme (force).
 *
 * Por qué: las tarjetas de los autos de la base se armaban en el navegador. Los rastreadores de IA
 * (GPTBot, ClaudeBot, PerplexityBot) no ejecutan JavaScript y no veían los últimos ingresos.
 * La plantilla es vehiculos-en-desarme.html (tarjetas fijas incluidas). Si la base falla se entrega tal cual:
 * el JavaScript de la página la completa como antes.
 * Mismos criterios que el JavaScript de la página: "en desarme", con fecha de ingreso y foto propia.
 */
const fs = require('fs');
const path = require('path');
const { fetchAll } = require('./lib/fetch-all');

const SUPABASE_URL = 'https://zlyforhywunqhitrdreo.supabase.co';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpseWZvcmh5d3VucWhpdHJkcmVvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE4MDMyNzUsImV4cCI6MjA5NzM3OTI3NX0.jQs_DTUWevii5dxjFSHVcRGrtT0XnKfoLkkxB9BuJAw';
const H = { apikey: KEY, Authorization: 'Bearer ' + KEY };
const SITE = 'https://desarmaduriasaravia.cl';
const DIAS_NUEVO = 14;
const GRILLA = '<div class="desarmes-grid" id="desarmesGrid">';
const OCULTA = "<script>document.getElementById('desarmesGrid').className+=' dg-cargando';</script>";

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const imgOk = (u) => typeof u === 'string' && (/^https:\/\//.test(u) || /^\/[^/]/.test(u)) && !/["'<>\s]/.test(u) && !/favicon|placeholder|logo/i.test(u);
const carpeta = (u) => { const m = /\/img\/repuestos\/([^/?#]+)\//.exec(u || ''); return m ? m[1] : ''; };

let TPL = null;
function plantilla() {
  if (TPL) return TPL;
  for (const c of [path.join(__dirname, 'vehiculos-en-desarme.html'), path.join(process.cwd(), 'vehiculos-en-desarme.html'), path.join(__dirname, '..', '..', 'vehiculos-en-desarme.html')]) {
    try { TPL = fs.readFileSync(c, 'utf8'); return TPL; } catch (e) { /* siguiente */ }
  }
  return null;
}

// Días desde el ingreso, contados en la fecha de Chile.
function dias(iso, hoy) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  if (!m) return 9999;
  const h = (hoy || new Date()).toLocaleDateString('en-CA', { timeZone: 'America/Santiago' }).split('-').map(Number);
  return Math.round((Date.UTC(h[0], h[1] - 1, h[2]) - Date.UTC(+m[1], +m[2] - 1, +m[3])) / 86400000);
}

function filtrar(rows) {
  const vistos = new Set();
  return (Array.isArray(rows) ? rows : []).filter((v) => {
    if (!v || typeof v.slug !== 'string' || !/^[a-z0-9-]{3,200}$/.test(v.slug) || vistos.has(v.slug)) return false;
    if (!Array.isArray(v.images) || !imgOk(v.images[0])) return false;
    vistos.add(v.slug);
    return true;
  });
}
const titulo = (v) => [v.marca, v.modelo, v.motor].filter(Boolean).join(' ');
const anios = (v) => (!v.anio_desde ? '' : !v.anio_hasta || v.anio_hasta === v.anio_desde ? String(v.anio_desde) : v.anio_desde + '–' + v.anio_hasta);

function tarjeta(v, primera) {
  const t = titulo(v);
  const href = '/vehiculo?slug=' + v.slug;
  const orig = v.images[0];
  const n = Array.isArray(v.products) ? v.products.length : 0;
  const d = dias(v.fecha_ingreso);
  const mt = /^((?:https:\/\/(?:www\.)?(?:desarmaduriasaravia|autopartschile)\.cl)?\/img\/.+)\.(?:jpe?g|png)(?:\?.*)?$/i.exec(orig);
  const nitida = mt && /-portada\.|\/real\//.test(orig);
  const src = mt ? `src="${esc(mt[1])}-t.webp" onerror="this.onerror=null;this.removeAttribute('srcset');this.src='${esc(orig)}'"` : `src="${esc(orig)}"`;
  const set = nitida ? ` srcset="${esc(mt[1])}-t.webp 480w, ${esc(mt[1])}-m.webp 1000w" sizes="(max-width:600px) 50vw, 300px"` : '';
  const nuevo = d <= DIAS_NUEVO ? `<span class="dcard-new">Recién llegado · ${d <= 0 ? 'ingresó hoy' : d === 1 ? 'ingresó ayer' : 'hace ' + d + ' días'}</span>\n` : '';
  const piezas = n > 0 ? n + (n === 1 ? ' repuesto con precio' : ' repuestos con precio') : 'Precios por WhatsApp';
  const ver = n > 1 ? `Ver sus ${n} repuestos` : n === 1 ? 'Ver su repuesto' : 'Ver ficha y piezas para consultar';
  const wa = 'https://wa.me/56953817335?text=' + encodeURIComponent('Hola, me interesa el desarme de ' + t + '. ¿Qué piezas tienen disponibles?');
  return `<div class="desarme-card" data-slug="${esc(v.slug)}">
<a class="dcard-img-wrap${nitida ? '' : ' is-plantilla'}" href="${esc(href)}"><img ${src}${set} alt="${esc(t)} en desarme" loading="${primera ? 'eager' : 'lazy'}" width="320" height="330" decoding="async"></a>
<div class="dcard-info">
${nuevo}<h3>${esc(t)}</h3>
<span class="dcard-year">${esc([anios(v), v.color, piezas].filter(Boolean).join(' · '))}</span>
<a href="${esc(wa)}" class="dcard-btn" target="_blank" rel="noopener"><svg class="i" aria-hidden="true"><use href="/img/i.svg#wa"/></svg> Consultar piezas</a>
<a href="${esc(href)}" class="dcard-btn2">${esc(ver)} &rarr;</a>
</div>
</div>
`;
}

// Lista para buscadores: solo nombre y enlace. Sin precio ni stock.
const listaLd = (vs) => '<script type="application/ld+json">' + JSON.stringify({
  '@context': 'https://schema.org', '@type': 'ItemList', name: 'Autos en desarme en Desarmaduría Saravia', numberOfItems: vs.length,
  itemListElement: vs.map((v, i) => ({ '@type': 'ListItem', position: i + 1, name: [titulo(v), anios(v)].filter(Boolean).join(' ') + ' en desarme', url: SITE + '/vehiculo?slug=' + v.slug })),
}).replace(/</g, '\\u003c') + '</script>';

function armar(tpl, vs) {
  if (!vs.length || !tpl.includes(GRILLA)) return null;
  const dup = new Set();
  vs.forEach((v) => v.images.forEach((u) => { const c = carpeta(u); if (c) dup.add(c); }));
  // Tarjeta fija con la misma carpeta de fotos que un auto de la base: se quita (duplicado), igual que en el navegador.
  let h = tpl.replace(/\n<div class="desarme-card">[\s\S]*?<\/div>\n<\/div>\n/g, (c) => { const k = carpeta((/<img[^>]*src="([^"]+)"/.exec(c) || [])[1]); return k && dup.has(k) ? '\n' : c; });
  h = h.replace(OCULTA, '');
  h = h.replace(GRILLA, () => GRILLA.replace('>', ' data-servidor="1">') + '\n' + vs.map((v, i) => tarjeta(v, i < 2)).join('\n'));
  return h.replace('</head>', () => listaLd(vs) + '\n</head>');
}

exports.handler = async () => {
  const tpl = plantilla();
  const headers = { 'Content-Type': 'text/html; charset=utf-8' };
  if (!tpl) return { statusCode: 302, headers: { Location: '/repuestos', 'Cache-Control': 'no-store' }, body: '' };
  try {
    const rows = await fetchAll(SUPABASE_URL + '/rest/v1/vehiculos?select=id,slug,marca,modelo,motor,anio_desde,anio_hasta,color,transmision,images,fecha_ingreso,products(sku)&is_active=eq.true&en_desarme=eq.true&fecha_ingreso=not.is.null&products.is_active=eq.true&products.price_sale=gt.0&products.part_status=not.in.(vendida,no_disponible)&order=fecha_ingreso.desc,id.desc', H);
    const body = armar(tpl, filtrar(rows));
    if (!body) throw new Error('sin autos o plantilla sin grilla');
    return { statusCode: 200, headers: { ...headers, 'Cache-Control': 'public, max-age=0, must-revalidate', 'Netlify-CDN-Cache-Control': 'public, durable, s-maxage=600, stale-while-revalidate=3600' }, body };
  } catch (e) {
    console.error('autos-en-desarme', e.message);
    return { statusCode: 200, headers: { ...headers, 'Cache-Control': 'no-store' }, body: tpl };
  }
};
exports._prueba = { dias, filtrar, tarjeta, armar };
