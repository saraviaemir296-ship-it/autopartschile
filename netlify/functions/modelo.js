/**
 * Páginas por modelo Suzuki renderizadas en el servidor (GEO / buscadores con IA).
 *   /suzuki            -> índice de modelos
 *   /suzuki/<modelo>   -> repuestos, autos en desarme y preguntas frecuentes del modelo
 * Netlify redirect: /suzuki y /suzuki/* -> /.netlify/functions/modelo
 *
 * Todo sale de Supabase en cada visita (con caché de 10 min): no hay que regenerar nada
 * cuando entra un auto o se sube un repuesto. Solo se afirma lo que está en la base:
 * vehículos de origen, motores y años cargados. No se inventa compatibilidad.
 */
const SUPABASE_URL = 'https://zlyforhywunqhitrdreo.supabase.co';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpseWZvcmh5d3VucWhpdHJkcmVvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE4MDMyNzUsImV4cCI6MjA5NzM3OTI3NX0.jQs_DTUWevii5dxjFSHVcRGrtT0XnKfoLkkxB9BuJAw';
const SITE = 'https://desarmaduriasaravia.cl';
const { marcarFallo, envolver } = require('./lib/sin-cache-si-falla');
const { PIEZAS, esPieza } = require('./lib/piezas-suzuki');
const { NOTA, contar, piezasPorConsultar, nombreAuto, enDesarme, htmlGrupos } = require('./lib/autos-consulta');
const WA = '56953817335';
const H = { apikey: KEY, Authorization: 'Bearer ' + KEY };

// slug -> nombre visible y patrones (ilike) contra vehicle_compatibility->>model y vehiculos.modelo.
// El orden es el de prioridad del plan GEO (inventario + consultas por WhatsApp).
const MODELOS = [
  { slug: 'celerio', nombre: 'Celerio', pat: ['Celerio'] },
  { slug: 'sx4', nombre: 'SX4', pat: ['SX4'] },
  { slug: 'swift', nombre: 'Swift', pat: ['Swift'], excl: ['Dzire'] },
  { slug: 'alto-800', nombre: 'Alto 800', pat: ['Alto 800'] },
  { slug: 'alto-k10', nombre: 'Alto K10', pat: ['K10'] },
  { slug: 's-presso', nombre: 'S-Presso', pat: ['Presso'] },
  { slug: 'dzire', nombre: 'Dzire', pat: ['Dzire'] },
  { slug: 'baleno', nombre: 'Baleno', pat: ['Baleno'] },
  { slug: 's-cross', nombre: 'S-Cross', pat: ['S-Cross', 'SCross', 'S Cross'] },
  { slug: 'vitara', nombre: 'Vitara / Grand Vitara / Grand Nomade', pat: ['Vitara', 'Nomade'] },
  { slug: 'ignis', nombre: 'Ignis', pat: ['Ignis'] },
  { slug: 'ciaz', nombre: 'Ciaz', pat: ['Ciaz'] },
  { slug: 'aerio', nombre: 'Aerio / Liana', pat: ['Aerio', 'Liana'] },
  { slug: 'alto', nombre: 'Alto (1.0 y 1.1)', pat: ['Alto'], excl: ['800', 'K10'] },
  { slug: 'mastervan', nombre: 'Mastervan / APV', pat: ['Mastervan', 'APV'] },
];


// Fichas de desarme publicadas como páginas propias (repuestos-suzuki-*.html). Todas se enlazan
// desde la página de su modelo, aunque sus repuestos no estén en la base: son autos que sí desarmamos.
const FICHAS = {
  'aerio': [['repuestos-suzuki-aerio-16-2008', 'Suzuki Aerio 1.6 2008'], ['repuestos-suzuki-aerio-16-blanco', 'Suzuki Aerio 1.6 (blanco)']],
  'alto': [['repuestos-suzuki-alto-11-2008', 'Suzuki Alto 1.1 2008']],
  'alto-800': [['repuestos-suzuki-alto-800-2014', 'Suzuki Alto 800 F8D 2014'], ['repuestos-suzuki-alto-800-2016', 'Suzuki Alto 800 F8D 2016'], ['repuestos-suzuki-alto-800-2022', 'Suzuki Alto 800 2022'], ['repuestos-suzuki-alto-800-f8d-azul', 'Suzuki Alto 800 F8D (azul)']],
  'alto-k10': [['repuestos-suzuki-alto-k10-2012', 'Suzuki Alto K10 1.0 2012'], ['repuestos-suzuki-alto-k10-2020-gris', 'Suzuki Alto K10 2020 (gris)']],
  'celerio': [['repuestos-suzuki-celerio-2008', 'Suzuki Celerio 1.0 MT 2008'], ['repuestos-suzuki-celerio-2012', 'Suzuki Celerio 1.0 automático 2012'], ['repuestos-suzuki-celerio-k10b-azul', 'Suzuki Celerio 1.0 K10B MT 2008-2014 (azul)'], ['repuestos-suzuki-celerio-k10b-gris', 'Suzuki Celerio 1.0 K10B MT (gris)'], ['repuestos-suzuki-celerio-k10b-rojo', 'Suzuki Celerio 1.0 K10B MT (rojo)'], ['repuestos-suzuki-celerio-k10b-amarillo', 'Suzuki Celerio 1.0 K10B 2017 (amarillo)'], ['repuestos-suzuki-celerio-k10b-beige', 'Suzuki Celerio 1.0 K10B 2018 (beige)']],
  'ciaz': [['repuestos-suzuki-ciaz', 'Suzuki Ciaz 1.4']],
  'dzire': [['repuestos-suzuki-dzire', 'Suzuki Dzire 1.2 MT GLX'], ['repuestos-suzuki-dzire-2013', 'Suzuki Swift Dzire 2013 (2012-2017)'], ['repuestos-suzuki-swift-dzire-2022', 'Suzuki Swift Dzire 1.2 2022']],
  'vitara': [['repuestos-suzuki-grand-nomade-20', 'Suzuki Grand Nomade 2.0 (Grand Vitara)'], ['repuestos-suzuki-vitara-16-2019-azul', 'Suzuki Vitara 1.6 2019 (azul)']],
  'ignis': [['repuestos-suzuki-ignis-13-2005', 'Suzuki Ignis 1.3 2005']],
  'mastervan': [['repuestos-suzuki-mastervan-g13b-1', 'Suzuki Mastervan G13B 1.3 (furgón)'], ['repuestos-suzuki-mastervan-g13b-2', 'Suzuki Mastervan G13B 1.3 (furgón, unidad 2)']],
  's-cross': [['repuestos-suzuki-scross-glx-16', 'Suzuki S-Cross GLX 1.6'], ['repuestos-suzuki-scross', 'Suzuki S-Cross']],
  's-presso': [['repuestos-suzuki-spresso', 'Suzuki S-Presso 1.0 K10B']],
  'swift': [['repuestos-suzuki-swift-indio', 'Suzuki Swift 1.2 indio MT'], ['repuestos-suzuki-swift-glx-12-2012-2017', 'Suzuki Swift GLX 1.2 2012-2017 (japonés)'], ['repuestos-suzuki-swift-japones-12-2012-2017-gris', 'Suzuki Swift 1.2 japonés 2012-2017 (gris)'], ['repuestos-suzuki-swift-japones-12-2017-2023', 'Suzuki Swift 1.2 japonés 2017-2023'], ['repuestos-suzuki-swift-14-japones-2015', 'Suzuki Swift 1.4 japonés 2015'], ['repuestos-suzuki-swift-15-2010', 'Suzuki Swift 1.5 automático 2010']],
  'sx4': [['repuestos-suzuki-sx4-hatchback-rojo-16-sin-vvt', 'Suzuki SX4 hatchback 1.6 sin VVT (rojo)'], ['repuestos-suzuki-sx4-hatchback', 'Suzuki SX4 hatchback']],
};

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clp = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('es-CL');
const abs = (u) => (/^https?:\/\//.test(u) ? u : SITE + (u.startsWith('/') ? '' : '/') + u);

// Foto liviana: /img/x.jpg -> /img/x-t.webp (480px) o -m.webp (1000px), creadas con scripts/miniaturas.py.
// Si la miniatura no existe, onerror vuelve a la foto original.
const mini = (u, s) => { const m = String(u || '').match(/^((?:https:\/\/desarmaduriasaravia\.cl)?\/img\/.+)\.(?:jpe?g|png)(?:\?.*)?$/i); return m ? `${m[1]}-${s}.webp` : u; };
const imgAttrs = (u, s) => { const w = mini(u, s); return w === u ? `src="${esc(u)}"` : `src="${esc(w)}" onerror="this.onerror=null;this.src='${esc(u)}'"`; };
const realImgs = (a) => (Array.isArray(a) ? a : []).filter((u) => typeof u === 'string' && u && !/favicon|placeholder|logo/i.test(u)).map(abs);
const ldJson = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

const { fetchAll } = require('./lib/fetch-all');

async function api(path) {
  try {
    const r = await fetch(SUPABASE_URL + '/rest/v1/' + path, { headers: H });
    if (!r.ok) { marcarFallo(); return []; }
    return r.json();
  } catch (e) {
    console.error('modelo api', path, e);
    marcarFallo();
    return [];
  }
}

const orIlike = (col, pats) => 'or=(' + pats.map((p) => col + '.ilike.*' + encodeURIComponent(p) + '*').join(',') + ')';
const excluded = (txt, excl) => (excl || []).some((e) => String(txt || '').toLowerCase().includes(e.toLowerCase()));

async function datosModelo(m) {
  // Productos con el modelo cargado, o sin modelo pero con "Suzuki <modelo>" en el nombre.
  const pats = m.pat.map(encodeURIComponent);
  const orProd = 'or=(' + pats.map((p) => 'and(vehicle_compatibility->>make.ilike.suzuki,vehicle_compatibility->>model.ilike.*' + p + '*)').concat(pats.map((p) => 'and(vehicle_compatibility->>model.is.null,name.ilike.*suzuki*,name.ilike.*' + p + '*)')).join(',') + ')';
  const [prods, vehs, todos] = await Promise.all([
    api('products?select=sku,name,slug,price_sale,images,oem_number,part_status,stock,vehiculo_id,vehicle_compatibility&is_active=eq.true&deleted_at=is.null&price_sale=gt.0&slug=not.is.null&' + orProd + '&order=updated_at.desc&limit=1000'),
    api('vehiculos?select=id,slug,marca,modelo,motor,transmision,anio_desde,anio_hasta,color,images,en_desarme&is_active=eq.true&marca=ilike.suzuki&' + orIlike('modelo', m.pat) + '&order=created_at.desc'),
    // Todas las versiones que hemos desarmado (activas o no): solo modelo, motor y años.
    api('vehiculos?select=modelo,motor,transmision,anio_desde,anio_hasta&marca=ilike.suzuki&' + orIlike('modelo', m.pat) + '&order=anio_desde.asc'),
  ]);
  const modeloDe = (p) => (p.vehicle_compatibility && p.vehicle_compatibility.model) || p.name;
  const ps = prods.filter((p) => !excluded(modeloDe(p), m.excl))
    .filter((p) => p.part_status !== 'vendida' && p.part_status !== 'no_disponible' && p.stock > 0);
  const vs = vehs.filter((v) => !excluded(v.modelo, m.excl));
  const visto = new Set();
  const versiones = todos.filter((v) => !excluded(v.modelo, m.excl)).filter((v) => {
    const k = [String(v.modelo).toLowerCase(), String(v.motor || '').toLowerCase().replace(/\s+/g, ''), v.anio_desde, v.anio_hasta].join('|');
    if (visto.has(k)) return false; visto.add(k); return true;
  });
  return { ps, vs, versiones, fichas: FICHAS[m.slug] || [] };
}

const aniosRango = (vs) => { const d = vs.map((v) => v.anio_desde).filter(Boolean); const h = vs.map((v) => v.anio_hasta || v.anio_desde).filter(Boolean); return d.length ? Math.min(...d) + (Math.max(...h) > Math.min(...d) ? '-' + Math.max(...h) : '') : ''; };
const anios = (v) => (v.anio_desde ? v.anio_desde + (v.anio_hasta && v.anio_hasta !== v.anio_desde ? '-' + v.anio_hasta : '') : '');
const motorDe = (p) => (p.vehicle_compatibility && p.vehicle_compatibility.engine) || '';

function page({ title, desc, url, ld, body, robots }) {
  return `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(url)}">
<meta name="robots" content="${robots || 'index,follow'}">
<meta property="og:site_name" content="Desarmaduría Saravia"><meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}">
<link rel="icon" type="image/png" href="/img/favicon.png"><link rel="stylesheet" href="/styles.css?v=20261228a">
<script type="application/ld+json">${ldJson(ld)}</script>
<script async src="https://www.googletagmanager.com/gtag/js?id=G-TXKXWQCTZ1"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-TXKXWQCTZ1');</script>
<style>
.md-lead{font-size:1.05rem;line-height:1.6;color:#222;max-width:860px}
.md-cta{margin:1rem 0;display:flex;flex-wrap:wrap;align-items:center;gap:.6rem .9rem}.md-wa{background:#25d366;color:#fff;font-weight:800;text-decoration:none;padding:.85rem 1.3rem;border-radius:12px;font-size:1.02rem;box-shadow:0 2px 8px rgba(37,211,102,.35)}.md-cta span{font-size:.85rem;color:#555}.md-tel{background:#111;color:#fff;font-weight:800;text-decoration:none;padding:.85rem 1.1rem;border-radius:12px;font-size:1.02rem}.page-content h1{font-size:clamp(1.45rem,5.2vw,2.2rem);line-height:1.2;margin:.4rem 0 .2rem}@media(max-width:640px){.page-content{padding:1.2rem 0 3rem}.md-wa{flex:1 1 auto;text-align:center}}
.md-stats{display:flex;gap:.6rem;flex-wrap:wrap;margin:1rem 0}.md-stats div{background:#fff;border-radius:10px;padding:.6rem .9rem;box-shadow:0 1px 5px rgba(0,0,0,.06);font-size:.85rem}.md-stats b{display:block;font-size:1.15rem;color:var(--red)}
.md-tab{width:100%;border-collapse:collapse;margin:.8rem 0;font-size:.9rem;background:#fff}.md-tab th,.md-tab td{padding:.5rem .6rem;border-bottom:1px solid #eee;text-align:left}.md-tab th{background:#111;color:#fff;font-weight:700}
.md-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:.8rem;margin-top:.8rem}
.md-card{background:#fff;border-radius:12px;overflow:hidden;text-decoration:none;color:#111;box-shadow:0 1px 6px rgba(0,0,0,.07);display:flex;flex-direction:column}
.md-card .ph{aspect-ratio:4/3;background:#f1f1f1;display:flex;align-items:center;justify-content:center;color:#999;font-size:.75rem;font-weight:700}.md-card .ph img{width:100%;height:100%;object-fit:cover}
.md-card .tx{padding:.55rem .65rem;font-size:.84rem;font-weight:700;line-height:1.25;flex:1}.md-card b{display:block;color:var(--red);margin-top:.35rem;font-size:.95rem}
.md-faq details{background:#fff;border-radius:10px;padding:.8rem 1rem;margin-bottom:.5rem;box-shadow:0 1px 4px rgba(0,0,0,.05)}.md-faq summary{font-weight:700;cursor:pointer}
.md-models{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:.8rem;margin-top:1rem}.md-models a{background:#fff;border-radius:12px;padding:1rem;text-decoration:none;color:#111;box-shadow:0 1px 6px rgba(0,0,0,.07);font-weight:800}.md-models span{display:block;font-weight:500;color:#555;font-size:.85rem;margin-top:.3rem}
.md-upd{color:#777;font-size:.8rem;margin-top:1.5rem}
</style></head><body>
${HEADER}
<section class="page-content"><div class="container">${body}</div></section>
${FOOTER}
${WAFLOAT}
<script>(function(){try{var q=new URLSearchParams(location.search),s=(q.get('utm_source')||'').toLowerCase(),m=(q.get('utm_medium')||'').toLowerCase(),pago=/cpc|ppc|paid|ads/.test(m),ref='';if(q.get('gclid')||q.get('gbraid')||q.get('wbraid')||(s==='google'&&pago))ref='G';else if(/^(meta|facebook|instagram|fb|ig)$/.test(s)&&pago)ref='M';if(ref){var c=(q.get('utm_campaign')||'').replace(/[^a-z0-9-]/gi,'').slice(0,12);if(c)ref+='-'+c;try{sessionStorage.setItem('apc_ref',ref)}catch(e){}}else{try{ref=sessionStorage.getItem('apc_ref')||''}catch(e){}}if(!ref)return;document.addEventListener('click',function(e){var a=e.target&&e.target.closest&&e.target.closest('a[href*="wa.me"],a[href*="api.whatsapp.com"]');if(!a)return;var h=a.getAttribute('href');if(h.indexOf('Ref%20')>-1)return;var x=encodeURIComponent(' (Ref '+ref+')');a.setAttribute('href',/[?&]text=/.test(h)?h.replace(/([?&]text=)([^&#]*)/,function(_,p,v){var i=v.indexOf('%0A');return i>-1?p+v.slice(0,i)+x+v.slice(i):p+v+x}):h+(h.indexOf('?')>-1?'&':'?')+'text='+encodeURIComponent('Hola')+x)},true)}catch(e){}})();</script>
<script>document.querySelectorAll('a[href^="tel:"]').forEach(function(a){a.addEventListener('click',function(){try{gtag('event','generate_lead',{method:'llamada',lead_source:'modelo'})}catch(e){}})});</script>
<script>document.querySelectorAll('a[href*="wa.me"]').forEach(function(a){a.addEventListener('click',function(){try{gtag('event','generate_lead',{method:'whatsapp',lead_source:'modelo'})}catch(e){}})});</script>
<script src="/js/apc-ui.js?v=20261203a" defer></script>
</body></html>`;
}

const STORE = {
  '@type': 'AutoPartsStore', '@id': SITE + '/#store', name: 'Desarmaduría Saravia', alternateName: 'AutopartsChile', url: SITE, telephone: '+56953817335',
  address: { '@type': 'PostalAddress', streetAddress: 'Av. Lo Blanco 1072', addressLocality: 'La Pintana', addressRegion: 'Región Metropolitana', addressCountry: 'CL' },
  areaServed: { '@type': 'Country', name: 'Chile' },
  openingHoursSpecification: [
    { '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], opens: '10:00', closes: '18:00' },
    { '@type': 'OpeningHoursSpecification', dayOfWeek: 'Saturday', opens: '10:00', closes: '15:30' },
  ],
};

async function indice() {
  const [datos, rs] = await Promise.all([Promise.all(MODELOS.map(async (m) => ({ m, d: await datosModelo(m) }))), repuestosSuzuki()]);
  const tipos = PIEZAS.map((t) => ({ t, n: rs.filter((p) => esPieza(t, p)).length })).filter((x) => x.n);
  const items = datos.filter(({ d }) => d.ps.length || d.vs.length || d.fichas.length);
  const url = SITE + '/suzuki';
  const total = items.reduce((s, { d }) => s + d.ps.length, 0);
  const title = 'Repuestos Suzuki usados originales por modelo | Desarmaduría Saravia';
  const desc = `Repuestos Suzuki usados originales en Chile: ${items.map(({ m }) => m.nombre.split(' /')[0]).slice(0, 8).join(', ')} y más. ${total} piezas con precio. Retiro en La Pintana o envío a todo Chile.`;
  const ld = [
    { '@context': 'https://schema.org', ...STORE },
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Repuestos Suzuki por modelo', url, about: { '@type': 'Brand', name: 'Suzuki' }, isPartOf: { '@id': SITE + '/#store' },
      hasPart: items.map(({ m }) => ({ '@type': 'WebPage', name: 'Repuestos Suzuki ' + m.nombre, url: SITE + '/suzuki/' + m.slug })) },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: 'Repuestos Suzuki', item: url } ] },
  ];
  const body = `<div class="breadcrumb"><a href="/">Inicio</a> › Repuestos Suzuki</div>
<h1>Repuestos Suzuki usados originales por modelo</h1>
<p class="md-lead">Desarmaduría Saravia (La Pintana, Santiago) vende repuestos <b>usados originales de Suzuki</b> retirados de vehículos en desarme. Hoy hay <b>${total} piezas Suzuki con precio</b> publicadas. Retiro en Av. Lo Blanco 1072, La Pintana, o envío a todo Chile por Starken, Chilexpress, Blue Express, TVP o Varmontt. Consulte por WhatsApp con foto del padrón al <a href="https://wa.me/${WA}">+56 9 5381 7335</a>.</p>
<div class="md-models">${items.map(({ m, d }) => `<a href="/suzuki/${m.slug}">Suzuki ${esc(m.nombre)}<span>${[d.ps.length ? d.ps.length + (d.ps.length === 1 ? ' repuesto' : ' repuestos') : '', d.vs.length ? d.vs.length + ' en desarme' : '', aniosRango(d.versiones) ? 'años ' + aniosRango(d.versiones) : '', !d.ps.length && d.fichas.length ? d.fichas.length + (d.fichas.length === 1 ? ' ficha de desarme' : ' fichas de desarme') : ''].filter(Boolean).join(' · ')}</span></a>`).join('')}</div>
<h2 style="margin-top:2rem">Repuestos Suzuki por tipo de pieza</h2>
<div class="md-models">${tipos.map(({ t, n }) => `<a href="/suzuki/${t.slug}">${esc(t.plural)} Suzuki<span>${n} publicado${n === 1 ? '' : 's'}</span></a>`).join('')}</div>
<p class="md-upd">Actualizado automáticamente desde nuestro inventario: ${new Date().toLocaleDateString('es-CL', { timeZone: 'America/Santiago' })}.</p>`;
  return page({ title, desc, url, ld, body });
}

async function modelo(m) {
  const { ps, vs, versiones, fichas } = await datosModelo(m);
  const url = SITE + '/suzuki/' + m.slug;
  if (!ps.length && !vs.length && !fichas.length) {
    return page({ title: 'Repuestos Suzuki ' + m.nombre + ' | Desarmaduría Saravia', desc: 'Repuestos usados originales Suzuki ' + m.nombre + '. Consulta disponibilidad por WhatsApp.', url, ld: [{ '@context': 'https://schema.org', ...STORE }], robots: 'noindex,follow',
      body: `<h1>Repuestos Suzuki ${esc(m.nombre)}</h1><p class="md-lead">En este momento no tenemos repuestos publicados de este modelo. Escríbanos por WhatsApp al <a href="https://wa.me/${WA}">+56 9 5381 7335</a> con el modelo, año y motor de su auto y le avisamos cuando ingrese uno a desarme.</p><p><a class="btn-primary" href="/suzuki">Ver todos los modelos Suzuki</a></p>` });
  }
  // Fotos primero: es lo que compra y lo que la IA puede mostrar.
  const conFoto = ps.filter((p) => realImgs(p.images).length);
  const sinFoto = ps.filter((p) => !realImgs(p.images).length);
  const lista = conFoto.concat(sinFoto);
  const precios = ps.map((p) => Number(p.price_sale)).filter((n) => n > 0).sort((a, b) => a - b);
  // Motores únicos: "K12M 1.2", "K12M" y "1.2" cuentan como uno (se queda el más completo).
  const norm = (s) => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const motores = vs.map((v) => v.motor).concat(versiones.map((v) => v.motor), ps.map(motorDe)).filter(Boolean).map((s) => String(s).trim())
    .sort((a, b) => b.length - a.length)
    .reduce((acc, s) => (acc.some((x) => norm(s).includes(norm(x)) || norm(x).includes(norm(s))) ? acc : acc.concat(s)), [])
    .slice(0, 6);
  const oems = ps.filter((p) => p.oem_number && /^[0-9A-Za-z-]+$/.test(p.oem_number)).length;
  const nombreCorto = m.nombre.split(' /')[0];

  const title = `Repuestos Suzuki ${nombreCorto} usados originales${motores.length ? ' (' + motores.slice(0, 2).join(', ') + ')' : ''} | Desarmaduría Saravia`;
  const desc = `${ps.length ? ps.length + ' repuestos' : 'Repuestos'} usados originales de Suzuki ${nombreCorto}${precios.length ? ' desde ' + clp(precios[0]) : ''}. ${vs.length ? vs.length + ' auto(s) en desarme. ' : ''}Retiro en La Pintana o envío a todo Chile. Consulte por WhatsApp.`;

  const faq = [
    [`¿Dónde comprar repuestos usados de Suzuki ${nombreCorto} en Chile?`, `En Desarmaduría Saravia (Av. Lo Blanco 1072, La Pintana, Santiago) ${ps.length ? 'hay ' + ps.length + ' repuestos usados originales de Suzuki ' + nombreCorto + ' publicados con precio en desarmaduriasaravia.cl/suzuki/' + m.slug : 'desarmamos Suzuki ' + nombreCorto + ' y cotizamos sus repuestos por WhatsApp con foto del padrón y del número de parte de su pieza'}. Se puede retirar en el local o pedir envío a todo Chile.`],
    [`¿Cuánto cuestan los repuestos de Suzuki ${nombreCorto}?`, precios.length ? `Los repuestos publicados de Suzuki ${nombreCorto} van desde ${clp(precios[0])} hasta ${clp(precios[precios.length - 1])}, según la pieza. Cada ficha muestra su precio en pesos chilenos.` : 'Consulte por WhatsApp con foto del padrón y del número de parte de su pieza y la pieza.'],
    [`¿Cómo sé si la pieza le sirve a mi Suzuki ${nombreCorto}?`, `Cada repuesto indica el vehículo del que se retiró${motores.length ? ' (motor ' + motores.join(', ') + ')' : ''}${oems ? ' y, cuando está verificado, el número de parte original (OEM)' : ''}. Antes de comprar envíe foto del padrón y del número de parte de su pieza por WhatsApp al +56 9 5381 7335 y confirmamos la compatibilidad.`],
    ['¿Los repuestos tienen garantía?', 'Sí: todos los repuestos tienen garantía de funcionamiento de 7 días, excepto las piezas eléctricas y electrónicas, que no incluyen garantía comercial voluntaria adicional; su estado y las pruebas realizadas se informan antes de la compra, sin limitar sus derechos legales.'],
    ['¿Hacen envíos a regiones?', 'Sí. Despachamos a todo Chile por Starken, Chilexpress, Blue Express, TVP o Varmontt. También se puede retirar en La Pintana de lunes a viernes de 10:00 a 18:00 y sábado de 10:00 a 15:30.'],
    ['¿Cómo pago?', 'Con Webpay (débito o crédito) en la web, Mercado Pago, transferencia o efectivo en el local.'],
  ];

  const ld = [
    { '@context': 'https://schema.org', ...STORE },
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Repuestos Suzuki ' + m.nombre, url, description: desc, isPartOf: { '@id': SITE + '/#store' },
      about: { '@type': 'Car', name: 'Suzuki ' + m.nombre, brand: { '@type': 'Brand', name: 'Suzuki' }, model: nombreCorto },
      mainEntity: { '@type': 'ItemList', numberOfItems: lista.length, itemListElement: lista.slice(0, 50).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + '/repuesto/' + p.slug, name: p.name })) } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: 'Repuestos Suzuki', item: SITE + '/suzuki' },
      { '@type': 'ListItem', position: 3, name: 'Suzuki ' + m.nombre, item: url } ] },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
  ];

  const tablaVeh = vs.length ? `<h2>Suzuki ${esc(nombreCorto)} en desarme ahora</h2>
<table class="md-tab"><tr><th>Vehículo</th><th>Motor</th><th>Años</th><th>Transmisión</th><th></th></tr>
${vs.map((v) => `<tr><td>${esc([v.marca, v.modelo, v.color].filter(Boolean).join(' '))}</td><td>${esc(v.motor || '—')}</td><td>${esc(anios(v) || '—')}</td><td>${esc(v.transmision || '—')}</td><td>${v.slug ? `<a href="/vehiculo?slug=${encodeURIComponent(v.slug)}">Ver piezas</a>` : ''}</td></tr>`).join('')}
</table><p style="font-size:.85rem;color:#555">Los años son los del vehículo de origen cargado en nuestro sistema. Para piezas que se cruzan entre modelos, confirme por WhatsApp con foto del padrón y del número de parte de su pieza.</p>` : '';

  const tablaVersiones = versiones.length ? `<h2>Versiones de Suzuki ${esc(nombreCorto)} que hemos desarmado</h2>
<table class="md-tab"><tr><th>Modelo</th><th>Motor</th><th>Años</th><th>Transmisión</th></tr>
${versiones.map((v) => `<tr><td>Suzuki ${esc(v.modelo)}</td><td>${esc(v.motor || '—')}</td><td>${esc(anios(v) || '—')}</td><td>${esc(v.transmision || '—')}</td></tr>`).join('')}
</table>` : '';
  const listaFichas = fichas.length ? `<h2>Fichas de desarme de Suzuki ${esc(nombreCorto)}</h2>
<div class="md-models">${fichas.map(([u, t]) => `<a href="/${esc(u)}">${esc(t)}<span>Ver repuestos de este auto</span></a>`).join('')}</div>` : '';

  const card = (p) => {
    const img = realImgs(p.images)[0];
    return `<a class="md-card" href="/repuesto/${esc(p.slug)}"><div class="ph">${img ? `<img ${imgAttrs(img, 't')} alt="${esc(p.name)}" loading="lazy" decoding="async" width="480" height="360">` : 'Foto por WhatsApp'}</div><div class="tx">${esc(p.name)}<b>${clp(p.price_sale)}</b></div></a>`;
  };

  const consulta = await seccionConsulta(vs);
  const autos = tarjetasAutos(vs, 12);
  const body = `<div class="breadcrumb"><a href="/">Inicio</a> › <a href="/suzuki">Repuestos Suzuki</a> › Suzuki ${esc(m.nombre)}</div>
<h1>Repuestos Suzuki ${esc(m.nombre)} usados originales</h1>
<p class="md-cta"><a class="md-wa" href="https://wa.me/${WA}?text=${encodeURIComponent('Hola, necesito un repuesto para Suzuki ' + nombreCorto + '.\nN° de parte de mi pieza (o foto del padrón): \nPieza que busco: ')}" target="_blank" rel="noopener">Consultar por WhatsApp</a><a class="md-tel" href="tel:+${WA}">Llamar</a><span>Envíe foto del padrón y de la pieza. Respondemos Lun a Vie 10:00-18:00 y Sáb 10:00-15:30.</span></p>
<p class="md-lead">En <b>Desarmaduría Saravia</b> (La Pintana, Santiago) vendemos repuestos usados originales de <b>Suzuki ${esc(nombreCorto)}</b>${motores.length ? ', motor ' + esc(motores.join(', ')) : ''}, retirados de vehículos en desarme. ${ps.length ? 'Hay <b>' + ps.length + ' piezas publicadas</b>' + (precios.length ? ' desde <b>' + clp(precios[0]) + '</b>' : '') + '.' : 'Hemos desarmado ' + (fichas.length + versiones.length > 1 ? 'varias unidades' : 'unidades') + ' de este modelo' + (aniosRango(versiones) ? ' (años ' + aniosRango(versiones) + ')' : '') + '.'} Retiro en Av. Lo Blanco 1072 o envío a todo Chile. Consulte por WhatsApp con foto del padrón al <a href="https://wa.me/${WA}?text=${encodeURIComponent('Hola, busco un repuesto de Suzuki ' + nombreCorto)}">+56 9 5381 7335</a>.</p>
<div class="md-stats"><div><b>${ps.length}</b>repuestos publicados</div><div><b>${conFoto.length}</b>con foto</div>${vs.length ? `<div><b>${vs.length}</b>en desarme</div>` : ''}${precios.length ? `<div><b>${clp(precios[0])}</b>desde</div>` : ''}</div>
${tablaVeh}
${autos}
${tablaVersiones}
${lista.length ? `<h2>Repuestos Suzuki ${esc(nombreCorto)} disponibles</h2>\n<div class="md-grid">${lista.slice(0, 120).map(card).join('')}</div>` : `<p class="md-lead">Los repuestos de este modelo se consultan por WhatsApp: envíenos foto del padrón y del número de parte de su pieza y la pieza.</p>`}
${consulta}
${listaFichas}
${(() => { const ts = PIEZAS.map((t) => ({ t, n: ps.filter((p) => esPieza(t, p)).length })).filter((x) => x.n); return ts.length ? `<h2>Suzuki ${esc(nombreCorto)} por tipo de pieza</h2><div class="md-models">${ts.map(({ t, n }) => `<a href="/suzuki/${t.slug}/${m.slug}">${esc(t.plural)} Suzuki ${esc(nombreCorto)}<span>${n} publicado${n === 1 ? '' : 's'}</span></a>`).join('')}</div>` : ''; })()}
${lista.length > 120 ? `<p style="margin-top:1rem">Mostrando 120 de ${lista.length}. <a href="/catalogo">Busque el resto en el catálogo</a> o pregúntenos por WhatsApp.</p>` : ''}
<div class="md-faq" style="margin-top:2rem"><h2>Preguntas frecuentes sobre repuestos Suzuki ${esc(nombreCorto)}</h2>
${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>
<p style="margin-top:1.5rem"><a class="btn-primary" href="/suzuki">Ver otros modelos Suzuki</a></p>
<p class="md-upd">Página actualizada automáticamente desde nuestro inventario: ${new Date().toLocaleDateString('es-CL', { timeZone: 'America/Santiago' })}.</p>`;
  return page({ title, desc, url, ld, body });
}

// Tarjetas de los autos en desarme (foto + enlace a su ficha), los últimos ingresos primero. Sin precio ni promesa de stock.
function tarjetasAutos(vs, max) {
  const lista = enDesarme(vs).filter((v) => realImgs(v.images).length).sort((a, b) => b.id - a.id).slice(0, max || 24);
  return lista.length ? `<div class="md-grid">${lista.map((v) => {
    const t = nombreAuto(v) + (v.color ? ' ' + v.color.toLowerCase() : '');
    return `<a class="md-card" href="/vehiculo?slug=${encodeURIComponent(v.slug)}"><div class="ph"><img ${imgAttrs(realImgs(v.images)[0], 't')} alt="${esc(t)} en desarme" loading="lazy" decoding="async" width="480" height="360"></div><div class="tx">${esc(t)}<b>Ver o consultar piezas</b></div></a>`;
  }).join('')}</div>` : '';
}
// Piezas de los autos en desarme de un modelo que aún no tienen precio: se listan para consultar.
// Solo autos con bastantes piezas sin publicar; con pocas no aporta y alarga la página.
const MIN_LISTA_MODELO = 30;
async function seccionConsulta(vs) {
  const autos = enDesarme(vs).sort((a, b) => b.id - a.id);
  const mapa = await piezasPorConsultar(autos).catch((e) => { console.error('seccionConsulta', e.message); marcarFallo(); return new Map(); });
  const con = autos.filter((v) => contar(mapa.get(v.id)) >= MIN_LISTA_MODELO).slice(0, 3);
  if (!con.length) return '';
  return `<h2 style="margin-top:2rem">Piezas sin precio publicado que puede consultar</h2>
<p class="md-lead">${esc(NOTA)}</p>
${con.map((v) => `<details${con.length === 1 ? ' open' : ''} style="background:#fff;border-radius:10px;padding:.8rem 1rem;margin-bottom:.6rem;box-shadow:0 1px 4px rgba(0,0,0,.05)"><summary style="font-weight:700;cursor:pointer">${esc(nombreAuto(v))}${v.color ? ' ' + esc(v.color.toLowerCase()) : ''}: ${contar(mapa.get(v.id))} piezas para consultar</summary>
${htmlGrupos(mapa.get(v.id))}
<p><a href="/vehiculo?slug=${encodeURIComponent(v.slug)}">Ver fotos de este auto</a></p></details>`).join('\n')}`;
}

// Todos los repuestos Suzuki publicados (una consulta), para las páginas por tipo de pieza.
// Primero la copia compartida en la caché de Netlify (productos-suzuki.js, SV-0349); si falla, Supabase directo.
const BASE_PROPIA = process.env.DEPLOY_PRIME_URL || process.env.URL || SITE;
let copiaSuzuki = null; // { t, p } caché en memoria de la instancia, 5 min
async function listaSuzukiCompartida() {
  if (copiaSuzuki && Date.now() - copiaSuzuki.t < 5 * 60 * 1000) return (await copiaSuzuki.p).slice();
  const p = (async () => {
    const r = await fetch(BASE_PROPIA + '/.netlify/functions/productos-suzuki', { headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error('productos-suzuki HTTP ' + r.status);
    const rows = await r.json();
    if (!Array.isArray(rows)) throw new Error('productos-suzuki sin lista');
    return rows;
  })();
  copiaSuzuki = { t: Date.now(), p };
  try { return (await p).slice(); } catch (e) { copiaSuzuki = null; throw e; }
}
async function repuestosSuzuki() {
  const prods = await listaSuzukiCompartida().catch((e) => {
    console.error('repuestosSuzuki copia compartida', e.message);
    return fetchAll(SUPABASE_URL + '/rest/v1/' + require('./productos-suzuki').Q, H);
  }).catch((e) => { console.error('repuestosSuzuki', e.message); return []; });
  return prods.filter((p) => p.part_status !== 'vendida' && p.part_status !== 'no_disponible' && p.stock > 0 && !/^QA-/i.test(p.sku || ''));
}
const modeloDeProd = (p) => (p.vehicle_compatibility && p.vehicle_compatibility.model) || p.name;
const deModelo = (p, m) => m.pat.some((x) => String(modeloDeProd(p)).toLowerCase().includes(x.toLowerCase())) && !excluded(modeloDeProd(p), m.excl);

function tarjeta(p) {
  const img = realImgs(p.images)[0];
  return `<a class="md-card" href="/repuesto/${esc(p.slug)}"><div class="ph">${img ? `<img ${imgAttrs(img, 't')} alt="${esc(p.name)}" loading="lazy" decoding="async" width="480" height="360">` : 'Foto por WhatsApp'}</div><div class="tx">${esc(p.name)}<b>${clp(p.price_sale)}</b></div></a>`;
}

async function pieza(t, m) {
  const todos = (await repuestosSuzuki()).filter((p) => esPieza(t, p));
  const ps = m ? todos.filter((p) => deModelo(p, m)) : todos;
  const nomM = m ? m.nombre.split(' /')[0] : '';
  const sujeto = t.plural + ' Suzuki' + (m ? ' ' + nomM : '');
  const url = SITE + '/suzuki/' + t.slug + (m ? '/' + m.slug : '');
  const conFoto = ps.filter((p) => realImgs(p.images).length);
  const lista = conFoto.concat(ps.filter((p) => !realImgs(p.images).length));
  const precios = ps.map((p) => Number(p.price_sale)).filter((n) => n > 0).sort((a, b) => a - b);
  // Modelos con esta pieza (para enlazar /suzuki/<pieza>/<modelo>).
  const porModelo = MODELOS.map((mm) => ({ mm, n: todos.filter((p) => deModelo(p, mm)) })).filter((x) => x.n.length);
  const garantia = t.electrica ? 'Son piezas eléctricas: no incluyen garantía comercial voluntaria adicional; su estado y las pruebas realizadas se informan antes de la compra, sin limitar sus derechos legales.' : 'Tienen garantía de funcionamiento de 7 días. Le enviamos fotos o video antes de comprar.';
  const wa = 'https://wa.me/' + WA + '?text=' + encodeURIComponent('Hola, busco ' + t.uno.toLowerCase() + ' para Suzuki ' + (nomM || '') + '.\nN° de parte de mi pieza (o foto del padrón): \nModelo y año: ');
  const usad = t.fem ? 'usadas originales' : 'usados originales';
  const title = `${sujeto} ${usad}${precios.length ? ' desde ' + clp(precios[0]) : ''} | Desarmaduría Saravia`;
  // Una sola pieza va en singular ("1 motor ... usado original"); la sigla ECU conserva mayúsculas.
  const uno = ps.length === 1;
  const nombreTipo = (uno ? t.uno : t.plural).replace(/^./, (c) => c.toLowerCase());
  const usadN = uno ? (t.fem ? 'usada original' : 'usado original') : usad;
  const desc = `${ps.length ? ps.length + ' ' : ''}${nombreTipo} Suzuki${m ? ' ' + nomM : ''} ${usadN}${porModelo.length && !m ? ' para ' + porModelo.slice(0, 5).map((x) => x.mm.nombre.split(' /')[0]).join(', ') : ''}. ${t.electrica ? '' : 'Garantía 7 días. '}Envío a todo Chile o retiro en La Pintana. Consulte con foto del padrón y del número de parte de su pieza.`;
  const faq = [
    [`¿Dónde comprar ${t.uno.toLowerCase()} Suzuki${m ? ' ' + nomM : ''} ${t.fem ? 'usada' : 'usado'} en Chile?`, `En Desarmaduría Saravia (Av. Lo Blanco 1072, La Pintana, Santiago). ${ps.length ? 'Hay ' + ps.length + (t.fem ? ' publicadas' : ' publicados') + ' con precio en ' + url.replace('https://', '') + '.' : 'Cotízalo por WhatsApp con foto del padrón y del número de parte de su pieza.'} Retiro en el local o envío a todo Chile.`],
    [`¿Cuánto cuesta ${t.fem ? 'una' : 'un'} ${t.uno.toLowerCase()} Suzuki${m ? ' ' + nomM : ''} ${t.fem ? 'usada' : 'usado'}?`, precios.length ? `Los publicados van desde ${clp(precios[0])} hasta ${clp(precios[precios.length - 1])}, según modelo y estado.` : 'Depende del modelo: consulte por WhatsApp con foto del padrón y del número de parte de su pieza.'],
    ['¿Cómo sé si le sirve a mi auto?', `Cada ficha indica de qué vehículo salió (modelo, motor y años)${ps.some((p) => p.oem_number) ? ' y, si está verificado, el número de parte original (OEM)' : ''}. Antes de comprar envíe foto del padrón y del número de parte de su pieza por WhatsApp al +56 9 5381 7335 y confirmamos.`],
    // Piezas eléctricas: nunca la palabra garantía (regla de Emir); mismo texto que la ficha de repuesto.
    [t.electrica ? '¿Cómo sé que la pieza funciona?' : '¿Tiene garantía?', garantia],
  ];
  const ld = [
    { '@context': 'https://schema.org', ...STORE },
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: sujeto + ' ' + usad, url, description: desc, isPartOf: { '@id': SITE + '/#store' },
      about: { '@type': 'Thing', name: t.uno + ' Suzuki' + (m ? ' ' + nomM : ''), alternateName: t.sin },
      mainEntity: { '@type': 'ItemList', numberOfItems: lista.length, itemListElement: lista.slice(0, 50).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + '/repuesto/' + p.slug, name: p.name })) } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: 'Repuestos Suzuki', item: SITE + '/suzuki' },
      { '@type': 'ListItem', position: 3, name: t.plural + ' Suzuki', item: SITE + '/suzuki/' + t.slug },
      ...(m ? [{ '@type': 'ListItem', position: 4, name: 'Suzuki ' + nomM, item: url }] : []) ] },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
  ];
  const body = `<div class="breadcrumb"><a href="/">Inicio</a> › <a href="/suzuki">Repuestos Suzuki</a> › ${m ? `<a href="/suzuki/${t.slug}">${esc(t.plural)} Suzuki</a> › ${esc(nomM)}` : esc(t.plural) + ' Suzuki'}</div>
<h1>${esc(sujeto)} ${usad}</h1>
<p class="md-cta"><a class="md-wa" href="${esc(wa)}" target="_blank" rel="noopener">Consultar por WhatsApp</a><a class="md-tel" href="tel:+${WA}">Llamar</a><span>Respondemos Lun a Vie 10:00-18:00 y Sáb 10:00-15:30.</span></p>
<p class="md-lead">${ps.length ? `Hay <b>${ps.length} ${esc(t.plural.toLowerCase())} Suzuki${m ? ' ' + esc(nomM) : ''}</b> ${t.fem ? 'publicadas' : 'publicados'}${precios.length ? ' desde <b>' + clp(precios[0]) + '</b>' : ''}, ` : `Consulte por ${esc(t.uno.toLowerCase())} Suzuki${m ? ' ' + esc(nomM) : ''} por WhatsApp: `}repuestos usados originales retirados de autos en desarme en Desarmaduría Saravia, Av. Lo Blanco 1072, La Pintana. ${esc(garantia)} Envío a todo Chile por Starken, Chilexpress, Blue Express, TVP o Varmontt. También conocido como: ${esc(t.sin.join(', '))}.</p>
${!m && porModelo.length ? `<h2>${esc(t.plural)} Suzuki por modelo</h2><div class="md-models">${porModelo.map(({ mm, n }) => `<a href="/suzuki/${t.slug}/${mm.slug}">${esc(t.uno)} Suzuki ${esc(mm.nombre.split(' /')[0])}<span>${n.length} ${t.fem ? 'publicada' : 'publicado'}${n.length === 1 ? '' : 's'} · desde ${clp(Math.min(...n.map((p) => Number(p.price_sale))))}</span></a>`).join('')}</div>` : ''}
${lista.length ? `<h2>${esc(sujeto)} disponibles</h2><div class="md-grid">${lista.slice(0, 120).map(tarjeta).join('')}</div>` : `<p class="md-lead">Ahora no hay ${t.fem ? 'publicadas' : 'publicados'}. Envíenos foto del padrón y del número de parte de su pieza por WhatsApp y le avisamos cuando ingrese uno a desarme.</p>`}
<div class="md-faq" style="margin-top:2rem"><h2>Preguntas frecuentes</h2>${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>
<p style="margin-top:1.5rem">${m ? `<a class="btn-primary" href="/suzuki/${m.slug}">Todos los repuestos Suzuki ${esc(nomM)}</a> ` : ''}<a class="btn-primary" href="/suzuki">Repuestos Suzuki por modelo</a></p>
<p class="md-upd">Actualizado automáticamente desde nuestro inventario: ${new Date().toLocaleDateString('es-CL', { timeZone: 'America/Santiago' })}.</p>`;
  return page({ title, desc, url, ld, body, robots: ps.length >= (m ? 1 : 2) ? 'index,follow' : 'noindex,follow' });
}


// Páginas por código de motor: /suzuki/motor-m16a. La gente busca "motor m16a", "culata k12m".
// Solo afirma lo que está en la base: repuestos publicados y autos que hemos desarmado con ese motor.
const MOTORES = [
  { slug: 'motor-m16a', code: 'M16A', cc: '1.6' },
  { slug: 'motor-k12m', code: 'K12M', cc: '1.2' },
  { slug: 'motor-k10b', code: 'K10B', cc: '1.0' },
  { slug: 'motor-f8d', code: 'F8D', cc: '0.8' },
  { slug: 'motor-j20a', code: 'J20A', cc: '2.0' },
];
const tieneCodigo = (txt, code) => new RegExp('\\b' + code + '\\b', 'i').test(String(txt || ''));

async function motorPage(e) {
  const [rs, vehs] = await Promise.all([
    repuestosSuzuki(),
    api('vehiculos?select=modelo,motor,transmision,anio_desde,anio_hasta&marca=ilike.suzuki&motor=ilike.*' + e.code + '*&order=anio_desde.asc'),
  ]);
  const ps = rs.filter((p) => tieneCodigo(motorDe(p), e.code) || tieneCodigo(p.name, e.code));
  const visto = new Set();
  const versiones = vehs.filter((v) => { const k = [String(v.modelo).toLowerCase(), v.anio_desde, v.anio_hasta, v.transmision].join('|'); if (visto.has(k)) return false; visto.add(k); return true; });
  const modelosTxt = [...new Set(versiones.map((v) => 'Suzuki ' + v.modelo + (anios(v) ? ' ' + anios(v) : '')))];
  const url = SITE + '/suzuki/' + e.slug;
  const motores = ps.filter((p) => esPieza(PIEZAS[0], p));
  const conFoto = ps.filter((p) => realImgs(p.images).length);
  const lista = conFoto.concat(ps.filter((p) => !realImgs(p.images).length));
  const tipos = PIEZAS.map((t) => ({ t, n: ps.filter((p) => esPieza(t, p)) })).filter((x) => x.n.length);
  const precioMotor = motores.map((p) => Number(p.price_sale)).filter((n) => n > 0).sort((a, b) => a - b);
  const title = `Motor Suzuki ${e.code} ${e.cc} usado y repuestos${precioMotor.length ? ' desde ' + clp(precioMotor[0]) : ''} | Desarmaduría Saravia`;
  const desc = `Motor ${e.code} ${e.cc} Suzuki y ${ps.length} repuestos de ese motor${modelosTxt.length ? ' sacados de ' + modelosTxt.slice(0, 3).join(', ') : ''}. Garantía 7 días (excepto eléctricos). Envío a todo Chile.`;
  const wa = 'https://wa.me/' + WA + '?text=' + encodeURIComponent('Hola, busco repuestos para motor Suzuki ' + e.code + '.\nN° de parte de mi pieza (o foto del padrón): \nPieza: ');
  const faq = [
    [`¿En qué autos venía el motor ${e.code}?`, modelosTxt.length ? `En nuestros desarmes, el motor ${e.code} venía en: ${modelosTxt.join('; ')}. Hay versiones del mismo código con diferencias (por ejemplo con o sin VVT), así que confirme con foto del padrón y del número de parte de su pieza antes de comprar.` : `Confirme con foto del padrón y del número de parte de su pieza por WhatsApp: hay versiones del mismo código con diferencias.`],
    [`¿Cuánto cuesta un motor ${e.code} usado?`, precioMotor.length ? `Los motores ${e.code} publicados van desde ${clp(precioMotor[0])}. El precio depende de si es motor completo, sin accesorios o medio motor.` : `Ahora no hay motor ${e.code} completo publicado; consúltelo por WhatsApp y le avisamos cuando entre uno a desarme.`],
    ['¿Tiene garantía?', 'Los repuestos mecánicos (motor, culata, block, cigüeñal y demás) tienen garantía de funcionamiento de 7 días. Las piezas eléctricas y electrónicas (sensores, bobinas, computador, alternador, motor de partida) no incluyen garantía comercial voluntaria adicional; su estado y las pruebas realizadas se informan antes de la compra, sin limitar sus derechos legales.'],
    ['¿Dónde están?', 'Desarmaduría Saravia, Av. Lo Blanco 1072, La Pintana, Santiago. Retiro en el local o envío a todo Chile por Starken, Chilexpress, Blue Express, TVP o Varmontt.'],
  ];
  const ld = [
    { '@context': 'https://schema.org', ...STORE },
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Repuestos motor Suzuki ' + e.code, url, description: desc, isPartOf: { '@id': SITE + '/#store' },
      mainEntity: { '@type': 'ItemList', numberOfItems: lista.length, itemListElement: lista.slice(0, 50).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + '/repuesto/' + p.slug, name: p.name })) } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: 'Repuestos Suzuki', item: SITE + '/suzuki' },
      { '@type': 'ListItem', position: 3, name: 'Motor ' + e.code, item: url } ] },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
  ];
  const body = `<div class="breadcrumb"><a href="/">Inicio</a> › <a href="/suzuki">Repuestos Suzuki</a> › Motor ${esc(e.code)}</div>
<h1>Motor Suzuki ${esc(e.code)} ${esc(e.cc)}: motor usado y repuestos</h1>
<p class="md-cta"><a class="md-wa" href="${esc(wa)}" target="_blank" rel="noopener">Consultar por WhatsApp</a><a class="md-tel" href="tel:+${WA}">Llamar</a><span>Lun a Vie 10:00-18:00 · Sáb 10:00-15:30</span></p>
<p class="md-lead">${ps.length ? `Hay <b>${ps.length} repuestos</b> del motor ${esc(e.code)} publicados` : `Consulte por repuestos del motor ${esc(e.code)} por WhatsApp`}${modelosTxt.length ? `, sacados de ${esc(modelosTxt.slice(0, 4).join(', '))}` : ''}. Repuestos usados originales de autos en desarme en Desarmaduría Saravia, La Pintana. Garantía de funcionamiento de 7 días en piezas mecánicas.</p>
${tipos.length ? `<h2>Repuestos del motor ${esc(e.code)} por tipo</h2><div class="md-stats">${tipos.slice(0, 12).map(({ t, n }) => `<div><b>${n.length}</b>${esc(t.plural)}</div>`).join('')}</div>` : ''}
${lista.length ? `<h2>Publicados</h2><div class="md-grid">${lista.slice(0, 120).map(tarjeta).join('')}</div>` : ''}
<div class="md-faq" style="margin-top:2rem"><h2>Preguntas frecuentes</h2>${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>
<p style="margin-top:1.5rem"><a class="btn-primary" href="/suzuki/motores">Todos los motores Suzuki</a> <a class="btn-primary" href="/suzuki">Repuestos Suzuki por modelo</a></p>
<p class="md-upd">Actualizado automáticamente desde nuestro inventario: ${new Date().toLocaleDateString('es-CL', { timeZone: 'America/Santiago' })}.</p>`;
  return page({ title, desc, url, ld, body, robots: ps.length >= 3 ? 'index,follow' : 'noindex,follow' });
}

exports.handler = async (event) => {
  const slug = String(event.path || '').replace(/^.*\/suzuki\/?/, '').replace(/\/$/, '').toLowerCase();
  const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=600, stale-while-revalidate=3600', 'Netlify-CDN-Cache-Control': 'public, durable, s-maxage=600, stale-while-revalidate=3600' };
  try {
    if (!slug) return { statusCode: 200, headers, body: await indice() };
    const [a, b] = slug.split('/');
    const mo = MOTORES.find((x) => x.slug === a);
    if (mo) return { statusCode: 200, headers, body: await motorPage(mo) };
    const t = PIEZAS.find((x) => x.slug === a);
    if (t) {
      const mm = b ? MODELOS.find((x) => x.slug === b) : null;
      if (b && !mm) return { statusCode: 301, headers: { Location: '/suzuki/' + t.slug }, body: '' };
      return { statusCode: 200, headers, body: await pieza(t, mm) };
    }
    const m = MODELOS.find((x) => x.slug === slug);
    if (!m) return { statusCode: 301, headers: { Location: '/suzuki' }, body: '' };
    return { statusCode: 200, headers, body: await modelo(m) };
  } catch (e) {
    console.error('modelo', slug, e);
    return { statusCode: 500, headers: { 'Content-Type': 'text/plain' }, body: 'error' };
  }
};

exports.MODELOS = MODELOS;
exports.PIEZAS = PIEZAS;
exports.tarjetasAutos = tarjetasAutos;
exports.seccionConsulta = seccionConsulta;

const HEADER = "<header class=\"header\"><div class=\"container header-inner\"><div class=\"header-brands\"><a href=\"/\" class=\"brand-link brand-saravia\" aria-label=\"Desarmaduría Saravia — Venta de repuestos multimarca\"><span class=\"brand-saravia-plate\"><img src=\"/img/logo/desarmaduria-saravia.svg\" alt=\"Desarmaduría Saravia — Venta de repuestos multimarca\" width=\"52\" height=\"34\"></span><span class=\"brand-indicator\" aria-hidden=\"true\"></span></a></div><div class=\"header-actions\"><a href=\"https://wa.me/56953817335?text=Hola%2C%20tengo%20una%20consulta%20sobre%20un%20repuesto\" class=\"btn-wa-header\" target=\"_blank\" rel=\"noopener\"><span class=\"wa-full\"><svg class=\"i\" aria-hidden=\"true\"><use href=\"/img/i.svg#wa\"/></svg> Consultar por WhatsApp</span><span class=\"wa-short\"><svg class=\"i\" aria-hidden=\"true\"><use href=\"/img/i.svg#wa\"/></svg> WhatsApp</span></a></div></div></header>\n<nav class=\"nav\"><div class=\"container\"><button class=\"nav-toggle\" onclick=\"document.getElementById('nl').classList.toggle('open')\" aria-label=\"Menú\"><svg class=\"i\" aria-hidden=\"true\"><use href=\"/img/i.svg#menu\"/></svg> Menú</button><ul class=\"nav-list\" id=\"nl\"><li><a href=\"/catalogo\">Catálogo</a></li><li><a href=\"/vehiculos-en-desarme\">Autos en desarme</a></li><li><a href=\"/como-comprar\">Cómo comprar</a></li><li><a href=\"/envios\">Envíos</a></li><li><a href=\"/sucursales\">Sucursales</a></li><li><a href=\"/opiniones\">Opiniones</a></li></ul></div></nav>";
const FOOTER = "<section class=\"cta-final\"><div class=\"container\"><h2>¿Tiene el modelo, el año y la pieza?</h2><p>Escríbanos por WhatsApp con foto del padrón y del número de parte de su pieza y le respondemos.</p><a href=\"https://wa.me/56953817335?text=Hola%2C%20tengo%20una%20consulta%20sobre%20un%20repuesto\" class=\"btn-primary btn-lg\" target=\"_blank\" rel=\"noopener\">&#128172; Consultar por WhatsApp</a></div></section>\n<footer class=\"footer\"><div class=\"container footer-grid\"><div class=\"footer-col\"><h4>Desarmaduría Saravia</h4><p>Desarmaduría multimarca en La Pintana: repuestos usados originales de autos 2008 en adelante. Más stock en Suzuki; también Chevrolet, Hyundai, Kia, Audi, Peugeot, Mitsubishi, DFSK y Jeep.</p></div><div class=\"footer-col\"><h4>Catálogo</h4><ul><li><a href=\"/suzuki\">Repuestos Suzuki por modelo</a></li><li><a href=\"/catalogo\">Catálogo completo</a></li><li><a href=\"/vehiculos-en-desarme\">Vehículos en Desarme</a></li></ul></div><div class=\"footer-col\"><h4>Información</h4><ul><li><a href=\"/garantias\">Condiciones y Devoluciones</a></li><li><a href=\"/envios\">Envíos a Todo Chile</a></li><li><a href=\"/metodos-de-pago\">Métodos de Pago</a></li><li><a href=\"/faq\">Preguntas Frecuentes</a></li><li><a href=\"/sucursales\">Sucursales en La Pintana</a></li><li><a href=\"/desarmaduria-santiago\">Desarmaduría en Santiago</a></li><li><a href=\"/opiniones\">Opiniones de clientes</a></li></ul></div><div class=\"footer-col\"><h4>Contacto</h4><p>&#128205; Av. Lo Blanco 1072, La Pintana</p><p>&#128172; <a href=\"https://wa.me/56953817335\">+56 9 5381 7335</a></p><p>&#128336; Lun–Vie 10:00–18:00 · Sáb 10:00–15:30</p></div></div><div class=\"footer-bottom\"><div class=\"container\"><p>&#169; 2026 Desarmaduría Saravia.</p></div></div></footer>";
const WAFLOAT = "<a href=\"https://wa.me/56953817335?text=Hola%2C%20tengo%20una%20consulta%20sobre%20un%20repuesto\" class=\"wa-float\" target=\"_blank\" rel=\"noopener\" aria-label=\"WhatsApp\">&#128172;</a>";
exports.repuestosSuzuki = repuestosSuzuki;
exports.deModelo = deModelo;
exports.MOTORES = MOTORES;
exports.tieneCodigo = tieneCodigo;
exports.motorDe = motorDe;

// Compartido con marca.js (páginas multimarca).
Object.assign(exports, { mini, imgAttrs, page, STORE, tarjeta, realImgs, clp, esc, anios, aniosRango, api, motorDe, SITE, WA, H, SUPABASE_URL });

exports.handler = envolver(exports.handler);
