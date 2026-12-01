// Supabase (PostgREST) devuelve como máximo 1000 filas por consulta, aunque se pida limit=5000.
// Con más de 1000 productos, el feed, el sitemap y llms-full perdían los últimos.
// fetchAll pide de a 1000 con offset hasta traer todo. `url` es la URL completa sin limit/offset.
const PAGE = 1000;

async function fetchAll(url, headers, { max = 20000 } = {}) {
  const base = url.replace(/([?&])(limit|offset)=\d+&?/g, '$1').replace(/[?&]$/, '');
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

module.exports = { fetchAll };
