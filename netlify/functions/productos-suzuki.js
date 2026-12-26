/**
 * Lista de repuestos Suzuki publicados, compartida por todas las páginas /suzuki/<pieza>/<modelo>.
 * Antes cada render de esas páginas (cientos al día, una por URL distinta) descargaba la misma
 * lista completa desde Supabase. Ahora la lista sale de la caché de Netlify (durable, 10 min):
 * Supabase se consulta como máximo una vez cada 10 minutos para todo el sitio.
 * Misma frescura que antes (las páginas ya cacheaban 10 min). SV-0349.
 */
const SUPABASE_URL = 'https://zlyforhywunqhitrdreo.supabase.co';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpseWZvcmh5d3VucWhpdHJkcmVvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE4MDMyNzUsImV4cCI6MjA5NzM3OTI3NX0.jQs_DTUWevii5dxjFSHVcRGrtT0XnKfoLkkxB9BuJAw';
const { fetchAll } = require('./lib/fetch-all');

const Q = 'products?select=sku,name,slug,price_sale,images,oem_number,part_status,stock,vehicle_compatibility' +
  '&is_active=eq.true&deleted_at=is.null&price_sale=gt.0&slug=not.is.null' +
  '&or=(vehicle_compatibility->>make.ilike.suzuki,name.ilike.*suzuki*)&order=updated_at.desc,id.asc';

exports.Q = Q;
exports.handler = async () => {
  try {
    const rows = await fetchAll(SUPABASE_URL + '/rest/v1/' + Q, { apikey: KEY, Authorization: 'Bearer ' + KEY });
    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=0',
        'Netlify-CDN-Cache-Control': 'public, durable, s-maxage=600, stale-while-revalidate=3600',
        'X-Robots-Tag': 'noindex',
      },
      body: JSON.stringify(rows),
    };
  } catch (e) {
    return { statusCode: 502, headers: { 'Cache-Control': 'no-store' }, body: JSON.stringify({ error: 'no_disponible' }) };
  }
};
