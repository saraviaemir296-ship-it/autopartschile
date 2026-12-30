/**
 * Ficha de vehículo en desarme con contenido renderizado en el servidor: /vehiculo?slug=<slug>
 * Netlify redirect: /vehiculo -> /.netlify/functions/vehiculo
 *
 * Antes la página llegaba vacía ("Cargando vehículo...") y se armaba en el navegador:
 * Google la ve después, pero los rastreadores de IA (GPTBot, ClaudeBot, PerplexityBot) no ejecutan
 * JavaScript y veían una página sin contenido. Ahora se sirve vehiculo.html con título, descripción,
 * datos estructurados y la lista de repuestos ya escritos. El JavaScript de la página sigue
 * funcionando igual y reemplaza ese bloque por la versión interactiva.
 */
const { marcarFallo, envolver } = require('./lib/sin-cache-si-falla');
const fs = require('fs');
const path = require('path');
const { MIN_CONSULTA, NOTA, contar, piezasPorConsultar, htmlGrupos } = require('./lib/autos-consulta');

const SUPABASE_URL = 'https://zlyforhywunqhitrdreo.supabase.co';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpseWZvcmh5d3VucWhpdHJkcmVvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE4MDMyNzUsImV4cCI6MjA5NzM3OTI3NX0.jQs_DTUWevii5dxjFSHVcRGrtT0XnKfoLkkxB9BuJAw';
const SITE = 'https://desarmaduriasaravia.cl';
const H = { apikey: KEY, Authorization: 'Bearer ' + KEY };

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clp = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('es-CL');
const abs = (u) => (/^https?:\/\//.test(u) ? u : SITE + (u.startsWith('/') ? '' : '/') + u);

// Foto liviana: /img/x.jpg -> /img/x-t.webp (480px) o -m.webp (1000px), creadas con scripts/miniaturas.py.
// Si la miniatura no existe, onerror vuelve a la foto original.
const mini = (u, s) => { const m = String(u || '').match(/^((?:https:\/\/desarmaduriasaravia\.cl)?\/img\/.+)\.(?:jpe?g|png)(?:\?.*)?$/i); return m ? `${m[1]}-${s}.webp` : u; };
const imgAttrs = (u, s) => { const w = mini(u, s); return w === u ? `src="${esc(u)}"` : `src="${esc(w)}" onerror="this.onerror=null;this.src='${esc(u)}'"`; };
const realImgs = (a) => (Array.isArray(a) ? a : []).filter((u) => typeof u === 'string' && u && !/favicon|placeholder|logo/i.test(u)).map(abs);

let TEMPLATE = null;
function template() {
  if (TEMPLATE) return TEMPLATE;
  const candidates = [path.join(__dirname, 'vehiculo.html'), path.join(process.cwd(), 'vehiculo.html'), path.join(__dirname, '..', '..', 'vehiculo.html')];
  for (const c of candidates) {
    try { TEMPLATE = fs.readFileSync(c, 'utf8'); return TEMPLATE; } catch (e) { /* siguiente */ }
  }
  return null;
}

async function api(p) {
  try {
    const r = await fetch(SUPABASE_URL + '/rest/v1/' + p, { headers: H });
    if (!r.ok) { marcarFallo(); return []; }
    return r.json();
  } catch (e) {
    console.error('vehiculo api', e);
    marcarFallo();
    return [];
  }
}

exports.handler = async (event) => {
  const tpl = template();
  const html = { 'Content-Type': 'text/html; charset=utf-8' };
  if (!tpl) return { statusCode: 302, headers: { Location: '/vehiculos-en-desarme' }, body: '' };
  const slug = (event.queryStringParameters && event.queryStringParameters.slug) || '';
  // Sin slug no hay ficha: se envía al listado de autos en desarme (antes respondía 200 indexable con la plantilla vacía, SV-0187).
  if (!slug) return { statusCode: 301, headers: { Location: '/vehiculos-en-desarme', 'Cache-Control': 'public, max-age=3600' }, body: '' };
  if (!/^[a-z0-9-]{3,200}$/.test(slug)) return { statusCode: 404, headers: html, body: tpl.replace('<meta name="robots" content="index,follow">', '<meta name="robots" content="noindex,follow">') };

  const rows = await api('vehiculos?select=id,slug,marca,modelo,motor,anio_desde,anio_hasta,color,transmision,images,descripcion,seo_title,meta_description&slug=eq.' + encodeURIComponent(slug) + '&is_active=eq.true&limit=1');
  const v = rows[0];
  if (!v) return { statusCode: 404, headers: html, body: tpl.replace('<meta name="robots" content="index,follow">', '<meta name="robots" content="noindex,follow">') };

  // Autos que muestran solo sus propias piezas (Emir 28-12: S-Cross azul automático 4x4 sin precios del S-Cross mecánico).
  const SOLO_PROPIAS = [52];
  // Mismo criterio que la página: piezas de este auto o de otro igual (misma marca/modelo y años que se cruzan).
  const vs = await api('vehiculos?select=id,anio_desde,anio_hasta&marca=ilike.' + encodeURIComponent(v.marca) + '&modelo=ilike.' + encodeURIComponent(v.modelo));
  const ids = vs.filter((x) => {
    if (x.id === v.id) return true;
    if (SOLO_PROPIAS.includes(v.id)) return false;
    if (!v.anio_desde || !x.anio_desde) return false;
    return v.anio_desde <= (x.anio_hasta || 2100) && x.anio_desde <= (v.anio_hasta || 2100);
  }).map((x) => x.id);
  if (!ids.includes(v.id)) ids.push(v.id);
  const ps = (await api('products?select=sku,name,slug,price_sale,images,part_status,stock&is_active=eq.true&deleted_at=is.null&price_sale=gt.0&vehiculo_id=in.(' + ids.join(',') + ')&order=name.asc'))
    .filter((p) => p.part_status !== 'vendida' && p.part_status !== 'no_disponible' && !/^QA-/i.test(p.sku));

  // Si el modelo ya trae el motor ("Swift 1.2 K12M"), no repetirlo.
  const motorCod = String(v.motor || '').split(/\s+/)[0];
  const nombre = [v.marca, v.modelo, motorCod && String(v.modelo || '').toUpperCase().includes(motorCod.toUpperCase()) ? '' : v.motor].filter(Boolean).join(' ');
  const anios = v.anio_desde ? v.anio_desde + (v.anio_hasta && v.anio_hasta !== v.anio_desde ? '-' + v.anio_hasta : '') : '';
  const url = SITE + '/vehiculo?slug=' + encodeURIComponent(v.slug);
  const title = v.seo_title || ('Repuestos ' + nombre + (anios ? ' ' + anios : '') + ' en desarme' + (ps.length ? ', con precio' : '') + ' | Desarmaduría Saravia');
  const desc = v.meta_description || ('Repuestos usados originales de ' + nombre + (anios ? ' ' + anios : '') + (ps.length ? ': ' + ps.length + ' piezas con precio. Compra con Webpay, envío a todo Chile o retiro en La Pintana.' : ' en desarme. Consulte la pieza que busca por WhatsApp. Envío a todo Chile o retiro en La Pintana.'));
  const imgs = realImgs(v.images);
  // Piezas de este auto que aún no tienen precio publicado: se listan para consultar, sin precio ni promesa de stock.
  const porConsultar = (await piezasPorConsultar([v]).catch((e) => { console.error('vehiculo consulta', e.message); marcarFallo(); return new Map(); })).get(v.id) || [];
  const nConsulta = contar(porConsultar);
  const hayConsulta = nConsulta >= MIN_CONSULTA;
  const precios = ps.map((p) => Number(p.price_sale)).filter((n) => n > 0).sort((a, b) => a - b);
  const conLink = ps.filter((p) => p.slug);
  const marcaSlug = String(v.marca || '').toLowerCase() === 'suzuki';
  const marcaUrl = v.marca ? (marcaSlug ? '/suzuki' : '/repuestos/' + String(v.marca).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')) : '';

  const ld = [
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Repuestos ' + nombre + (anios ? ' ' + anios : ''), url, description: desc,
      ...(imgs.length ? { image: imgs.slice(0, 5) } : {}),
      about: { '@type': 'Car', name: nombre, brand: { '@type': 'Brand', name: v.marca }, model: v.modelo, ...(anios ? { vehicleModelDate: String(v.anio_desde) } : {}), ...(v.motor ? { vehicleEngine: { '@type': 'EngineSpecification', name: v.motor } } : {}), ...(v.transmision ? { vehicleTransmission: v.transmision } : {}) },
      isPartOf: { '@id': SITE + '/#store' },
      ...(conLink.length ? { mainEntity: { '@type': 'ItemList', numberOfItems: ps.length, itemListElement: conLink.slice(0, 100).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + '/repuesto/' + p.slug, name: p.name })) } } : {}) },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: 'Vehículos en desarme', item: SITE + '/vehiculos-en-desarme' },
      { '@type': 'ListItem', position: 3, name: nombre, item: url } ] },
  ];
  // Preguntas frecuentes visibles + FAQPage: es lo que citan los asistentes de IA.
  const autoTxt = nombre + (anios ? ' ' + anios : '');
  const faq = [
    ['¿Dónde comprar repuestos usados de ' + autoTxt + ' en Chile?', 'En Desarmaduría Saravia, Av. Lo Blanco 1072, La Pintana, Santiago, tenemos un ' + autoTxt + ' en desarme. ' + (ps.length ? 'Hay ' + ps.length + (ps.length === 1 ? ' repuesto publicado' : ' repuestos publicados') + ' con precio en esta página' + (hayConsulta ? ' y el resto de las piezas se consulta por WhatsApp' : '') + '.' : 'Sus piezas todavía no tienen precio publicado: escríbanos por WhatsApp al +56 9 5381 7335 con la pieza que busca y le confirmamos si la tenemos, su estado y el precio.')],
    ['¿Cómo sé si la pieza le sirve a mi auto?', 'Envíenos por WhatsApp una foto del padrón y una foto de su pieza con el número de parte. Confirmamos la compatibilidad antes de comprar.'],
    ['¿Hacen envíos a regiones?', 'Sí. Despachamos a todo Chile por Starken, Chilexpress, Blue Express, TVP o Varmontt. También puede retirar en Av. Lo Blanco 1072, La Pintana, de lunes a viernes de 10:00 a 18:00 y sábado de 10:00 a 15:30.'],
  ];
  if (ps.length || hayConsulta) ld.push({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
  // Va fuera de #content: el JavaScript de la página reemplaza ese bloque y esto debe quedar siempre a la vista.
  const waAuto = 'https://wa.me/56953817335?text=' + encodeURIComponent('Hola, busco un repuesto de ' + autoTxt + '.\nPieza: \nN° de parte de mi pieza (o foto del padrón): ');
  const extra = !(ps.length || hayConsulta) ? '' : `<section class="page-content" id="veh-consulta" style="padding-top:0"><div class="container">
${hayConsulta ? `<h2>${ps.length ? 'Otras piezas' : 'Piezas'} de este ${esc(v.marca + ' ' + v.modelo)} que puede consultar</h2>
<p>${ps.length ? 'Estas piezas todavía no tienen precio publicado.' : 'Este auto está en desarme y sus piezas todavía no tienen precio publicado.'} ${esc(NOTA)}</p>
<p><a class="btn-primary" href="${esc(waAuto)}" target="_blank" rel="noopener">Consultar una pieza por WhatsApp</a></p>
${htmlGrupos(porConsultar)}` : ''}
<h2 style="margin-top:2rem">Preguntas frecuentes</h2>
${faq.map(([q, a]) => `<details style="background:#fff;border-radius:10px;padding:.8rem 1rem;margin-bottom:.5rem;box-shadow:0 1px 4px rgba(0,0,0,.05)"><summary style="font-weight:700;cursor:pointer">${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n')}
</div></section>
`;

  const ssr = `<div id="ssr-veh">
<div class="breadcrumb"><a href="/">Inicio</a> › <a href="/vehiculos-en-desarme">Vehículos en Desarme</a>${marcaUrl ? ' › <a href="' + marcaUrl + '">Repuestos ' + esc(v.marca) + '</a>' : ''} › ${esc(nombre)}</div>
<h1>Repuestos ${esc(nombre)}${anios ? ' ' + esc(anios) : ''} en desarme</h1>
${imgs[0] ? `<p><img ${imgAttrs(imgs[0], 'm')} alt="${esc(nombre)} en desarme" decoding="async" style="max-width:100%;border-radius:14px" width="900" height="600"></p>` : ''}
<p>${esc(nombre)}${anios ? ' (' + esc(anios) + ')' : ''}${v.transmision ? ', transmisión ' + esc(v.transmision) : ''}, en desarme en Desarmaduría Saravia, Av. Lo Blanco 1072, La Pintana, Santiago. ${ps.length ? `${ps.length} repuestos usados originales con precio${precios.length ? ', desde ' + clp(precios[0]) : ''}. Envío a todo Chile o retiro en el local. Compre en línea o consulte por WhatsApp al +56 9 5381 7335.` : 'Sus piezas todavía no tienen precio publicado: consulte la que busca por WhatsApp al +56 9 5381 7335. Envío a todo Chile o retiro en el local.'}</p>
${v.descripcion ? `<p>${esc(v.descripcion)}</p>` : ''}
${ps.length ? `<h2>Repuestos disponibles</h2>
<ul>${ps.slice(0, 200).map((p) => `<li>${p.slug ? `<a href="/repuesto/${esc(p.slug)}">${esc(p.name)}</a>` : esc(p.name)} — ${clp(p.price_sale)}</li>`).join('')}</ul>` : ''}
</div>`;

  let out = tpl
    .replace(/<title id="pageTitle">[\s\S]*?<\/title>/, `<title id="pageTitle">${esc(title)}</title>`)
    .replace(/<meta id="metaDesc" name="description" content="[^"]*">/, `<meta id="metaDesc" name="description" content="${esc(desc)}">\n<link rel="canonical" href="${esc(url)}">\n<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}">${imgs[0] ? `<meta property="og:image" content="${esc(imgs[0])}">` : ''}\n<script type="application/ld+json" id="ssr-ld">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`)
    .replace('<p style="text-align:center;padding:3rem 0;color:#888;">Cargando vehículo...</p>', ssr);
  if (extra) out = out.replace('<section class="cta-final">', () => extra + '<section class="cta-final">');
  // Sin piezas con precio ni lista para consultar, la página es contenido pobre: se muestra igual, pero no se indexa.
  if (!ps.length && !hayConsulta) out = out.replace('<meta name="robots" content="index,follow">', '<meta name="robots" content="noindex,follow">');

  return { statusCode: 200, headers: { ...html, 'Cache-Control': 'public, max-age=0, s-maxage=600, stale-while-revalidate=3600', 'Netlify-CDN-Cache-Control': 'public, durable, s-maxage=600, stale-while-revalidate=3600' }, body: out };
};

exports.handler = envolver(exports.handler);
