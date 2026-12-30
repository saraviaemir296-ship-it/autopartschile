/**
 * Sitemap dinámico de repuestos (/repuesto/<slug>) y fichas de vehículos.
 * Redirect: /sitemap-repuestos.xml -> /.netlify/functions/sitemap-repuestos
 */
const SUPABASE_URL = 'https://zlyforhywunqhitrdreo.supabase.co';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpseWZvcmh5d3VucWhpdHJkcmVvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE4MDMyNzUsImV4cCI6MjA5NzM3OTI3NX0.jQs_DTUWevii5dxjFSHVcRGrtT0XnKfoLkkxB9BuJAw';
const SITE = 'https://desarmaduriasaravia.cl';
const H = { apikey: KEY, Authorization: 'Bearer ' + KEY };
const { fetchAll } = require('./lib/fetch-all');
const { MODELOS, repuestosSuzuki, deModelo, MOTORES, tieneCodigo, motorDe } = require('./modelo');
const { PIEZAS, esPieza } = require('./lib/piezas-suzuki');
const { urlsMultimarca } = require('./marca');
const { MIN_CONSULTA, contar, piezasPorConsultar, enDesarme } = require('./lib/autos-consulta');
const x = (s) => String(s).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));

exports.handler = async () => {
  try {
    const [ps, vs, suz] = await Promise.all([
      fetchAll(SUPABASE_URL + '/rest/v1/products?select=slug,updated_at,part_status,stock,vehiculo_id&is_active=eq.true&deleted_at=is.null&price_sale=gt.0&slug=not.is.null&order=updated_at.desc,id.asc', H).catch(() => []),
      fetch(SUPABASE_URL + '/rest/v1/vehiculos?select=id,slug,marca,en_desarme,updated_at&is_active=eq.true&slug=not.is.null', { headers: H }).then((r) => (r.ok ? r.json() : [])),
      repuestosSuzuki(),
    ]);
    const multi = await urlsMultimarca().catch(() => ['/repuestos']);
    const urls = [];
    // Listados (marca, modelo, tipo de pieza) sin lastmod: no hay una fecha real de su último cambio y poner la
    // fecha de hoy en cada visita es inventarla (Google deja de confiar en el lastmod de todo el sitemap). Las fichas
    // de repuesto y de vehículo sí llevan su updated_at (SV-0189).
    // Solo páginas que se indexan (mismo criterio que modelo.js): tipo de pieza con 2+ repuestos,
    // pieza + modelo con 1+ (ej. /suzuki/motores/swift). Las vacías van con noindex y no se listan.
    const piezaUrls = [];
    for (const t of PIEZAS) {
      const deT = suz.filter((p) => esPieza(t, p));
      if (deT.length >= 2) piezaUrls.push('/suzuki/' + t.slug);
      for (const m of MODELOS) if (deT.some((p) => deModelo(p, m))) piezaUrls.push('/suzuki/' + t.slug + '/' + m.slug);
    }
    for (const e of MOTORES) if (suz.filter((p) => tieneCodigo(motorDe(p), e.code) || tieneCodigo(p.name, e.code)).length >= 3) piezaUrls.push('/suzuki/' + e.slug);
    for (const u of ['/suzuki', ...MODELOS.map((m) => '/suzuki/' + m.slug)]) urls.push(`<url><loc>${x(SITE + u)}</loc><changefreq>daily</changefreq><priority>0.9</priority></url>`);
    for (const u of multi) urls.push(`<url><loc>${x(SITE + u)}</loc><changefreq>daily</changefreq><priority>${u.split('/').length > 3 ? '0.8' : '0.9'}</priority></url>`);
    for (const u of piezaUrls) urls.push(`<url><loc>${x(SITE + u)}</loc><changefreq>daily</changefreq><priority>${u.split('/').length > 3 ? '0.8' : '0.9'}</priority></url>`);
    // Vehículos con al menos una pieza con precio, o en desarme con piezas para consultar (mismo criterio que vehiculo.js).
    const conPiezas = new Set(ps.filter((p) => p.vehiculo_id && p.part_status !== 'vendida' && p.part_status !== 'no_disponible' && p.stock > 0).map((p) => p.vehiculo_id));
    const sinPrecio = enDesarme(vs).filter((v) => !conPiezas.has(v.id));
    const consulta = await piezasPorConsultar(sinPrecio).catch((e) => { console.error('sitemap consulta', e.message); return new Map(); });
    for (const v of vs.filter((x) => conPiezas.has(x.id) || contar(consulta.get(x.id)) >= MIN_CONSULTA)) urls.push(`<url><loc>${x(SITE + '/vehiculo?slug=' + encodeURIComponent(v.slug))}</loc>${v.updated_at ? `<lastmod>${v.updated_at.slice(0, 10)}</lastmod>` : ''}<changefreq>daily</changefreq><priority>0.8</priority></url>`);
    for (const p of ps) {
      if (p.part_status === 'vendida' || p.part_status === 'no_disponible' || !(p.stock > 0)) continue;
      urls.push(`<url><loc>${x(SITE + '/repuesto/' + p.slug)}</loc>${p.updated_at ? `<lastmod>${p.updated_at.slice(0, 10)}</lastmod>` : ''}<changefreq>weekly</changefreq><priority>0.7</priority></url>`);
    }
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, s-maxage=3600' },
      body: '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls.join('\n') + '\n</urlset>\n',
    };
  } catch (e) {
    console.error('sitemap-repuestos', e);
    return { statusCode: 500, body: 'error' };
  }
};
