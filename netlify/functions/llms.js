/**
 * /llms.txt en vivo: el archivo llms.txt del repo (textos fijos) más el bloque "Hoy en el desarme",
 * que sale de la base. Así un auto que entra hoy aparece solo, sin editar el archivo.
 * Redirect en netlify.toml: /llms.txt -> /.netlify/functions/llms (force).
 * Si la base falla, se entrega el archivo fijo tal cual (nunca un error) y sin guardarlo en la caché larga.
 */
const fs = require('fs');
const path = require('path');
const { fetchAll } = require('./lib/fetch-all');
const { MIN_CONSULTA, contar, piezasPorConsultar, nombreAuto, enDesarme, urlAuto } = require('./lib/autos-consulta');

const SUPABASE_URL = 'https://zlyforhywunqhitrdreo.supabase.co';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpseWZvcmh5d3VucWhpdHJkcmVvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE4MDMyNzUsImV4cCI6MjA5NzM3OTI3NX0.jQs_DTUWevii5dxjFSHVcRGrtT0XnKfoLkkxB9BuJAw';
const H = { apikey: KEY, Authorization: 'Bearer ' + KEY };
const clp = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('es-CL');
const INICIO = '<!-- hoy:inicio -->';
const FIN = '<!-- hoy:fin -->';

let FIJO = null;
function fijo() {
  if (FIJO) return FIJO;
  for (const c of [path.join(__dirname, 'llms.txt'), path.join(process.cwd(), 'llms.txt'), path.join(__dirname, '..', '..', 'llms.txt')]) {
    try { FIJO = fs.readFileSync(c, 'utf8'); return FIJO; } catch (e) { /* siguiente */ }
  }
  return null;
}

async function bloqueHoy() {
  const [vs, ps] = await Promise.all([
    fetchAll(SUPABASE_URL + '/rest/v1/vehiculos?select=id,slug,marca,modelo,motor,transmision,anio_desde,anio_hasta,color,en_desarme,is_active&is_active=eq.true&order=id.desc', H),
    fetchAll(SUPABASE_URL + '/rest/v1/products?select=vehiculo_id,price_sale,part_status&is_active=eq.true&deleted_at=is.null&price_sale=gt.0&stock=gt.0&slug=not.is.null&order=id.asc', H),
  ]);
  const venta = ps.filter((p) => p.part_status !== 'vendida' && p.part_status !== 'no_disponible');
  const porAuto = new Map();
  for (const p of venta) { const a = porAuto.get(p.vehiculo_id) || { n: 0, min: Infinity }; a.n++; a.min = Math.min(a.min, Number(p.price_sale)); porAuto.set(p.vehiculo_id, a); }
  const autos = enDesarme(vs);
  const consulta = await piezasPorConsultar(autos.filter((v) => !porAuto.has(v.id)));
  const marcas = [...new Set(vs.map((v) => v.marca).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  const L = ['## Hoy en el desarme (en vivo, ' + new Date().toLocaleDateString('es-CL', { timeZone: 'America/Santiago' }) + ')', '',
    '- Repuestos publicados con precio: ' + venta.length + '. Lista completa en [llms-full.txt](https://desarmaduriasaravia.cl/llms-full.txt).',
    '- Marcas con repuestos o autos en desarme: ' + marcas.join(', ') + '.', '',
    'Autos en desarme, los últimos ingresos primero:', ''];
  for (const v of autos) {
    const a = porAuto.get(v.id);
    const n = contar(consulta.get(v.id));
    if (!a && n < MIN_CONSULTA) continue;
    L.push('- [' + nombreAuto(v) + '](' + urlAuto(v) + '): ' + [v.transmision ? v.transmision.toLowerCase() : '', v.color ? 'color ' + v.color.toLowerCase() : ''].filter(Boolean).concat(a ? a.n + (a.n === 1 ? ' repuesto' : ' repuestos') + ' con precio desde ' + clp(a.min) : 'piezas sin precio publicado, se consultan por WhatsApp').join(', ') + '.');
  }
  return L.join('\n');
}

exports.handler = async () => {
  const base = fijo();
  const headers = { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'all' };
  if (!base) return { statusCode: 500, headers, body: 'llms.txt no encontrado' };
  const limpio = (t) => t.replace(INICIO + '\n', '').replace(FIN + '\n', '');
  const i = base.indexOf(INICIO);
  const j = base.indexOf(FIN);
  try {
    if (i < 0 || j < i) throw new Error('llms.txt sin marcas hoy:inicio / hoy:fin');
    const hoy = await bloqueHoy();
    return { statusCode: 200, headers: { ...headers, 'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400' }, body: base.slice(0, i) + hoy + '\n' + base.slice(j + FIN.length + 1) };
  } catch (e) {
    console.error('llms', e.message);
    return { statusCode: 200, headers: { ...headers, 'Cache-Control': 'no-store' }, body: limpio(base) };
  }
};
