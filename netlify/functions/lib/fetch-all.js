// Supabase (PostgREST) devuelve como máximo 1000 filas por consulta, aunque se pida limit=5000.
// Con más de 1000 productos, el feed, el sitemap y llms-full perdían los últimos.
// fetchAll pide de a 1000 con offset hasta traer todo. `url` es la URL completa sin limit/offset.
//
// Caché en memoria (SV-0128, cuota de Supabase): cada página /suzuki/<pieza>/<modelo> bajaba la lista
// completa de repuestos Suzuki (~800 filas) y los robots recorren muchas páginas seguidas. Una función
// "tibia" de Netlify reutiliza el módulo, así que guardamos el resultado por URL durante `ttlMs`
// (5 min por defecto) y compartimos la misma consulta si llegan dos pedidos a la vez.
// Solo se guardan respuestas completas y correctas; un error no queda en caché.
// Las páginas ya quedan 10 min en la caché de Netlify, así que el retraso extra es marginal.
// El cobro no depende de esto: Webpay y Mercado Pago revalidan el stock en el servidor.
const PAGE = 1000;
const TTL_MS = 5 * 60 * 1000;
const MAX_ENTRADAS = 20;
const cache = new Map(); // url → { t, p: Promise<rows> }

async function descargar(base, headers, max) {
  const sep = base.includes('?') ? '&' : '?';
  const out = [];
  for (let offset = 0; offset < max; offset += PAGE) {
    const r = await fetch(base + sep + 'limit=' + PAGE + '&offset=' + offset, { headers });
    if (!r.ok) {
      if (offset === 0) { const e = new Error('Supabase ' + r.status + ': ' + (await r.text())); e.status = r.status; throw e; }
      throw new Error('Supabase ' + r.status + ' en offset ' + offset);
    }
    const rows = await r.json();
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

// Quita limit y offset de la URL. La versión anterior usaba un regex que, con "limit=..&offset=..",
// solo quitaba limit y dejaba offset=0 pegado: cada página volvía a pedir la primera.
function sinPaginacion(url) {
  const i = url.indexOf('?');
  if (i < 0) return url;
  const q = url.slice(i + 1).split('&').filter((s) => s && !/^(limit|offset)=/.test(s));
  return url.slice(0, i) + (q.length ? '?' + q.join('&') : '');
}

async function fetchAll(url, headers, { max = 20000, ttlMs = TTL_MS } = {}) {
  const base = sinPaginacion(url);
  if (!(ttlMs > 0)) return descargar(base, headers, max);
  const clave = base + '|' + max;
  const ahora = Date.now();
  const hit = cache.get(clave);
  if (hit && ahora - hit.t < ttlMs) return (await hit.p).slice();
  const p = descargar(base, headers, max);
  cache.set(clave, { t: ahora, p });
  if (cache.size > MAX_ENTRADAS) cache.delete(cache.keys().next().value);
  try {
    return (await p).slice();
  } catch (e) {
    if (cache.get(clave) && cache.get(clave).p === p) cache.delete(clave);
    throw e;
  }
}

function _limpiarCache() { cache.clear(); }

module.exports = { fetchAll, _limpiarCache };
