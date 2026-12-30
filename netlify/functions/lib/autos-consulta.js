/**
 * Autos en desarme y piezas que se pueden consultar aunque todavía no tengan precio publicado.
 *
 * Por qué: un auto recién ingresado no tiene piezas con precio. Antes su ficha salía "noindex", fuera del
 * sitemap y fuera de llms-full.txt: Google y los asistentes de IA no sabían que ese auto estaba en desarme.
 * Aquí se arma una lista de piezas SIN precio y SIN afirmar stock: solo "puede consultar esta pieza".
 *
 * Reglas (Emir):
 *   - nunca se muestra un precio de una pieza que no está publicada;
 *   - lo vendido, reservado o no disponible no se ofrece;
 *   - no se escribe "disponible": la disponibilidad, el estado y el precio se confirman por WhatsApp.
 */
const { fetchAll } = require('./fetch-all');

const SUPABASE_URL = 'https://zlyforhywunqhitrdreo.supabase.co';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpseWZvcmh5d3VucWhpdHJkcmVvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE4MDMyNzUsImV4cCI6MjA5NzM3OTI3NX0.jQs_DTUWevii5dxjFSHVcRGrtT0XnKfoLkkxB9BuJAw';
const H = { apikey: KEY, Authorization: 'Bearer ' + KEY };
const SITE = 'https://desarmaduriasaravia.cl';

// Con menos piezas que esto, la ficha sin precios es contenido pobre: no se indexa ni se lista.
const MIN_CONSULTA = 10;

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const llano = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const fuera = (p) => /vendid|no_disponible|reservad/i.test(p.part_status || '') || /^QA-/i.test(p.sku || '');
const publicada = (p) => p.is_active === true && Number(p.price_sale) > 0 && !fuera(p);

// Nombre de la pieza sin el auto: del catálogo o, si no tiene, lo que va antes de la marca
// ("Alternador Suzuki S-Cross 1.6 M16A 2017-2021" -> "Alternador"). Sin marca en el nombre no se usa.
function nombrePieza(p, marca) {
  if (p.part_catalog && p.part_catalog.pieza) return String(p.part_catalog.pieza).trim();
  const n = String(p.name || '');
  const i = marca ? n.toLowerCase().indexOf(' ' + String(marca).toLowerCase() + ' ') : -1;
  if (i < 3) return '';
  return n.slice(0, i).replace(/\s*\((c\/u|par|juego)\)\s*$/i, '').trim();
}

// Función pura: filas de products de un auto -> [{ sistema, piezas: [nombre] }], en el orden del catálogo.
function agruparConsulta(filas, marca) {
  const noVan = new Set();
  for (const p of filas) if (publicada(p) || fuera(p)) { const k = llano(nombrePieza(p, marca)); if (k) noVan.add(k); }
  const grupos = new Map();
  const vistos = new Set(noVan);
  const orden = (p) => (p.part_catalog && Number(p.part_catalog.orden)) || 9999;
  for (const p of filas.slice().sort((a, b) => orden(a) - orden(b))) {
    if (publicada(p) || fuera(p)) continue;
    const n = nombrePieza(p, marca);
    const k = llano(n);
    if (!k || vistos.has(k)) continue;
    vistos.add(k);
    const s = (p.part_catalog && p.part_catalog.sistema) || p.category || 'Otros repuestos';
    if (!grupos.has(s)) grupos.set(s, []);
    grupos.get(s).push(n);
  }
  return [...grupos].map(([sistema, piezas]) => ({ sistema, piezas }));
}
const contar = (grupos) => (grupos || []).reduce((s, g) => s + g.piezas.length, 0);

// vehs: [{ id, marca }] -> Map id -> grupos. Si la consulta falla devuelve un Map vacío: la página sale sin la lista.
async function piezasPorConsultar(vehs) {
  const ids = [...new Set(vehs.map((v) => v.id).filter(Boolean))].sort((a, b) => a - b);
  const out = new Map();
  if (!ids.length) return out;
  const filas = await fetchAll(SUPABASE_URL + '/rest/v1/products?select=sku,vehiculo_id,name,category,is_active,price_sale,part_status,part_catalog(pieza,sistema,orden)&deleted_at=is.null&vehiculo_id=in.(' + ids.join(',') + ')&order=vehiculo_id.asc,id.asc', H);
  const porAuto = new Map();
  for (const f of filas) { if (!porAuto.has(f.vehiculo_id)) porAuto.set(f.vehiculo_id, []); porAuto.get(f.vehiculo_id).push(f); }
  for (const v of vehs) if (porAuto.has(v.id)) out.set(v.id, agruparConsulta(porAuto.get(v.id), v.marca));
  return out;
}

const aniosDe = (v) => (v.anio_desde ? v.anio_desde + (v.anio_hasta && v.anio_hasta !== v.anio_desde ? '-' + v.anio_hasta : '') : '');
// "Suzuki S-Cross 1.6 M16A 2021"; si el modelo ya trae el código del motor no se repite.
function nombreAuto(v) {
  const cod = String(v.motor || '').split(/\s+/)[0];
  return [v.marca, v.modelo, cod && String(v.modelo || '').toUpperCase().includes(cod.toUpperCase()) ? '' : v.motor, aniosDe(v)].filter(Boolean).join(' ');
}
const enDesarme = (vs) => vs.filter((v) => v.is_active !== false && v.en_desarme === true && v.slug);
const urlAuto = (v) => SITE + '/vehiculo?slug=' + encodeURIComponent(v.slug);

const NOTA = 'Le confirmamos por WhatsApp si la pieza sigue en el auto, su estado (con fotos o video) y el precio antes de comprar.';
// Lista de piezas por sistema, en texto corrido (sin precio).
const htmlGrupos = (grupos) => grupos.map((g) => `<h3 style="font-size:1rem;margin:1rem 0 .25rem">${esc(g.sistema)}</h3><p style="margin:0;line-height:1.6;color:#333">${esc(g.piezas.join(', '))}.</p>`).join('\n');

module.exports = { MIN_CONSULTA, NOTA, agruparConsulta, contar, piezasPorConsultar, nombreAuto, nombrePieza, aniosDe, enDesarme, urlAuto, htmlGrupos };
