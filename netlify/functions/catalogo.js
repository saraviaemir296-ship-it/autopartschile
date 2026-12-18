/**
 * Catálogo para el buscador de la web (js/apc-store.js), servido desde la caché de Netlify.
 * Antes cada visita al inicio o al catálogo bajaba los ~1.000 productos directo desde Supabase
 * (~800 KB por visita) y eso hacía pasarse del límite de transferencia de Supabase.
 * Ahora Supabase se consulta como máximo una vez cada 10 minutos; las visitas leen la copia en caché.
 * Devuelve exactamente las mismas filas que pedía el navegador, para no cambiar nada del buscador.
 */
const SUPABASE_URL = 'https://zlyforhywunqhitrdreo.supabase.co';
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpseWZvcmh5d3VucWhpdHJkcmVvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE4MDMyNzUsImV4cCI6MjA5NzM3OTI3NX0.jQs_DTUWevii5dxjFSHVcRGrtT0XnKfoLkkxB9BuJAw';
const { fetchAll } = require('./lib/fetch-all');

const Q = 'products?select=sku,name,slug,price_sale,images,category,part_status,stock,brand,vehicle_compatibility,created_at,oem_number,tags,vehiculos(marca,modelo,anio_desde,anio_hasta,motor)' +
  '&is_active=eq.true&deleted_at=is.null&price_sale=gt.0&stock=gt.0&sku=not.like.QA-*&order=created_at.desc,id.desc';

exports.handler = async () => {
  try {
    const rows = await fetchAll(SUPABASE_URL + '/rest/v1/' + Q, { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY });
    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
        'Netlify-CDN-Cache-Control': 'public, durable, s-maxage=600, stale-while-revalidate=3600',
        'X-Robots-Tag': 'noindex',
      },
      body: JSON.stringify(rows),
    };
  } catch (e) {
    return { statusCode: 502, headers: { 'Cache-Control': 'no-store' }, body: JSON.stringify({ error: 'catalogo_no_disponible' }) };
  }
};
