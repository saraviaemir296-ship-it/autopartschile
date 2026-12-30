/**
 * Página de repuesto renderizada en el servidor (SEO y buscadores con IA): /repuesto/<slug>
 * Netlify redirect: /repuesto/* -> /.netlify/functions/repuesto
 * Solo lee columnas públicas (anon). Sin foto real no se inventa imagen.
 */
const SUPABASE_URL = 'https://zlyforhywunqhitrdreo.supabase.co';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpseWZvcmh5d3VucWhpdHJkcmVvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE4MDMyNzUsImV4cCI6MjA5NzM3OTI3NX0.jQs_DTUWevii5dxjFSHVcRGrtT0XnKfoLkkxB9BuJAw';
const SITE = 'https://desarmaduriasaravia.cl';
const WA = '56953817335';
const HEADER = "<header class=\"header\"><div class=\"container header-inner\"><div class=\"header-brands\"><a href=\"/\" class=\"brand-link brand-saravia\" aria-label=\"Desarmaduría Saravia — Venta de repuestos multimarca\"><span class=\"brand-saravia-plate\"><img src=\"/img/logo/desarmaduria-saravia.svg\" alt=\"Desarmaduría Saravia — Venta de repuestos multimarca\" width=\"52\" height=\"34\"></span><span class=\"brand-indicator\" aria-hidden=\"true\"></span></a></div><div class=\"header-actions\"><a href=\"https://wa.me/56953817335?text=Hola%2C%20tengo%20una%20consulta%20sobre%20un%20repuesto\" class=\"btn-wa-header\" target=\"_blank\" rel=\"noopener\"><span class=\"wa-full\"><svg class=\"i\" aria-hidden=\"true\"><use href=\"/img/i.svg#wa\"/></svg> Consultar por WhatsApp</span><span class=\"wa-short\"><svg class=\"i\" aria-hidden=\"true\"><use href=\"/img/i.svg#wa\"/></svg> WhatsApp</span></a></div></div></header>\n<nav class=\"nav\"><div class=\"container\"><button class=\"nav-toggle\" onclick=\"document.getElementById('nl').classList.toggle('open')\" aria-label=\"Menú\"><svg class=\"i\" aria-hidden=\"true\"><use href=\"/img/i.svg#menu\"/></svg> Menú</button><ul class=\"nav-list\" id=\"nl\"><li><a href=\"/catalogo\">Catálogo</a></li><li><a href=\"/vehiculos-en-desarme\">Autos en desarme</a></li><li><a href=\"/como-comprar\">Cómo comprar</a></li><li><a href=\"/envios\">Envíos</a></li><li><a href=\"/sucursales\">Sucursales</a></li><li><a href=\"/opiniones\">Opiniones</a></li></ul></div></nav>";
const FOOTER = "<section class=\"cta-final\"><div class=\"container\"><h2>¿Tiene el modelo, el año y la pieza?</h2><p>Escríbanos por WhatsApp. Le respondemos en horario de atención.</p><a href=\"https://wa.me/56953817335?text=Hola%2C%20tengo%20una%20consulta%20sobre%20un%20repuesto\" class=\"btn-primary btn-lg\" target=\"_blank\" rel=\"noopener\">&#128172; Consultar por WhatsApp</a></div></section>\n<footer class=\"footer\"><div class=\"container footer-grid\"><div class=\"footer-col\"><h4>Desarmaduría Saravia</h4><p>Desarmaduría multimarca en La Pintana: repuestos usados originales de autos 2008 en adelante. Más stock en Suzuki; también Chevrolet, Hyundai, Kia, Audi, Peugeot, Mitsubishi, DFSK y Jeep.</p><div class=\"footer-social\"><a href=\"https://instagram.com/desarmaduria.saravia\" target=\"_blank\" rel=\"noopener\">Instagram</a><a href=\"https://facebook.com/desarmaduria.multimarcas.cyc\" target=\"_blank\" rel=\"noopener\">Facebook</a></div></div><div class=\"footer-col\"><h4>Catálogo</h4><ul><li><a href=\"/catalogo\">Repuestos Suzuki</a></li><li><a href=\"/vehiculos-en-desarme\">Vehículos en Desarme</a></li><li><a href=\"/catalogo#kia\">Repuestos Kia</a></li><li><a href=\"/catalogo#hyundai\">Repuestos Hyundai</a></li><li><a href=\"/catalogo#chevrolet\">Repuestos Chevrolet</a></li></ul></div><div class=\"footer-col\"><h4>Información</h4><ul><li><a href=\"/garantias\">Condiciones y Devoluciones</a></li><li><a href=\"/envios\">Envíos a Todo Chile</a></li><li><a href=\"/metodos-de-pago\">Métodos de Pago</a></li><li><a href=\"/como-comprar\">Cómo Comprar</a></li><li><a href=\"/por-que-elegirnos\">¿Por qué Elegirnos?</a></li><li><a href=\"/faq\">Preguntas Frecuentes</a></li><li><a href=\"/sucursales\">Sucursales en La Pintana</a></li><li><a href=\"/desarmaduria-santiago\">Desarmaduría en Santiago</a></li><li><a href=\"/opiniones\">Opiniones de clientes</a></li></ul></div><div class=\"footer-col\"><h4>Contacto</h4><p>&#128205; Av. Lo Blanco 1072, La Pintana</p><p>&#128205; Guacolda 2050, La Pintana</p><p>&#128172; <a href=\"https://wa.me/56953817335\">+56 9 5381 7335</a></p><p>&#128336; Lun–Vie 10:00–18:00 · Sáb 10:00–15:30</p></div></div><div class=\"footer-bottom\"><div class=\"container\"><p>&#169; 2026 Desarmaduría Saravia. Todos los derechos reservados.</p></div></div></footer>";
const WAFLOAT = "<a href=\"https://wa.me/56953817335?text=Hola%2C%20tengo%20una%20consulta%20sobre%20un%20repuesto\" class=\"wa-float\" target=\"_blank\" rel=\"noopener\" aria-label=\"WhatsApp\">&#128172;</a>";

const H = { apikey: KEY, Authorization: 'Bearer ' + KEY };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clp = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('es-CL');
const abs = (u) => (/^https?:\/\//.test(u) ? u : SITE + (u.startsWith('/') ? '' : '/') + u);

// Foto liviana: /img/x.jpg -> /img/x-t.webp (480px) o -m.webp (1000px), creadas con scripts/miniaturas.py.
// Si la miniatura no existe, onerror vuelve a la foto original.
const mini = (u, s) => { const m = String(u || '').match(/^((?:https:\/\/desarmaduriasaravia\.cl)?\/img\/.+)\.(?:jpe?g|png)(?:\?.*)?$/i); return m ? `${m[1]}-${s}.webp` : u; };
const imgAttrs = (u, s) => { const w = mini(u, s); return w === u ? `src="${esc(u)}"` : `src="${esc(w)}" onerror="this.onerror=null;this.src='${esc(u)}'"`; };
const { marcarFallo, envolver } = require('./lib/sin-cache-si-falla');
const APCRef = require('./lib/apc-ref.js');
const realImgs = (a) => (Array.isArray(a) ? a : []).filter((u) => typeof u === 'string' && u && !/favicon|placeholder|logo/i.test(u)).map(abs);
const jsStr = (s) => JSON.stringify(String(s)).replace(/</g, '\\u003c');

// Las descripciones de la base se escribieron en "tú" y algunas eléctricas dicen "sin garantía posventa".
// Se normalizan al mostrarlas (no se toca la base): trato de "usted" y, en piezas eléctricas, sin esa frase.
const USTED = [[/\bConfirma con\b/g, 'Confirme con'], [/\bconfirma con\b/g, 'confirme con'], [/\bVerifica con\b/g, 'Verifique con'], [/\bverifica con\b/g, 'verifique con'], // guardian: tuteo-ok (tabla que convierte "tú" a "usted")
  [/\bEscríbenos\b/g, 'Escríbanos'], [/\bescríbenos\b/g, 'escríbanos'], [/\bMándanos\b/g, 'Mándenos'], [/\bmándanos\b/g, 'mándenos'], [/\bEnvíanos\b/g, 'Envíenos'], [/\benvíanos\b/g, 'envíenos'],
  [/\bPregúntanos\b/g, 'Pregúntenos'], [/\bpregúntanos\b/g, 'pregúntenos'], [/\bTe (mandamos|enviamos|confirmamos|respondemos|ayudamos)\b/g, 'Le $1'], [/\bte (mandamos|enviamos|confirmamos|respondemos|ayudamos)\b/g, 'le $1'],
  [/\bantes de que compres\b/g, 'antes de que compre'], [/\bsi compras\b/g, 'si compra'], [/\bTu (pieza|auto|vehículo|patente|compra|repuesto)\b/g, 'Su $1'], [/\btu (pieza|auto|vehículo|patente|compra|repuesto)\b/g, 'su $1'],
  [/\bConfirma tu\b/g, 'Confirme su'], [/\bconfirma tu\b/g, 'confirme su'], [/\bTu (año|tablero|motor|modelo|versión|número)\b/g, 'Su $1'], [/\btu (año|tablero|motor|modelo|versión|número)\b/g, 'su $1']]; // guardian: tuteo-ok
function textoCliente(t, elec) {
  let s = String(t || '');
  for (const [re, rep] of USTED) s = s.replace(re, rep);
  if (elec) s = s
    .replace(/\bno tiene garant[ií]a posventa y /gi, '')
    .replace(/^[ \t]*Garant[ií]a:\s*Sin garant[ií]a posventa(?:\s*\([^)\n]*\))?\.?[ \t]*/gim, '')
    .replace(/\s*[,;:]?\s*\(?sin garant[ií]a posventa(?:\s*\([^)\n]*\))?\)?(?=\s*[,.;)\n]|$)/gi, '')
    .replace(/[,;:]\s*(?=[.\n]|$)/g, '').replace(/\.\.(?!\.)/g, '.');
  return s;
}

async function api(path) {
  const r = await fetch(SUPABASE_URL + '/rest/v1/' + path, { headers: H });
  if (!r.ok) { marcarFallo(); return []; }
    return r.json();
}

function vehText(p, v) {
  if (v) return [v.marca, v.modelo, v.motor, v.anio_desde ? (v.anio_desde + (v.anio_hasta && v.anio_hasta !== v.anio_desde ? '-' + v.anio_hasta : '')) : ''].filter(Boolean).join(' ');
  const c = p.vehicle_compatibility;
  if (!c) return '';
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.filter((x) => typeof x === 'string').join(', ');
  return [c.make, c.model, c.engine, c.years || c.year].filter(Boolean).join(' ');
}


// Extrae números de parte (OEM) de textos como "17700-68K10 (17700M68K10)" o "71741M83P00 o 71741M75L00"
function oemList(raw) {
  if (!raw) return [];
  const toks = String(raw).toUpperCase().match(/\b[0-9A-Z]{1,12}(?:-[0-9A-Z]{1,8}){0,3}\b/g) || [];
  const out = [];
  for (const t of toks) {
    const d = t.replace(/-/g, '');
    if (d.length < 7 || d.length > 15 || (d.match(/\d/g) || []).length < 4 || /[A-Z]{4,}/.test(d)) continue;
    if (!out.includes(t)) out.push(t);
  }
  return out;
}
function oemVariants(list) {
  const v = [];
  for (const o of list) {
    const d = o.replace(/-/g, '');
    [o, d].forEach((x) => { if (!v.includes(x)) v.push(x); });
  }
  return v.slice(0, 10);
}
function alsoList(comp) {
  return comp && Array.isArray(comp.also) ? comp.also.filter((x) => typeof x === 'string' && x.length < 120).slice(0, 8) : [];
}

exports.handler = async (event) => {
  const slug = decodeURIComponent((event.path || '').replace(/^.*\/repuesto\//, '').replace(/\/$/, ''));
  if (!slug || !/^[a-z0-9-]{3,200}$/.test(slug)) return notFound();
  const rows = await api('products?select=id,sku,name,slug,description,brand,category,vehicle_compatibility,price_sale,stock,images,oem_number,warranty,part_status,vehiculo_id,seo_title,meta_description,condicion,lado,updated_at&is_active=eq.true&deleted_at=is.null&slug=eq.' + encodeURIComponent(slug) + '&limit=1');
  const p = rows[0];
  if (!p) return notFound(slug);
  // SV-0192: las consultas que dependen solo de la pieza van en paralelo (antes eran 4 viajes seguidos a la base).
  // Vehículo y relacionados fallan igual que antes (la ficha no se arma); las dos de fotos son opcionales.
  const foto0 = Array.isArray(p.images) && typeof p.images[0] === 'string' ? p.images[0] : '';
  const oemTok = String(p.oem_number || '').split(/[\s,;\/()+:]+/).map((t) => t.replace(/[^A-Za-z0-9-]/g, '')).find((t) => t.replace(/-/g, '').length >= 7 && /\d/.test(t));
  const [vs, relRows, otras, rf] = await Promise.all([
    p.vehiculo_id ? api('vehiculos?select=id,slug,marca,modelo,motor,anio_desde,anio_hasta,is_active&id=eq.' + p.vehiculo_id) : [],
    p.vehiculo_id ? api('products?select=name,slug,price_sale&is_active=eq.true&deleted_at=is.null&price_sale=gt.0&slug=not.is.null&stock=gt.0&part_status=not.in.(vendida,no_disponible)&vehiculo_id=eq.' + p.vehiculo_id + '&id=neq.' + p.id + '&order=name.asc&limit=12') : [],
    foto0 ? api('products?select=id&is_active=eq.true&deleted_at=is.null&id=neq.' + p.id + '&images=cs.' + encodeURIComponent(JSON.stringify([foto0])) + '&limit=1').catch(() => null) : null,
    oemTok ? api('ref_fotos?select=fuente,image_url,page_url,licencia,licencia_url,autor&estado=eq.encontrada&oem=eq.' + encodeURIComponent(oemTok) + '&limit=1').catch(() => null) : null,
  ]);
  const v = (vs && vs[0]) || null;
  const related = relRows || [];
  const veh = vehText(p, v);
  const modelName = (v && v.modelo) || (p.vehicle_compatibility && !Array.isArray(p.vehicle_compatibility) && typeof p.vehicle_compatibility === 'object' && p.vehicle_compatibility.model) || '';
  const nameHasVeh = !!modelName && p.name.toLowerCase().includes(String(modelName).toLowerCase());
  // No repetir el vehículo si el nombre ya trae todas sus palabras (ej. "Motor ... M16A 1.6 Suzuki" + "Suzuki M16A 1.6").
  const lowName = p.name.toLowerCase();
  const vehYaEnNombre = !!veh && String(veh).toLowerCase().split(/[\s·\-–]+/).filter((t) => t.length >= 2).every((t) => lowName.includes(t));
  const h1 = nameHasVeh || vehYaEnNombre || !veh ? p.name : p.name + ' ' + veh;
  const imgs = realImgs(p.images);
  // ¿La primera foto la usa otra pieza activa? (fotos generales del auto: tablero, frontal...)
  const fotoCompartida = Array.isArray(otras) && otras.length > 0;
  // Imagen de referencia: foto libre por N° de parte si existe (tabla ref_fotos); si no, ilustración del tipo de pieza.
  const ref = APCRef.info(p);
  const refFoto = (rf && rf[0]) || null;
  const refDatos = [p.oem_number ? 'N° de parte ' + p.oem_number : '', p.brand || '', (v && v.modelo) || ''].filter(Boolean).join(' · ');
  const refHtml = refFoto
    ? `<figure class="rp-ref"><span class="rp-ref-tag">Foto de referencia</span><img src="${esc(refFoto.image_url)}" alt="${esc('Foto de referencia del N° de parte ' + oemTok + ' (no es la unidad en venta)')}" loading="lazy"><figcaption><b>Foto de referencia del mismo N° de parte.</b> No es la unidad que vendemos. ${esc(refDatos)}<br>Foto: ${esc(refFoto.autor || '')} · <a href="${esc(refFoto.licencia_url || refFoto.page_url)}" target="_blank" rel="noopener nofollow">${esc(refFoto.licencia || 'licencia libre')}</a> · <a href="${esc(refFoto.page_url)}" target="_blank" rel="noopener nofollow">${esc(refFoto.fuente || 'fuente')}</a></figcaption></figure>`
    : `<figure class="rp-ref"><span class="rp-ref-tag">Imagen referencial</span><img class="rp-ref-ilu" src="${ref.src}" alt="${esc(ref.alt)}" loading="lazy" width="600" height="600"><figcaption><b>Ilustración del tipo de pieza: ${esc(ref.etiqueta)}.</b> No es la foto del repuesto real. ${esc(refDatos)}</figcaption></figure>`;
  const price = Math.round(Number(p.price_sale) || 0);
  // Contraste con el original nuevo (metadata.precio_nuevo_cl, cargado por Emir): solo si es al menos 15% más caro.
  // OJO (8-dic): metadata NO es legible por el sitio público (trae VIN, precios internos). Mientras no exista una columna pública
  // para el precio del original nuevo, el contraste queda apagado; incluir metadata en el select deja TODAS las fichas en 404.
  const md = p.metadata && typeof p.metadata === 'object' ? p.metadata : {};
  const nuevoCl = Math.round(Number(md.precio_nuevo_cl) || 0);
  const ahorro = nuevoCl > price * 1.15 && price > 0 ? nuevoCl - price : 0;
  const ahorroPct = ahorro ? Math.round((ahorro / nuevoCl) * 100) : 0;
  // SV-0217: un vehículo completo no se despacha como repuesto (sin despacho gratis ni courier).
  const esVehiculo = /veh[ií]culo completo/i.test(p.category || '');
  const sold = p.part_status === 'vendida' || p.part_status === 'no_disponible' || !(p.stock > 0) || !(price > 0);
  const enVeh = p.part_status === 'en_vehiculo';
  const url = SITE + '/repuesto/' + p.slug;
  const oems = oemList(p.oem_number);
  const oemVars = oemVariants(oems);
  const baseTitle = p.seo_title && p.seo_title.length > 20 ? p.seo_title : h1 + ' usado original';
  const title = baseTitle + (oems[0] && !baseTitle.toUpperCase().replace(/-/g, '').includes(oems[0].replace(/-/g, '')) ? ' · OEM ' + oems[0] : '') + ' | Desarmaduría Saravia';
  const desc = p.meta_description || ('Compra ' + h1 + ' original usado a ' + clp(price) + '. Repuesto revisado, pago con Webpay y despacho a todo Chile o retiro en La Pintana.');
  const vehUrl = v && v.is_active && v.slug ? SITE + '/vehiculo?slug=' + encodeURIComponent(v.slug) : null;
  const brandName = (v && v.marca) || p.brand || '';
  const hasWarranty = /^garant/i.test(p.warranty || '');
  // Textos genéricos antiguos de la base ("sin garantía posventa", "se prueba antes de la entrega") se muestran con el
  // texto aprobado el 10-12-2026: sin garantía comercial voluntaria adicional, sin limitar derechos legales y sin afirmar
  // pruebas que no constan. Los textos particulares (p. ej. un defecto declarado) se muestran tal cual.
  const GENERICO_ANTIGUO = /^(sin garantía posventa \((pieza eléctrica(\/electrónica)?|espejo, carrocería)\)\. (venía funcionando en el vehículo y )?se (prueba|revisa) antes de la entrega( y se envía video)?\.|se prueba antes de la entrega\.?|pieza eléctrica(\/electrónica)? usada: su estado y las pruebas realizadas se informan antes de la compra\.)$/i;
  const warrantyText = !p.warranty ? 'Sin garantía comercial voluntaria adicional (repuesto usado).'
    : GENERICO_ANTIGUO.test(p.warranty.trim()) ? 'Sin garantía comercial voluntaria adicional; su estado y las pruebas realizadas se informan antes de la compra. Esto no limita los derechos que le correspondan por ley.'
    : p.warranty;
  // Sin garantía no siempre es pieza eléctrica: los espejos (carrocería) también se venden sin garantía posventa.
  // Compromiso particular de la ficha (p. ej. devolución en 3 días o defecto declarado): se muestra tal cual, nunca
  // se reemplaza por el texto genérico de pieza eléctrica.
  const garantiaParticular = !!p.warranty && !hasWarranty && !GENERICO_ANTIGUO.test(p.warranty.trim());
  const elecNoWarranty = !hasWarranty && !garantiaParticular && !/espejo|carrocer/i.test(p.warranty || '');
  // Señales para cerrar la compra: solo datos reales de la ficha y políticas vigentes.
  const stockN = Number(p.stock) || 0;
  const cierre = [];
    // Solo se afirma que la foto es de la pieza cuando el archivo lleva el nombre de la ficha;
    // las fotos generales del auto (tablero, frontal...) las comparten varias piezas.
    const fotoPropia = imgs[0] && !fotoCompartida;
    if (fotoPropia) cierre.push(['Las fotos son de esta misma pieza, no de catálogo.']);
    else if (imgs[0]) cierre.push(['Algunas fotos son del vehículo de origen. Pídanos por WhatsApp la foto de la pieza.']);
  if (elecNoWarranty) cierre.push(['Su estado y las pruebas realizadas se informan antes de la compra.']);
  else if (hasWarranty) cierre.push([warrantyText + '.']);
  cierre.push([price >= 40000 ? 'Despacho GRATIS en Santiago (2 a 4 días hábiles o sábado). ¿Lo necesita mañana? Al otro día hábil desde $5.000.' : 'Santiago: al otro día hábil desde $5.000, o económico más barato. Regiones: envío por pagar.']);
  cierre.push([price > 300000 ? 'Envío protegido: grabamos la pieza y el embalaje antes de cerrar la caja, le enviamos el seguimiento por WhatsApp y a regiones viaja con valor declarado.' : 'Envío protegido: grabamos la pieza y el embalaje antes de cerrar la caja y le enviamos el seguimiento y la foto del bulto por WhatsApp.']);
  cierre.push(['Pago seguro con Webpay o Mercado Pago. Transferencia: 5% de descuento.']);
  const comp = p.vehicle_compatibility && typeof p.vehicle_compatibility === 'object' && !Array.isArray(p.vehicle_compatibility) ? p.vehicle_compatibility : null;
  const also = alsoList(comp);
  const compMain = comp && comp.make && comp.model ? [comp.make, comp.model, comp.engine, comp.transmission, comp.years].filter(Boolean).join(' ') : '';
  const faq = [
    ['¿Este repuesto sirve para mi auto?', 'Proviene de un ' + (veh || 'vehículo del mismo modelo') + '.' + (p.oem_number ? ' Su número de parte original (OEM) es ' + p.oem_number + ': si coincide con el de su pieza, es compatible.' : '') + ' Para confirmar la compatibilidad, envíenos por WhatsApp una foto del padrón de su vehículo y una foto de su pieza con el número de parte antes de comprar.'],
    ...(oems.length ? [['¿Cuál es el número de parte (OEM)?', 'El número de parte original es ' + oems.join(' / ') + '.' + (oemVars.some((x) => !oems.includes(x)) ? ' También se escribe ' + oemVars.filter((x) => !oems.includes(x)).join(', ') + '.' : '') + ' Compárelo con el número grabado o etiquetado en su pieza.']] : []),
    ...(compMain ? [['¿Con qué modelos es compatible?', 'Sirve para ' + compMain + (also.length ? '; también para ' + also.join('; ') : '') + '. Confírmelo con una foto del padrón y del número de parte de su pieza por WhatsApp antes de comprar.']] : []),
    [elecNoWarranty ? '¿Cómo sé que la pieza funciona?' : '¿Tiene garantía?', hasWarranty ? 'Sí: ' + warrantyText + '. La garantía cubre el funcionamiento de la pieza; no cubre daños por instalación.' : elecNoWarranty ? 'Es una pieza eléctrica o electrónica usada: no incluye garantía comercial voluntaria adicional; su estado y las pruebas realizadas se informan antes de la compra. Esto no limita los derechos que le correspondan por ley. Si la pieza que recibe no es la publicada, se la cambiamos o le reembolsamos el dinero.' : 'No: ' + warrantyText + ' Si la pieza que recibe no es la publicada, se la cambiamos o le reembolsamos el dinero.'],
    ['¿Cuánto cuesta y cómo pago?', 'Cuesta ' + clp(price) + '. Puede pagar con Webpay (débito o crédito) en la web, Mercado Pago, transferencia o efectivo en el local.'],
    ['¿Hacen envíos?', 'Sí, despachamos a todo Chile por Starken, Chilexpress, Blue Express, TVP o Varmontt. También puede retirar en Av. Lo Blanco 1072, La Pintana, Santiago (lunes a viernes 10:00 a 18:00, sábado 10:00 a 15:30).'],
  ];

  const validez = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  // Desde cuándo rige el precio publicado: la última actualización de la ficha (Search Console pide validFrom en offers).
  const vigenteDesde = (p.updated_at ? String(p.updated_at) : new Date().toISOString()).slice(0, 10);
  const vehLd = (nombre, make, model, engine, years) => ({
    '@type': 'Vehicle', name: nombre,
    ...(make ? { brand: { '@type': 'Brand', name: make }, manufacturer: { '@type': 'Organization', name: make } } : {}),
    ...(model ? { model } : {}),
    ...(engine ? { vehicleEngine: { '@type': 'EngineSpecification', name: engine } } : {}),
    ...(years ? { productionDate: String(years) } : {}),
  });
  const vehYears = v && v.anio_desde ? (v.anio_desde + (v.anio_hasta && v.anio_hasta !== v.anio_desde ? '-' + v.anio_hasta : '')) : (comp && (comp.years || comp.year)) || '';
  const compatLd = [
    ...(compMain ? [vehLd(compMain, comp.make, comp.model, comp.engine, comp.years || comp.year)] : []),
    ...(veh && !compMain ? [vehLd(veh, v && v.marca, v && v.modelo, v && v.motor, vehYears)] : []),
    ...also.map((a) => vehLd(a)),
  ];
  const resumenIa = [
    h1 + ' es un repuesto ' + (p.condicion === 'nuevo' ? 'nuevo' : 'original usado') + (veh ? ' retirado de un ' + veh : '') + '.',
    compMain || also.length ? 'Sirve para ' + [compMain, ...also].filter(Boolean).join(' y ') + '.' : '',
    oems.length ? 'Su número de parte OEM es ' + oems.join(' / ') + '.' : '',
    'Cuesta ' + clp(price) + ' y ' + (sold ? 'ya no está disponible.' : enVeh ? 'está disponible (todavía montado en el vehículo; se desmonta al confirmar la compra).' : 'está disponible, desmontado y listo para despacho.'),
    hasWarranty ? 'Tiene ' + warrantyText.toLowerCase() + '.' : elecNoWarranty ? 'Es pieza eléctrica usada: no incluye garantía comercial voluntaria adicional; su estado y las pruebas realizadas se informan antes de la compra. Esto no limita los derechos que le correspondan por ley.' : warrantyText,
    'Lo vende Desarmaduría Saravia (desarmaduriasaravia.cl), La Pintana, Santiago; despacho a todo Chile o retiro en el local.',
  ].filter(Boolean).join(' ');
  const ld = [{
    '@context': 'https://schema.org', '@type': 'Product', '@id': url + '#producto', name: h1, sku: p.sku, url, inLanguage: 'es-CL',
    description: p.description ? textoCliente(p.description, elecNoWarranty) : desc, category: p.category || 'Repuestos de autos', disambiguatingDescription: resumenIa,
    ...(imgs.length ? { image: imgs.slice(0, 5) } : {}),
    ...(oems[0] ? { mpn: oems[0], productID: 'oem:' + oems[0] } : {}),
    ...(oemVars.length ? { keywords: [p.name, ...oemVars, compMain, ...also].filter(Boolean).join(', ') } : {}),
    // Lado y N° de parte juntos: antes el segundo additionalProperty pisaba al primero y se perdía el lado.
    ...((p.lado || oemVars.length) ? { additionalProperty: [
      ...(p.lado ? [{ '@type': 'PropertyValue', name: 'Lado', value: p.lado }] : []),
      ...(oemVars.length ? [{ '@type': 'PropertyValue', name: 'Número de parte OEM', value: oemVars.join(', ') }] : []),
    ] } : {}),
    ...(compatLd.length ? { isAccessoryOrSparePartFor: compatLd } : {}),
    ...(brandName ? { brand: { '@type': 'Brand', name: brandName } } : {}),
    offers: {
      '@type': 'Offer', url, price, priceCurrency: 'CLP', validFrom: vigenteDesde, priceValidUntil: validez,
      itemCondition: p.condicion === 'nuevo' ? 'https://schema.org/NewCondition' : 'https://schema.org/UsedCondition',
      // Montada en el vehículo = disponible (se desmonta al confirmar, entrega en 0-2 días): InStock, no PreOrder.
      availability: sold ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
      inventoryLevel: { '@type': 'QuantitativeValue', value: sold ? 0 : Math.max(1, Number(p.stock) || 1) },
      areaServed: { '@type': 'Country', name: 'Chile' },
      acceptedPaymentMethod: ['http://purl.org/goodrelations/v1#ByBankTransferInAdvance', 'http://purl.org/goodrelations/v1#PaymentMethodCreditCard', 'http://purl.org/goodrelations/v1#Cash'],
      // Política de devolución = derecho a retracto (10 días, compras a distancia). La garantía voluntaria de 7 días
      // es otra cosa (funcionamiento) y no se declara como ventana de devolución.
      hasMerchantReturnPolicy: { '@type': 'MerchantReturnPolicy', applicableCountry: 'CL', returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow', merchantReturnDays: 10, returnMethod: 'https://schema.org/ReturnInStore', description: 'Derecho a retracto de 10 días desde la recepción en compras a distancia, cuando corresponda según la ley.' + (hasWarranty ? ' Aparte, ' + warrantyText.toLowerCase() + ' (garantía voluntaria).' : '') + ' Cambio o reembolso si la pieza recibida no es la publicada.' },
      ...(esVehiculo ? {} : {
        shippingDetails: [
          { '@type': 'OfferShippingDetails', shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'CL' }, deliveryTime: { '@type': 'ShippingDeliveryTime', handlingTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: 2, unitCode: 'DAY' }, transitTime: { '@type': 'QuantitativeValue', minValue: 1, maxValue: 5, unitCode: 'DAY' } }, description: 'Despacho a todo Chile por Starken, Chilexpress, Blue Express, TVP o Varmontt (costo según destino). En la Región Metropolitana, despacho económico gratis en compras desde $40.000. Retiro gratis en Av. Lo Blanco 1072, La Pintana.' },
        ],
      }),
      seller: {
        '@type': 'AutoPartsStore', '@id': SITE + '/#tienda', name: 'Desarmaduría Saravia', alternateName: 'AutopartsChile', url: SITE, telephone: '+56953817335',
        address: { '@type': 'PostalAddress', streetAddress: 'Av. Lo Blanco 1072', addressLocality: 'La Pintana', addressRegion: 'Región Metropolitana', addressCountry: 'CL' },
        openingHours: ['Mo-Fr 10:00-18:00', 'Sa 10:00-15:30'],
        sameAs: ['https://www.instagram.com/desarmaduria.saravia', 'https://www.facebook.com/profile.php?id=762247893633542', 'https://www.google.com/maps?cid=17947887919721508836'],
      },
    },
  }, {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: 'Vehículos en desarme', item: SITE + '/vehiculos-en-desarme' },
      ...(vehUrl ? [{ '@type': 'ListItem', position: 3, name: veh, item: vehUrl }] : []),
      { '@type': 'ListItem', position: vehUrl ? 4 : 3, name: p.name, item: url },
    ],
  }, {
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
  }];

  // SV-0340: consulta de compatibilidad con la patente o el VIN (lo escribe el cliente; no se guarda).
  const compatBase = `Hola, ¿esta pieza le sirve a mi auto? ${p.name} (código ${p.sku}).`;
  const waText = encodeURIComponent('Hola, quiero este repuesto: ' + h1 + ' (' + p.sku + ') a ' + clp(price) + '. Te mando foto del padrón y de mi pieza con el número de parte. ¿Me sirve y cuánto sale el envío a mi comuna?'); // guardian: tuteo-ok (mensaje que escribe el cliente)
  const facts = [
    ['Precio', clp(price)],
    ['Estado', sold ? 'Vendido / no disponible' : enVeh ? 'En el vehículo (se desmonta al confirmar su compra)' : 'Desmontado y listo para despacho'],
    ['Condición', 'Original usado, revisado'],
    veh ? ['Vehículo de origen', veh] : null,
    p.oem_number ? ['Número OEM', p.oem_number] : null,
    oemVars.length > 1 ? ['También se escribe', oemVars.join(' · ')] : null,
    compMain ? ['Compatible con', compMain + (also.length ? ' · ' + also.join(' · ') : '')] : null,
    ['Código interno', p.sku],
    elecNoWarranty ? ['Garantía voluntaria', 'No incluye garantía comercial voluntaria adicional (sin limitar derechos legales)'] : ['Garantía', warrantyText],
    ['Entrega', 'Despacho a todo Chile o retiro en Av. Lo Blanco 1072, La Pintana'],
    ['Pago', 'Webpay, Mercado Pago o transferencia'],
  ].filter(Boolean);

  const body = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(url)}">
<meta name="robots" content="${sold ? 'noindex,follow' : 'index,follow,max-snippet:-1,max-image-preview:large'}">
<meta property="og:site_name" content="Desarmaduría Saravia"><meta property="og:type" content="product"><meta property="og:title" content="${esc(h1)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}">${imgs[0] ? `<meta property="og:image" content="${esc(imgs[0])}">` : ''}
<meta property="product:price:amount" content="${price}"><meta property="product:price:currency" content="CLP">
<link rel="icon" type="image/png" href="/img/favicon.png"><link rel="stylesheet" href="/styles.css?v=20261228a">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<script async src="https://www.googletagmanager.com/gtag/js?id=G-TXKXWQCTZ1"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-TXKXWQCTZ1');gtag('event','view_item',{currency:'CLP',value:${price},items:[{item_id:${jsStr(p.sku)},item_name:${jsStr(p.name)},price:${price}}]});</script>
<style>
.rp{display:grid;grid-template-columns:1.05fr 1fr;gap:2rem;margin-top:1.2rem;align-items:start}@media(max-width:800px){.rp{grid-template-columns:1fr;gap:1.2rem}}
.rp-main{border-radius:14px;overflow:hidden;background:#f1f1f1;aspect-ratio:4/3;display:flex;align-items:center;justify-content:center;color:#999;font-weight:700}
.rp-main img{width:100%;height:100%;object-fit:cover}
.rp-fotos{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:.8rem;align-items:start}.rp-fotos.rp-solo-ref,.rp-fotos.rp-solo{grid-template-columns:minmax(0,1fr)}
.rp-real-tag,.rp-ref-tag{display:inline-block;font-size:.7rem;font-weight:800;letter-spacing:.04em;text-transform:uppercase;padding:.25rem .5rem;border-radius:6px;margin-bottom:.35rem}
.rp-real-tag{background:#0a7d3b;color:#fff}.rp-ref-tag{background:#111;color:#fff}
.rp-ref{margin:0}.rp-ref img{width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:12px;background:linear-gradient(160deg,#f6f7f9,#e6e9ee);display:block}.rp-ref img.rp-ref-ilu{object-fit:contain}
.rp-solo-ref .rp-ref img{aspect-ratio:4/3;max-height:420px}
.rp-ref figcaption{font-size:.74rem;line-height:1.35;color:#555;margin-top:.4rem}.rp-ref figcaption a{color:#555;text-decoration:underline}
.rp-ref-aviso{font-size:.85rem;color:#444;background:#fff8e1;border:1px solid #f1d98a;border-radius:8px;padding:.5rem .7rem;margin:.6rem 0 0}
@media(max-width:640px){.rp-fotos{grid-template-columns:minmax(0,3fr) minmax(0,2fr)}}
.rp-th{display:flex;gap:.5rem;margin-top:.6rem;flex-wrap:wrap}.rp-th img{width:64px;height:64px;object-fit:cover;border-radius:8px;cursor:pointer}
.rp h1{font-size:1.5rem;line-height:1.2;margin:.4rem 0 .6rem}.rp-price{font-size:2rem;font-weight:800;color:var(--red);margin:.4rem 0}.rp-nuevo{display:flex;flex-wrap:wrap;gap:.2rem .7rem;align-items:baseline;margin:-.2rem 0 .7rem;font-size:.95rem}.rp-nuevo b{opacity:.8}.rp-ahorro{background:#e7f6ec;color:#146c2e;font-weight:700;padding:.1rem .5rem;border-radius:6px}.rp-nuevo small{flex-basis:100%;opacity:.7;font-size:.78rem}
.rp-st{display:inline-block;font-size:.8rem;font-weight:700;padding:.25rem .6rem;border-radius:6px}.rp-st.ok{background:#e8f9ee;color:#15803d}.rp-st.veh{background:#fff4d6;color:#8a5a00}.rp-st.no{background:#eee;color:#666}
.rp-cta{display:flex;gap:.6rem;flex-wrap:wrap;margin:1rem 0}.rp-cta a,.rp-cta button{flex:1;min-width:170px;text-align:center;border:none;border-radius:10px;padding:.9rem 1rem;font-weight:800;font-size:.95rem;cursor:pointer;text-decoration:none}
.rp-add{background:#fff;color:var(--red);border:2px solid var(--red)!important}.rp-wa{background:#25D366;color:#fff}
.rp-cta .rp-buy{flex-basis:100%;background:var(--red);color:#fff;font-size:1.1rem;padding:1.05rem 1rem;box-shadow:0 6px 18px rgba(209,11,12,.25)}
.rp-resumen-w{background:#f7f7f8;border-left:3px solid var(--red);border-radius:0 10px 10px 0;padding:.65rem .85rem .5rem;margin:.2rem 0 1rem}.rp-resumen{font-size:.88rem;line-height:1.6;color:#555;margin:0;letter-spacing:.005em;text-wrap:pretty;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}.rp-resumen.open{display:block}.rp-mas{background:none;border:0;padding:.25rem 0 0;color:var(--red);font-weight:700;font-size:.82rem;cursor:pointer}
.rp-compat{display:flex;gap:.55rem;align-items:center;background:#f6f9ff;border:1px solid #d6e2f5;border-radius:10px;padding:.6rem .75rem;margin:0 0 .8rem;font-size:.85rem;color:#33475b;text-decoration:none;line-height:1.35}.rp-compat .i{width:20px;height:20px;flex:none;color:#1d4ed8}.rp-compat b{color:#1d4ed8}
.rp-compat-w{margin:0 0 .8rem}.rp-compat-w .rp-compat{margin:0;border-radius:10px 10px 0 0;border-bottom:0}.rp-pat{display:flex;flex-wrap:wrap;gap:.45rem;align-items:center;background:#f6f9ff;border:1px solid #d6e2f5;border-top:1px dashed #d6e2f5;border-radius:0 0 10px 10px;padding:.55rem .75rem}.rp-pat label{font-size:.8rem;font-weight:700;color:#33475b;flex-basis:100%}.rp-pat input{flex:1 1 9rem;min-width:0;font:inherit;font-size:1rem;text-transform:uppercase;letter-spacing:.06em;padding:.55rem .65rem;border:1.5px solid #c9d6ea;border-radius:8px;background:#fff}.rp-pat-go{flex:0 0 auto;background:#25D366;color:#fff;font-weight:800;font-size:.88rem;border-radius:8px;padding:.6rem .8rem;text-decoration:none;white-space:nowrap}.rp-pat small{flex-basis:100%;font-size:.72rem;color:#5b6b7c}
.rp-free{display:flex;align-items:center;gap:.45rem;font-size:.86rem;background:#fff8e6;border:1px solid #f4dc9c;color:#5c4400;border-radius:10px;padding:.5rem .7rem;margin:.1rem 0 .7rem}.rp-free.won{background:#effaf2;border-color:#bfe5c9;color:#1d4d2b}.rp-free .i{width:18px;height:18px;flex:none}
.rp-cierre{list-style:none;padding:0;margin:-.3rem 0 1rem;display:grid;gap:.35rem}.rp-cierre li{font-size:.86rem;color:#333;line-height:1.35;display:flex;gap:.45rem;align-items:flex-start}.rp-cierre li::before{content:"✓";color:#1a8f3c;font-weight:900}.rp-cierre li.urg{color:#b45309;font-weight:700}.rp-cierre li.urg::before{content:"●";color:#d97706}
.rp-sticky{display:none}@media(max-width:760px){.rp-sticky{position:fixed;left:0;right:0;bottom:0;z-index:250;display:flex;align-items:center;gap:.5rem;padding:.55rem .75rem calc(.55rem + env(safe-area-inset-bottom));background:#111;color:#fff;box-shadow:0 -4px 14px rgba(0,0,0,.3);transform:translateY(110%);transition:transform .2s}.rp-sticky.on{transform:none}.rp-sticky b{font-size:1.15rem;margin-right:auto}.rp-sticky a,.rp-sticky button{border:none;border-radius:8px;padding:.7rem .9rem;font-weight:700;font-size:.95rem;color:#fff;text-decoration:none;cursor:pointer}.rp-sticky .rs-buy{background:var(--red)}.rp-sticky .rs-wa{background:#25D366}body.rp-has-sticky .wa-float{bottom:5.2rem}}
.rp-facts{width:100%;border-collapse:collapse;margin:1rem 0;font-size:.9rem}.rp-facts th{text-align:left;color:#666;font-weight:600;padding:.45rem .4rem;width:38%;border-bottom:1px solid #eee}.rp-facts td{padding:.45rem .4rem;border-bottom:1px solid #eee}
.rp-rel{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:.7rem;margin-top:.8rem}.rp-rel a{background:#fff;border-radius:12px;padding:.6rem;text-decoration:none;color:#111;box-shadow:0 1px 6px rgba(0,0,0,.06);font-size:.85rem;font-weight:700}.rp-rel b{display:block;color:var(--red);margin-top:.3rem}
.rp-faq details{background:#fff;border-radius:10px;padding:.8rem 1rem;margin-bottom:.5rem;box-shadow:0 1px 4px rgba(0,0,0,.05)}.rp-faq summary{font-weight:700;cursor:pointer}
.rp-fav{position:static;width:auto;height:auto;border-radius:8px;padding:.55rem .9rem;gap:.4rem;font-size:.9rem;font-weight:700;color:#555;box-shadow:none;border:1.5px solid #ddd;background:#fff}.rp-fav.on{color:var(--red);border-color:var(--red)}
.rp-trust{display:grid;grid-template-columns:1fr 1fr;gap:.5rem;margin:1rem 0}.rp-trust div{background:#f7f7f7;border-radius:10px;padding:.65rem .75rem;display:flex;flex-direction:column;gap:.15rem}.rp-trust b{font-size:.85rem}.rp-trust span{font-size:.78rem;color:#555;line-height:1.35}.rp-trust a{color:var(--red);font-weight:700}
.rp-pasos{padding:.75rem .85rem;margin:0 0 1rem;background:#fff;border:1px solid #e3e7ec;border-radius:12px}.rp-pasos ol{list-style:none;counter-reset:p;padding:0;margin:.5rem 0 0;display:grid;gap:.55rem}.rp-pasos-t{font-weight:800;font-size:.92rem;margin:0 0 .1rem}.rp-pasos li{counter-increment:p;display:flex;gap:.6rem;align-items:flex-start;font-size:.85rem;line-height:1.4;color:#33404d}.rp-pasos li::before{content:counter(p);flex:none;width:1.45rem;height:1.45rem;border-radius:50%;background:var(--red);color:#fff;font-weight:800;font-size:.78rem;display:flex;align-items:center;justify-content:center}.rp-pasos b{color:#111}.rp-pasos a{color:var(--red);font-weight:700}
.rp-unica{display:flex;align-items:center;gap:.45rem;font-size:.86rem;color:#9a3412;background:#fff1e6;border:1px solid #fbc9a4;border-radius:10px;padding:.5rem .7rem;margin:.1rem 0 .6rem;line-height:1.35}.rp-unica b{color:#7c2d12}.rp-unica-dot{flex:none;width:9px;height:9px;border-radius:50%;background:#ea580c;animation:rpPulse 1.4s ease-in-out infinite}@keyframes rpPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.35;transform:scale(.7)}}@media(prefers-reduced-motion:reduce){.rp-unica-dot{animation:none}}.rp-sticky small{display:block;font-size:.68rem;font-weight:700;color:#fdba74}
.rp-google{display:inline-block;font-weight:700;font-size:.88rem;color:#111;text-decoration:underline;margin-bottom:.4rem}
</style></head><body>
${HEADER}
<section class="page-content"><div class="container">
<div class="breadcrumb"><a href="/">Inicio</a> › <a href="/vehiculos-en-desarme">Vehículos en Desarme</a>${vehUrl ? ` › <a href="${esc(vehUrl)}">${esc(veh)}</a>` : ''} › ${esc(p.name)}</div>
<div class="rp">
<div><div class="rp-fotos ${imgs[0] ? 'rp-solo' : 'rp-solo-ref'}">${imgs[0] ? `<div><span class="rp-real-tag">Foto real del repuesto</span><div class="rp-main"><img id="rpImg" ${imgAttrs(imgs[0], 'm')} alt="${esc(h1)}" fetchpriority="high" decoding="async" width="1000" height="750"></div></div>` : refHtml}</div>${imgs[0] ? '' : '<p class="rp-ref-aviso">Aún no cargamos la foto real de esta pieza. Solicítela por WhatsApp y se la enviamos antes de su compra.</p>'}
${imgs.length > 1 ? `<div class="rp-th">${imgs.map((u) => `<img ${imgAttrs(u, 't')} alt="${esc(h1)}" loading="lazy" decoding="async" width="160" height="120" data-full="${esc(mini(u, 'm'))}" data-orig="${esc(u)}">`).join('')}</div>` : ''}</div>
<div>
<span class="rp-st ${sold ? 'no' : enVeh ? 'veh' : 'ok'}">${sold ? 'No disponible' : enVeh ? 'En el vehículo · se desmonta al confirmar' : '✓ Desmontado · listo para despacho'}</span>
<h1>${esc(h1)}</h1>
<div class="rp-price">${clp(price)}</div>${ahorro && !sold ? `<div class="rp-nuevo"><span>Original nuevo: <b>${clp(nuevoCl)}</b></span><span class="rp-ahorro">Usted ahorra ${clp(ahorro)} (${ahorroPct}%)</span><small>Referencia: precio del mismo repuesto original nuevo en tiendas de repuestos originales. No es un precio anterior nuestro.</small></div>` : ''}${!sold && stockN === 1 ? '<div class="rp-unica"><span class="rp-unica-dot"></span><span><b>Única unidad.</b> Es una pieza usada: cuando se vende, no vuelve. Se la queda quien pague primero.</span></div>' : !sold && stockN > 1 && stockN <= 3 ? `<div class="rp-unica"><span class="rp-unica-dot"></span><span><b>Quedan ${stockN} unidades.</b></span></div>` : ''}
${sold || !(price > 0) ? '' : (price >= 40000 ? '<div class="rp-free won"><svg class=i aria-hidden=true><use href=/img/i.svg#truck></use></svg> <span><b>Despacho GRATIS en Santiago</b> · 2 a 4 días hábiles o sábado</span></div>' : `<div class="rp-free"><svg class=i aria-hidden=true><use href=/img/i.svg#truck></use></svg> <span>Agregue <b>${clp(40000 - price)}</b> más y el despacho en Santiago es <b>GRATIS</b></span></div>`)}
<div class="rp-cta"${enVeh && !sold ? ` data-apc-montada data-sku="${esc(p.sku)}" data-name="${esc(p.name)}"` : ''}>${sold ? '' : '<button class="rp-buy" type="button" id="rpBuyMain">Comprar ahora</button><button class="rp-add" type="button" id="rpAdd"><svg class=i aria-hidden=true><use href=/img/i.svg#cart></use></svg> Agregar al carrito</button>'}
<a class="rp-wa" target="_blank" rel="noopener" href="https://wa.me/${WA}?text=${waText}"><svg class=i aria-hidden=true><use href=/img/i.svg#wa></use></svg> Consultar por WhatsApp</a></div>
${sold ? '' : `<div class="rp-compat-w"><a class="rp-compat" target="_blank" rel="noopener" href="https://wa.me/${WA}?text=${encodeURIComponent(compatBase + ' Les mando foto del padrón y de mi pieza con el número de parte.')}"><svg class=i aria-hidden=true><use href=/img/i.svg#car></use></svg><span><b>¿Le sirve a su vehículo?</b> Escriba su patente y se lo confirmamos por WhatsApp antes de la compra. También puede enviarnos una foto del padrón.</span></a><div class="rp-pat" id="rpPat" data-base="${esc(compatBase)}"><label for="rpPatIn">Patente o VIN</label><input id="rpPatIn" type="text" inputmode="text" maxlength="20" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Ej: ABCD12" aria-describedby="rpPatAyuda"><a class="rp-pat-go" id="rpPatGo" target="_blank" rel="noopener" href="https://wa.me/${WA}?text=${encodeURIComponent(compatBase + ' Les mando foto del padrón y de mi pieza con el número de parte.')}">Confirmar por WhatsApp</a><small id="rpPatAyuda">La patente no se guarda en la web: va solo en su mensaje de WhatsApp.</small></div></div>`}
${sold ? '' : `<ul class="rp-cierre">${cierre.map((x) => `<li${x[1] ? ' class="urg"' : ''}>${esc(x[0])}</li>`).join('')}</ul>`}
${sold ? '' : `<div class="rp-pasos"${enVeh ? ' data-apc-montada-ocultar' : ''}><p class="rp-pasos-t">Cómo comprar en 3 pasos</p><ol><li><span><b>Confirme que le sirve.</b> ${oems.length ? 'Compare el número de parte ' + esc(oems[0]) + ' con el de su pieza, o e' : 'E'}nvíenos por WhatsApp una foto del padrón y se lo confirmamos.</span></li><li><span><b>Pague en línea.</b> Presione «Comprar ahora» y pague con Webpay o Mercado Pago. Si prefiere transferencia, tiene 5% de descuento.</span></li><li><span><b>Retire o reciba.</b> ${enVeh ? 'Desmontamos la pieza al confirmar el pago. ' : ''}Retiro en La Pintana o despacho a todo Chile; le avisamos por WhatsApp con el seguimiento. <a href="/como-comprar">Ver detalle</a></span></li></ol></div>`}
<div class="rp-resumen-w"><p class="rp-resumen" id="rpRes">${esc(resumenIa)}</p><button type="button" class="rp-mas" onclick="var r=document.getElementById('rpRes');r.classList.toggle('open');this.textContent=r.classList.contains('open')?'Leer menos':'Leer más'">Leer más</button></div>
<button type="button" class="apc-fav rp-fav" data-sku="${esc(p.sku)}" aria-pressed="false" aria-label="Guardar en favoritos"><svg class=i aria-hidden=true><use href=/img/i.svg#heart></use></svg> <span>Guardar en favoritos</span></button>
${sold ? '' : `<div data-apc-oferta${enVeh ? ' data-apc-montada-ocultar' : ''} data-sku="${esc(p.sku)}" data-name="${esc(p.name)}" data-price="${price}"></div>`}
<div class="rp-trust">
<div><b><svg class=i aria-hidden=true><use href=/img/i.svg#shield></use></svg> Compra protegida</b><span>Pago con Webpay o Mercado Pago en la web, o en el local. Confirmamos stock y compatibilidad antes de despachar.</span></div>
${hasWarranty ? `<div><b><svg class=i aria-hidden=true><use href=/img/i.svg#check></use></svg> ${esc(warrantyText)}</b><span>Cubre el funcionamiento de la pieza. <a href="/garantias">Condiciones</a>.</span></div>` : elecNoWarranty ? `<div><b><svg class=i aria-hidden=true><use href=/img/i.svg#zap></use></svg> Pieza eléctrica usada</b><span>Sin garantía comercial voluntaria adicional; su estado y las pruebas realizadas se informan antes de la compra. Cambio o reembolso si no es la pieza publicada. <a href="/garantias">Condiciones</a>.</span></div>` : `<div><b>Sin garantía comercial voluntaria adicional</b><span>${esc(warrantyText)} Cambio o reembolso si no es la pieza publicada. <a href="/garantias">Condiciones</a>.</span></div>`}
${esVehiculo ? '<div><b><svg class=i aria-hidden=true><use href=/img/i.svg#truck></use></svg> Retiro</b><span>Vehículo completo: se retira en Av. Lo Blanco 1072, La Pintana. Escríbanos por WhatsApp antes de comprar para coordinar la entrega.</span></div>' : `<div><b><svg class=i aria-hidden=true><use href=/img/i.svg#truck></use></svg> Despacho o retiro</b><span>Santiago: gratis desde $40.000 en 2 a 4 días hábiles o sábado; al otro día hábil desde $5.000. Regiones: Starken, Chilexpress, Blue Express, TVP o Varmontt por pagar. Retiro gratis en La Pintana.</span></div>`}
<div><b><svg class=i aria-hidden=true><use href=/img/i.svg#card></use></svg> Medios de pago</b><span>Webpay, Mercado Pago o transferencia (5% de descuento en los productos)</span></div>
</div>
<a class="rp-google" href="https://www.google.com/maps?cid=17947887919721508836" target="_blank" rel="noopener"><svg class=i-fill aria-hidden=true><use href=/img/i.svg#star></use></svg> Ver opiniones de clientes en Google</a>
<table class="rp-facts">${facts.map(([k, x]) => `<tr><th>${esc(k)}</th><td>${esc(x)}</td></tr>`).join('')}</table>
</div></div>
${p.description ? `<h2 style="margin-top:2rem">Descripción</h2><p style="white-space:pre-line;line-height:1.6;color:#333">${esc(textoCliente(p.description, elecNoWarranty).replace(/\n\s*Preguntas frecuentes[\s\S]*$/i, '').trim())}</p>` : ''}
<div class="rp-faq" style="margin-top:2rem"><h2>Preguntas frecuentes</h2>
${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}
</div>
${related.length ? `<h2 style="margin-top:2rem">Más repuestos de ${esc(veh)}</h2><div class="rp-rel">${related.map((r) => `<a href="/repuesto/${esc(r.slug)}">${esc(r.name)}<b>${clp(r.price_sale)}</b></a>`).join('')}</div>${vehUrl ? `<p style="margin-top:1rem"><a href="${esc(vehUrl)}" class="btn-primary">Ver todos los repuestos de este auto →</a></p>` : ''}` : ''}
</div></section>
${sold ? '' : `<div class="rp-sticky" id="rpSticky" role="region" aria-label="Comprar"><b>${clp(price)}${stockN === 1 ? '<small>Única unidad</small>' : ''}</b><button type="button" class="rs-buy" id="rpBuy"${enVeh ? ' data-apc-montada-ocultar' : ''}>Comprar ahora</button><a class="rs-wa" target="_blank" rel="noopener" href="https://wa.me/${WA}?text=${waText}" aria-label="Consultar por WhatsApp">WhatsApp</a></div>`}
${FOOTER}
${WAFLOAT}
<script src="/js/apc-store.js?v=20261228b" defer></script>
<script src="/cart.js?v=20261218a" defer></script>
<script src="/js/apc-oferta.js?v=20261210a" defer></script>
<script>
(function(){
var st=document.getElementById('rpSticky'),cta=document.querySelector('.rp-cta');if(st&&cta&&'IntersectionObserver' in window){document.body.classList.add('rp-has-sticky');new IntersectionObserver(function(e){st.classList.toggle('on',!e[0].isIntersecting&&e[0].boundingClientRect.top<0||!e[0].isIntersecting&&e[0].boundingClientRect.top>innerHeight)}).observe(cta);}
function buyNow(){if(window.apcCart){var inC=window.apcCart.get().some(function(x){return x.sku===${jsStr(p.sku)}});if(!inC){window.apcCart.add(${jsStr(p.sku)},${jsStr(p.name)},${price},1);try{gtag('event','add_to_cart',{currency:'CLP',value:${price},items:[{item_id:${jsStr(p.sku)},item_name:${jsStr(p.name)},price:${price},quantity:1}],origen:'comprar_ahora'})}catch(e){}}}location.href='/checkout';}
['rpBuy','rpBuyMain'].forEach(function(id){var el=document.getElementById(id);if(el)el.addEventListener('click',buyNow);});
var th=document.querySelector('.rp-th');if(th)th.addEventListener('click',function(e){var i=e.target.closest('img');if(i){var m=document.getElementById('rpImg'),o=i.getAttribute('data-orig');m.onerror=function(){m.onerror=null;m.src=o;};m.src=i.getAttribute('data-full');}});
var pw=document.getElementById('rpPat');if(pw){var pin=document.getElementById('rpPatIn'),pgo=document.getElementById('rpPatGo'),pdef=pgo.getAttribute('href'),pbase=pw.getAttribute('data-base');function pat(){var v=String(pin.value||'').toUpperCase().replace(/[^A-Z0-9]/g,'');return v.length>=5&&v.length<=17?v:'';}function pupd(){var v=pat();pgo.setAttribute('href',v?'https://wa.me/${WA}?text='+encodeURIComponent(pbase+' '+(v.length===17?'Mi VIN es ':'Mi patente es ')+v+'.'):pdef);}pin.addEventListener('input',pupd);pin.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();pupd();pgo.click();}});pgo.addEventListener('click',function(){try{gtag('event','consulta_compatibilidad',{item_id:${jsStr(p.sku)},con_patente:!!pat()})}catch(e){}});}
var b=document.getElementById('rpAdd');if(b)b.addEventListener('click',function(){if(!window.apcCart)return;window.apcCart.add(${jsStr(p.sku)},${jsStr(p.name)},${price},1);try{gtag('event','add_to_cart',{currency:'CLP',value:${price},items:[{item_id:${jsStr(p.sku)},price:${price},quantity:1}]})}catch(e){}b.textContent='✓ Agregado';setTimeout(function(){b.innerHTML='<svg class=i aria-hidden=true><use href=/img/i.svg#cart></use></svg> Agregar al carrito'},1400);});
})();
</script>
<script src="/js/apc-ui.js?v=20261203a" defer></script>
</body></html>`;

  return { statusCode: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=600, stale-while-revalidate=3600', 'Netlify-CDN-Cache-Control': 'public, durable, s-maxage=600, stale-while-revalidate=3600' }, body };
};

// Pieza que ya no está publicada (vendida, oculta o borrada). Sigue respondiendo 404 + noindex para que
// Google la saque, pero sin redirigir de golpe al catálogo (Google lo trata como soft 404 y el cliente no
// entiende qué pasó): explica y ofrece buscar lo mismo con las palabras de la URL, que suelen nombrar pieza y auto.
function notFound(slug) {
  const palabras = String(slug || "").split("-").filter((w, i, all) => (/^[a-z]{3,}$/.test(w) || /^[a-z]\d{2}[a-z]$/.test(w)) && !/^(con|del|las|los|para|sin)$/.test(w) && all.indexOf(w) === i).slice(0, 6);
  const q = palabras.join(" ");
  const buscar = q ? "/catalogo?q=" + encodeURIComponent(q) + "#resultados" : "/catalogo";
  const wa = "https://wa.me/" + WA + "?text=" + encodeURIComponent("Hola, busco " + (q || "un repuesto") + ". ¿Tienen otra unidad?");
  return {
    statusCode: 404, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=600" },
    body: '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,follow"><title>Repuesto no disponible | Desarmaduría Saravia</title><link rel="stylesheet" href="/styles.css?v=20261228a"></head><body><main style="max-width:560px;margin:3rem auto;padding:0 16px;font-family:system-ui,sans-serif;line-height:1.5"><h1 style="font-size:1.4rem">Este repuesto ya no está publicado</h1><p>Puede que se haya vendido o que lo estemos revisando. Muchas piezas son unidades únicas.</p><p><a href="' + esc(buscar) + '" style="font-weight:700">Buscar ' + esc(q ? "“" + q + "”" : "en el catálogo") + '</a></p><p><a href="' + esc(wa) + '" target="_blank" rel="noopener">Preguntar por WhatsApp si tienen otra unidad</a></p><p><a href="/catalogo">Ver todo el catálogo</a></p></main></body></html>',
  };
}

exports.handler = envolver(exports.handler);
