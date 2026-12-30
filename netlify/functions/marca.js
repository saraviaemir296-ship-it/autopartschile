/**
 * Páginas multimarca renderizadas en el servidor (SEO / GEO):
 *   /repuestos                    -> todas las marcas que desarmamos
 *   /repuestos/<marca>            -> modelos de esa marca (Peugeot, Audi, Chevrolet, ...)
 *   /repuestos/<marca>/<modelo>   -> repuestos, autos en desarme y preguntas frecuentes del modelo
 * Suzuki tiene sus páginas propias en /suzuki (modelo.js): /repuestos/suzuki redirige allá.
 *
 * Nada está escrito a mano: marcas y modelos salen de las tablas vehiculos y products en cada
 * visita (caché 10 min). Cuando entra un auto nuevo de cualquier marca, su página aparece sola.
 * Solo se afirma lo que está en la base. No se inventa compatibilidad.
 */
const { marcarFallo, envolver } = require('./lib/sin-cache-si-falla');
const { fetchAll } = require('./lib/fetch-all');
const { PIEZAS, esPieza } = require('./lib/piezas-suzuki');
const M = require('./modelo');
const { tarjetasAutos, seccionConsulta, page, STORE, tarjeta, realImgs, clp, esc, anios, aniosRango, api, motorDe, SITE, WA, H, SUPABASE_URL } = M;

const slugify = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const norm = (s) => slugify(s).replace(/-/g, '');
const titulo = (s) => String(s || '').trim().toLowerCase().replace(/(^|[\s-])([a-záéíóúñ])/g, (x, a, b) => a + b.toUpperCase());
// Nombre de marca como se escribe: "BMW", "Mercedes-Benz", "Kia".
const SIGLAS = { bmw: 'BMW', mg: 'MG', jac: 'JAC', baic: 'BAIC', dfsk: 'DFSK', byd: 'BYD', gac: 'GAC', 'mercedes-benz': 'Mercedes-Benz', vw: 'VW' };
const nombreMarca = (s) => SIGLAS[slugify(s)] || titulo(s);
// Siglas cortas en mayúsculas: "ASX", "SX4" (también si la base dice "Sx4").
const nombreModelo = (s) => { const t = String(s || '').trim(); if (/^[A-Z]{2,3}$/.test(t) || /^[a-z]{2}\d$/i.test(t)) return t.toUpperCase(); return /[a-z]/.test(t) && /[A-Z]/.test(t) ? t : (/\d/.test(t) ? t.toUpperCase() : titulo(t)); };
const hoy = () => new Date().toLocaleDateString('es-CL', { timeZone: 'America/Santiago' });
const disponible = (p) => p.part_status !== 'vendida' && p.part_status !== 'no_disponible' && p.stock > 0 && !/^QA-/i.test(p.sku || '');

// Todo el inventario publicado de una marca (o de todas) + los vehículos.
async function datos(marcaSlug) {
  const fMarca = marcaSlug ? '&vehicle_compatibility->>make=ilike.' + encodeURIComponent(marcaSlug.replace(/-/g, '*')) : '&vehicle_compatibility->>make=not.is.null';
  const [prods, vehs] = await Promise.all([
    fetchAll(SUPABASE_URL + '/rest/v1/products?select=sku,name,slug,price_sale,images,oem_number,part_status,stock,vehiculo_id,vehicle_compatibility&is_active=eq.true&deleted_at=is.null&price_sale=gt.0&slug=not.is.null' + fMarca + '&order=updated_at.desc,id.asc', H).catch((e) => { console.error('marca prods', e.message); marcarFallo(); return []; }),
    api('vehiculos?select=id,slug,marca,modelo,motor,transmision,anio_desde,anio_hasta,color,images,en_desarme,is_active&order=anio_desde.asc' + (marcaSlug ? '&marca=ilike.' + encodeURIComponent(marcaSlug.replace(/-/g, '*')) : '')),
  ]);
  const ps = prods.filter(disponible).filter((p) => !marcaSlug || slugify(p.vehicle_compatibility.make) === marcaSlug);
  const vs = vehs.filter((v) => v.marca && (!marcaSlug || slugify(v.marca) === marcaSlug));
  return { ps, vs };
}

// Agrupa por marca y modelo. Un repuesto "Cerato" y un auto "Cerato Koup" quedan en modelos distintos;
// "SX4" y "Sx4" quedan en el mismo.
function agrupar(ps, vs) {
  const marcas = new Map();
  const getM = (mk) => { const k = slugify(mk); if (!marcas.has(k)) marcas.set(k, { slug: k, nombre: nombreMarca(mk), modelos: new Map() }); return marcas.get(k); };
  const getMod = (mk, md) => { const ma = getM(mk); const k = slugify(md); if (!ma.modelos.has(k)) ma.modelos.set(k, { slug: k, nombre: nombreModelo(md), ps: [], vs: [] }); return ma.modelos.get(k); };
  for (const v of vs) if (v.modelo) getMod(v.marca, v.modelo).vs.push(v);
  for (const p of ps) { const c = p.vehicle_compatibility || {}; if (c.make && c.model) getMod(c.make, c.model).ps.push(p); }
  return marcas;
}

const resumenModelo = (md) => {
  const activos = md.vs.filter((v) => v.is_active);
  return [md.ps.length ? md.ps.length + (md.ps.length === 1 ? ' repuesto' : ' repuestos') : '', activos.length ? activos.length + ' en desarme' : '', aniosRango(md.vs) ? 'años ' + aniosRango(md.vs) : ''].filter(Boolean).join(' · ') || 'Consulte por WhatsApp';
};
const visible = (md) => md.ps.length || md.vs.length;

const faqLd = (faq) => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
const faqHtml = (faq) => `<div class="md-faq" style="margin-top:2rem"><h2>Preguntas frecuentes</h2>${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>`;
const cta = (txt) => `<p class="md-cta"><a class="md-wa" href="https://wa.me/${WA}?text=${encodeURIComponent(txt)}" target="_blank" rel="noopener">Consultar por WhatsApp</a><a class="md-tel" href="tel:+${WA}">Llamar</a><span>Envíe foto del padrón y de la pieza. Respondemos Lun a Vie 10:00-18:00 y Sáb 10:00-15:30.</span></p>`;
const FAQ_COMUN = [
  ['¿Los repuestos tienen garantía?', 'Sí: los repuestos mecánicos tienen garantía de funcionamiento de 7 días. Las piezas eléctricas y electrónicas usadas no incluyen garantía comercial voluntaria adicional; su estado y las pruebas realizadas se informan antes de la compra, sin limitar sus derechos legales. Antes de comprar le enviamos fotos o video de la pieza.'],
  ['¿Hacen envíos a regiones?', 'Sí. Despachamos a todo Chile por Starken, Chilexpress, Blue Express, TVP o Varmontt. También se puede retirar en Av. Lo Blanco 1072, La Pintana, de lunes a viernes de 10:00 a 18:00 y sábado de 10:00 a 15:30.'],
  ['¿Cómo pago?', 'Con Webpay (débito o crédito) en la web, Mercado Pago, transferencia o efectivo en el local.'],
];

async function indice() {
  const { ps, vs } = await datos('');
  const marcas = [...agrupar(ps, vs).values()].filter((ma) => [...ma.modelos.values()].some(visible))
    .sort((a, b) => (a.slug === 'suzuki' ? -1 : b.slug === 'suzuki' ? 1 : a.nombre.localeCompare(b.nombre)));
  const url = SITE + '/repuestos';
  const nMarcas = marcas.map((m) => m.nombre);
  const title = 'Desarmaduría multimarca en Santiago: repuestos usados originales | Desarmaduría Saravia';
  const desc = `Repuestos usados originales de ${nMarcas.slice(0, 8).join(', ')} y más. ${ps.length} piezas con precio. Desarmaduría multimarca en La Pintana con envío a todo Chile.`;
  const faq = [
    ['¿Qué marcas desarman?', `Somos una desarmaduría multimarca: compramos y desarmamos autos, camionetas y furgones de todas las marcas, del año 2008 en adelante. Hoy tenemos repuestos o vehículos en desarme de ${nMarcas.join(', ')}. El inventario cambia cada semana.`],
    ['¿Dónde comprar repuestos usados originales en Santiago?', `En Desarmaduría Saravia, Av. Lo Blanco 1072, La Pintana, de lunes a viernes de 10:00 a 18:00 y sábado de 10:00 a 15:30. Hay ${ps.length} repuestos publicados con precio en desarmaduriasaravia.cl y se despacha a todo Chile.`],
    ['Mi auto o mi pieza no aparece en la página, ¿igual puedo consultar?', 'Sí. Escríbanos por WhatsApp al +56 9 5381 7335 con la marca, el modelo, el año y la pieza. Revisamos también los autos en desarme que aún no tienen precio publicado. Si tenemos la pieza se la cotizamos y, si no la tenemos, se lo decimos.'],
    ['¿Qué repuestos venden?', 'Todo lo que se retira de un auto en desarme: motor, caja de cambios, computador y sensores, alternador, motor de partida, bomba de bencina, puertas, capot, parachoques, focos, espejos, vidrios, asientos, tablero, radio, suspensión, dirección, frenos, llantas y más. Son repuestos usados originales, no nuevos.'],
    ['¿Compran autos para desarme?', 'Sí. Compramos vehículos 2008 en adelante, chocados, en panne o para desarme, de cualquier marca. Excepción: las Jeep Grand Cherokee que ya tenemos en desarme siguen a la venta. Escríbanos por WhatsApp al +56 9 5381 7335 con fotos, año y kilometraje.'],
    ...FAQ_COMUN,
  ];
  const ld = [
    { '@context': 'https://schema.org', ...STORE },
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Repuestos usados por marca', url, isPartOf: { '@id': SITE + '/#store' },
      hasPart: marcas.map((ma) => ({ '@type': 'WebPage', name: 'Repuestos ' + ma.nombre, url: SITE + (ma.slug === 'suzuki' ? '/suzuki' : '/repuestos/' + ma.slug) })) },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: 'Repuestos por marca', item: url }] },
    faqLd(faq),
  ];
  const body = `<div class="breadcrumb"><a href="/">Inicio</a> › Repuestos por marca</div>
<h1>Desarmaduría multimarca: repuestos usados originales por marca y modelo</h1>
${cta('Hola, necesito un repuesto.\nMarca y modelo: \nN° de parte de mi pieza (o foto del padrón): \nPieza que busco: ')}
<p class="md-lead">En <b>Desarmaduría Saravia</b> (Av. Lo Blanco 1072, La Pintana, Santiago) desarmamos vehículos de todas las marcas, 2008 en adelante, y vendemos sus repuestos usados originales. Hoy hay <b>${ps.length} piezas con precio</b> publicadas. Retiro en el local o envío a todo Chile.</p>
<div class="md-models">${marcas.map((ma) => { const mods = [...ma.modelos.values()].filter(visible); const n = mods.reduce((s, md) => s + md.ps.length, 0); return `<a href="${ma.slug === 'suzuki' ? '/suzuki' : '/repuestos/' + ma.slug}">Repuestos ${esc(ma.nombre)}<span>${mods.map((md) => esc(md.nombre)).slice(0, 6).join(', ')}${n ? ' · ' + n + ' publicados' : ''}</span></a>`; }).join('')}</div>
${tarjetasAutos(vs, 24) ? `<h2 style="margin-top:2rem">Autos en desarme ahora</h2>
<p class="md-lead">Los últimos ingresos van primero. Si la pieza que busca todavía no tiene precio publicado, consúltela por WhatsApp.</p>
${tarjetasAutos(vs, 24)}` : ''}
<h2 style="margin-top:2rem">¿Busca un repuesto y no sabe si lo tenemos?</h2>
<ol class="md-lead"><li>Mándenos por WhatsApp una foto del padrón y una de su pieza, con el número de parte si se ve.</li><li>Revisamos lo publicado y los autos que están en desarme.</li><li>Le decimos si la tenemos, en qué estado está y cuánto cuesta. Si no la tenemos, se lo decimos.</li></ol>
${faqHtml(faq)}
<p class="md-upd">Actualizado automáticamente desde nuestro inventario: ${hoy()}.</p>`;
  return page({ title, desc, url, ld, body });
}

async function marcaPage(slug) {
  const { ps, vs } = await datos(slug);
  const ma = agrupar(ps, vs).get(slug);
  const url = SITE + '/repuestos/' + slug;
  if (!ma) return null;
  const mods = [...ma.modelos.values()].filter(visible).sort((a, b) => b.ps.length - a.ps.length || a.nombre.localeCompare(b.nombre));
  const n = mods.reduce((s, md) => s + md.ps.length, 0);
  const precios = ps.map((p) => Number(p.price_sale)).filter((x) => x > 0).sort((a, b) => a - b);
  const title = `Repuestos ${ma.nombre} usados originales: ${mods.slice(0, 4).map((m) => m.nombre).join(', ')} | Desarmaduría Saravia`;
  const desc = `${n ? n + ' repuestos' : 'Repuestos'} usados originales ${ma.nombre}${precios.length ? ' desde ' + clp(precios[0]) : ''} (${mods.map((m) => m.nombre).join(', ')}). Desarmaduría en La Pintana, envío a todo Chile.`;
  const tipos = PIEZAS.map((t) => ({ t, n: ps.filter((p) => esPieza(t, p)).length })).filter((x) => x.n);
  const faq = [
    [`¿Dónde comprar repuestos ${ma.nombre} usados en Santiago?`, `En Desarmaduría Saravia, Av. Lo Blanco 1072, La Pintana. ${n ? 'Hay ' + n + ' repuestos ' + ma.nombre + ' publicados con precio en desarmaduriasaravia.cl/repuestos/' + slug + '.' : 'Cotízalos por WhatsApp con foto del padrón y del número de parte de su pieza.'} Retiro en el local o envío a todo Chile.`],
    [`¿Qué modelos ${ma.nombre} tienen?`, `Hemos desarmado: ${mods.map((m) => ma.nombre + ' ' + m.nombre + (aniosRango(m.vs) ? ' ' + aniosRango(m.vs) : '')).join('; ')}. Si su modelo no aparece, escríbanos: el inventario cambia cada semana.`],
    ...FAQ_COMUN,
  ];
  const ld = [
    { '@context': 'https://schema.org', ...STORE },
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Repuestos ' + ma.nombre, url, description: desc, about: { '@type': 'Brand', name: ma.nombre }, isPartOf: { '@id': SITE + '/#store' },
      hasPart: mods.map((m) => ({ '@type': 'WebPage', name: 'Repuestos ' + ma.nombre + ' ' + m.nombre, url: url + '/' + m.slug })) },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: 'Repuestos por marca', item: SITE + '/repuestos' },
      { '@type': 'ListItem', position: 3, name: 'Repuestos ' + ma.nombre, item: url }] },
    faqLd(faq),
  ];
  const lista = ps.filter((p) => realImgs(p.images).length).concat(ps.filter((p) => !realImgs(p.images).length));
  const body = `<div class="breadcrumb"><a href="/">Inicio</a> › <a href="/repuestos">Repuestos por marca</a> › ${esc(ma.nombre)}</div>
<h1>Repuestos ${esc(ma.nombre)} usados originales</h1>
${cta('Hola, necesito un repuesto para ' + ma.nombre + '.\nModelo y año: \nN° de parte de mi pieza (o foto del padrón): \nPieza que busco: ')}
<p class="md-lead">Repuestos usados originales <b>${esc(ma.nombre)}</b> retirados de vehículos en desarme en Desarmaduría Saravia, La Pintana.${n ? ' Hay <b>' + n + ' piezas publicadas</b>' + (precios.length ? ' desde <b>' + clp(precios[0]) + '</b>' : '') + '.' : ''} Elija su modelo:</p>
<div class="md-models">${mods.map((m) => `<a href="/repuestos/${slug}/${m.slug}">${esc(ma.nombre)} ${esc(m.nombre)}<span>${esc(resumenModelo(m))}</span></a>`).join('')}</div>
${tarjetasAutos(vs, 12) ? `<h2>${esc(ma.nombre)} en desarme ahora</h2>${tarjetasAutos(vs, 12)}` : ''}
${tipos.length ? `<h2>Repuestos ${esc(ma.nombre)} por tipo de pieza</h2><div class="md-stats">${tipos.slice(0, 16).map(({ t, n: k }) => `<div><b>${k}</b>${esc(t.plural)}</div>`).join('')}</div>` : ''}
${lista.length ? `<h2>Últimos repuestos ${esc(ma.nombre)} publicados</h2><div class="md-grid">${lista.slice(0, 48).map(tarjeta).join('')}</div>` : ''}
${faqHtml(faq)}
<p style="margin-top:1.5rem"><a class="btn-primary" href="/repuestos">Ver todas las marcas</a></p>
<p class="md-upd">Actualizado automáticamente desde nuestro inventario: ${hoy()}.</p>`;
  return page({ title, desc, url, ld, body, robots: n || mods.some((m) => m.vs.some((v) => v.is_active)) ? 'index,follow' : 'noindex,follow' });
}

async function modeloPage(marcaSlug, modSlug) {
  const { ps: todos, vs: vsTodos } = await datos(marcaSlug);
  const ma = agrupar(todos, vsTodos).get(marcaSlug);
  const md = ma && ma.modelos.get(modSlug);
  if (!md) return null;
  const marca = ma.nombre;
  const nom = md.nombre;
  const url = SITE + '/repuestos/' + marcaSlug + '/' + modSlug;
  const ps = md.ps;
  const vsActivos = md.vs.filter((v) => v.is_active);
  const visto = new Set();
  const versiones = md.vs.filter((v) => { const k = [String(v.modelo).toLowerCase(), norm(v.motor), v.anio_desde, v.anio_hasta].join('|'); if (visto.has(k)) return false; visto.add(k); return true; });
  const lista = ps.filter((p) => realImgs(p.images).length).concat(ps.filter((p) => !realImgs(p.images).length));
  const conFoto = ps.filter((p) => realImgs(p.images).length).length;
  const precios = ps.map((p) => Number(p.price_sale)).filter((n) => n > 0).sort((a, b) => a - b);
  const motores = [...new Set(md.vs.map((v) => v.motor).concat(ps.map(motorDe)).filter(Boolean).map((s) => String(s).trim()))]
    .sort((a, b) => b.length - a.length).reduce((acc, s) => (acc.some((x) => norm(s).includes(norm(x)) || norm(x).includes(norm(s))) ? acc : acc.concat(s)), []).slice(0, 4);
  const oems = ps.filter((p) => p.oem_number && /^[0-9A-Za-z-]+$/.test(p.oem_number)).length;
  const rango = aniosRango(md.vs);
  const sujeto = marca + ' ' + nom;

  const title = `Repuestos ${sujeto}${rango ? ' ' + rango : ''} usados originales${motores.length ? ' (' + motores.slice(0, 2).join(', ') + ')' : ''} | Desarmaduría Saravia`;
  const desc = `${ps.length ? ps.length + ' repuestos' : 'Repuestos'} usados originales de ${sujeto}${precios.length ? ' desde ' + clp(precios[0]) : ''}. ${vsActivos.length ? vsActivos.length + ' en desarme. ' : ''}Retiro en La Pintana o envío a todo Chile. Consulte con foto del padrón y del número de parte de su pieza.`;
  const faq = [
    [`¿Dónde comprar repuestos usados de ${sujeto} en Chile?`, `En Desarmaduría Saravia (Av. Lo Blanco 1072, La Pintana, Santiago). ${ps.length ? 'Hay ' + ps.length + ' repuestos usados originales de ' + sujeto + ' publicados con precio en desarmaduriasaravia.cl/repuestos/' + marcaSlug + '/' + modSlug + '.' : 'Desarmamos ' + sujeto + ' y cotizamos sus repuestos por WhatsApp con foto del padrón y del número de parte de su pieza.'} Retiro en el local o envío a todo Chile.`],
    [`¿Cuánto cuestan los repuestos de ${sujeto}?`, precios.length ? `Los repuestos publicados de ${sujeto} van desde ${clp(precios[0])} hasta ${clp(precios[precios.length - 1])}, según la pieza. Cada ficha muestra su precio en pesos chilenos.` : 'Consulte por WhatsApp con foto del padrón y del número de parte de su pieza y la pieza.'],
    [`¿Cómo sé si la pieza le sirve a mi ${sujeto}?`, `Cada repuesto indica el vehículo del que se retiró${motores.length ? ' (motor ' + motores.join(', ') + ')' : ''}${oems ? ' y, cuando está verificado, el número de parte original (OEM)' : ''}. Antes de comprar envíe foto del padrón y del número de parte de su pieza por WhatsApp al +56 9 5381 7335 y confirmamos la compatibilidad.`],
    ...FAQ_COMUN,
  ];
  const ld = [
    { '@context': 'https://schema.org', ...STORE },
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Repuestos ' + sujeto, url, description: desc, isPartOf: { '@id': SITE + '/#store' },
      about: { '@type': 'Car', name: sujeto, brand: { '@type': 'Brand', name: marca }, model: nom },
      mainEntity: { '@type': 'ItemList', numberOfItems: lista.length, itemListElement: lista.slice(0, 50).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + '/repuesto/' + p.slug, name: p.name })) } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: 'Repuestos por marca', item: SITE + '/repuestos' },
      { '@type': 'ListItem', position: 3, name: 'Repuestos ' + marca, item: SITE + '/repuestos/' + marcaSlug }, { '@type': 'ListItem', position: 4, name: sujeto, item: url }] },
    faqLd(faq),
  ];
  const tablaVeh = vsActivos.length ? `<h2>${esc(sujeto)} en desarme ahora</h2>
<table class="md-tab"><tr><th>Vehículo</th><th>Motor</th><th>Años</th><th>Transmisión</th><th></th></tr>
${vsActivos.map((v) => `<tr><td>${esc([marca, v.modelo, v.color].filter(Boolean).join(' '))}</td><td>${esc(v.motor || '—')}</td><td>${esc(anios(v) || '—')}</td><td>${esc(v.transmision || '—')}</td><td>${v.slug ? `<a href="/vehiculo?slug=${encodeURIComponent(v.slug)}">Ver piezas</a>` : ''}</td></tr>`).join('')}
</table>` : '';
  const tablaVers = versiones.length ? `<h2>Versiones de ${esc(sujeto)} que hemos desarmado</h2>
<table class="md-tab"><tr><th>Modelo</th><th>Motor</th><th>Años</th><th>Transmisión</th></tr>
${versiones.map((v) => `<tr><td>${esc(marca + ' ' + v.modelo)}</td><td>${esc(v.motor || '—')}</td><td>${esc(anios(v) || '—')}</td><td>${esc(v.transmision || '—')}</td></tr>`).join('')}
</table>` : '';
  const tipos = PIEZAS.map((t) => ({ t, n: ps.filter((p) => esPieza(t, p)).length })).filter((x) => x.n);
  const otros = [...ma.modelos.values()].filter((m) => m.slug !== modSlug && visible(m));
  const consulta = await seccionConsulta(vsActivos);
  const body = `<div class="breadcrumb"><a href="/">Inicio</a> › <a href="/repuestos">Repuestos por marca</a> › <a href="/repuestos/${marcaSlug}">${esc(marca)}</a> › ${esc(nom)}</div>
<h1>Repuestos ${esc(sujeto)} usados originales</h1>
${cta('Hola, necesito un repuesto para ' + sujeto + '.\nN° de parte de mi pieza (o foto del padrón): \nPieza que busco: ')}
<p class="md-lead">En <b>Desarmaduría Saravia</b> (La Pintana, Santiago) vendemos repuestos usados originales de <b>${esc(sujeto)}</b>${rango ? ' ' + esc(rango) : ''}${motores.length ? ', motor ' + esc(motores.join(', ')) : ''}, retirados de vehículos en desarme. ${ps.length ? 'Hay <b>' + ps.length + ' piezas publicadas</b>' + (precios.length ? ' desde <b>' + clp(precios[0]) + '</b>' : '') + '.' : 'Consulte por cualquier pieza por WhatsApp con foto del padrón y del número de parte de su pieza.'} Envío a todo Chile.</p>
<div class="md-stats"><div><b>${ps.length}</b>repuestos publicados</div><div><b>${conFoto}</b>con foto</div>${vsActivos.length ? `<div><b>${vsActivos.length}</b>en desarme</div>` : ''}${precios.length ? `<div><b>${clp(precios[0])}</b>desde</div>` : ''}</div>
${tablaVeh}
${tarjetasAutos(vsActivos, 12)}
${tablaVers}
${tipos.length ? `<h2>${esc(sujeto)} por tipo de pieza</h2><div class="md-models">${tipos.map(({ t, n }) => `<a href="/repuestos/${marcaSlug}/${modSlug}/${t.slug}">${esc(t.plural)} ${esc(sujeto)}<span>${n} ${t.fem ? 'publicada' : 'publicado'}${n === 1 ? '' : 's'}</span></a>`).join('')}</div>` : ''}
${lista.length ? `<h2>Repuestos ${esc(sujeto)} disponibles</h2><div class="md-grid">${lista.slice(0, 120).map(tarjeta).join('')}</div>` : `<p class="md-lead">Los repuestos de este modelo se consultan por WhatsApp: envíenos foto del padrón y del número de parte de su pieza y la pieza.</p>`}
${lista.length > 120 ? `<p style="margin-top:1rem">Mostrando 120 de ${lista.length}. <a href="/catalogo">Busque el resto en el catálogo</a> o pregúntenos por WhatsApp.</p>` : ''}
${consulta}
${faqHtml(faq)}
<p style="margin-top:1.5rem">${otros.length ? `<a class="btn-primary" href="/repuestos/${marcaSlug}">Otros modelos ${esc(marca)}</a> ` : ''}<a class="btn-primary" href="/repuestos">Todas las marcas</a></p>
<p class="md-upd">Página actualizada automáticamente desde nuestro inventario: ${hoy()}.</p>`;
  return page({ title, desc, url, ld, body, robots: ps.length || vsActivos.length ? 'index,follow' : 'noindex,follow' });
}

// /repuestos/<marca>/<modelo>/<pieza>: "motor audi a4 usado", "puerta peugeot 208".
async function piezaPage(marcaSlug, modSlug, t) {
  const { ps: todos, vs } = await datos(marcaSlug);
  const ma = agrupar(todos, vs).get(marcaSlug);
  const md = ma && ma.modelos.get(modSlug);
  if (!md) return null;
  const ps = md.ps.filter((p) => esPieza(t, p));
  const sujeto = ma.nombre + ' ' + md.nombre;
  const url = SITE + '/repuestos/' + marcaSlug + '/' + modSlug + '/' + t.slug;
  const usad = t.fem ? 'usadas originales' : 'usados originales';
  const lista = ps.filter((p) => realImgs(p.images).length).concat(ps.filter((p) => !realImgs(p.images).length));
  const precios = ps.map((p) => Number(p.price_sale)).filter((n) => n > 0).sort((a, b) => a - b);
  const rango = aniosRango(md.vs);
  const title = `${t.plural} ${sujeto}${rango ? ' ' + rango : ''} ${usad}${precios.length ? ' desde ' + clp(precios[0]) : ''} | Desarmaduría Saravia`;
  // Una sola pieza va en singular y con su precio ("1 computador ... usado original por $X"); la sigla ECU conserva mayúsculas.
  const uno = ps.length === 1;
  const nombreTipo = (uno ? t.uno : t.plural).replace(/^./, (c) => c.toLowerCase());
  const usadN = uno ? (t.fem ? 'usada original' : 'usado original') : usad;
  const desc = `${ps.length} ${nombreTipo} ${sujeto} ${usadN}${precios.length ? (uno ? ' por ' : ' desde ') + clp(precios[0]) : ''}, sacad${t.fem ? 'a' : 'o'}${uno ? '' : 's'} de ${uno ? 'un auto' : 'autos'} en desarme. ${t.electrica ? 'Estado y pruebas informados antes de comprar. ' : 'Garantía 7 días. '}Envío a todo Chile o retiro en La Pintana.`;
  const faq = [
    [`¿Dónde comprar ${t.uno.toLowerCase()} ${sujeto} ${t.fem ? 'usada' : 'usado'}?`, `En Desarmaduría Saravia, Av. Lo Blanco 1072, La Pintana, Santiago. ${ps.length ? 'Hay ' + ps.length + (t.fem ? ' publicadas' : ' publicados') + ' con precio.' : ''} Retiro en el local o envío a todo Chile.`],
    [`¿Cuánto cuesta ${t.fem ? 'una' : 'un'} ${t.uno.toLowerCase()} ${sujeto} ${t.fem ? 'usada' : 'usado'}?`, precios.length ? `Desde ${clp(precios[0])}${precios.length > 1 ? ' hasta ' + clp(precios[precios.length - 1]) : ''}, según la pieza y su estado.` : 'Consulte por WhatsApp con foto del padrón y del número de parte de su pieza.'],
    ['¿Cómo sé si le sirve a mi auto?', `Cada ficha indica el vehículo de origen (modelo, motor y años)${ps.some((p) => p.oem_number) ? ' y el número de parte original (OEM) cuando está verificado' : ''}. Envíe foto del padrón y del número de parte de su pieza por WhatsApp al +56 9 5381 7335 y confirmamos antes de comprar.`],
    ['¿Tiene garantía?', t.electrica ? 'Es una pieza eléctrica usada: no incluye garantía comercial voluntaria adicional; su estado y las pruebas realizadas se informan antes de la compra. Esto no limita los derechos que le correspondan por ley.' : 'Sí, garantía de funcionamiento de 7 días. Le enviamos fotos o video antes de comprar.'],
  ];
  const ld = [
    { '@context': 'https://schema.org', ...STORE },
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: t.plural + ' ' + sujeto + ' ' + usad, url, description: desc, isPartOf: { '@id': SITE + '/#store' },
      about: { '@type': 'Car', name: sujeto, brand: { '@type': 'Brand', name: ma.nombre }, model: md.nombre },
      mainEntity: { '@type': 'ItemList', numberOfItems: lista.length, itemListElement: lista.slice(0, 50).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + '/repuesto/' + p.slug, name: p.name })) } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: 'Repuestos por marca', item: SITE + '/repuestos' },
      { '@type': 'ListItem', position: 3, name: 'Repuestos ' + ma.nombre, item: SITE + '/repuestos/' + marcaSlug },
      { '@type': 'ListItem', position: 4, name: sujeto, item: SITE + '/repuestos/' + marcaSlug + '/' + modSlug },
      { '@type': 'ListItem', position: 5, name: t.plural, item: url }] },
    faqLd(faq),
  ];
  const body = `<div class="breadcrumb"><a href="/">Inicio</a> › <a href="/repuestos">Repuestos por marca</a> › <a href="/repuestos/${marcaSlug}">${esc(ma.nombre)}</a> › <a href="/repuestos/${marcaSlug}/${modSlug}">${esc(md.nombre)}</a> › ${esc(t.plural)}</div>
<h1>${esc(t.plural)} ${esc(sujeto)} ${usad}</h1>
${cta('Hola, busco ' + t.uno.toLowerCase() + ' para ' + sujeto + '.\nN° de parte de mi pieza (o foto del padrón): ')}
<p class="md-lead">${ps.length ? `Hay <b>${ps.length} ${esc(t.plural.toLowerCase())} ${esc(sujeto)}</b> ${t.fem ? 'publicadas' : 'publicados'}${precios.length ? ' desde <b>' + clp(precios[0]) + '</b>' : ''}` : `Consulte por ${esc(t.uno.toLowerCase())} ${esc(sujeto)} por WhatsApp`}: repuestos usados originales retirados de vehículos en desarme en Desarmaduría Saravia, La Pintana. Envío a todo Chile.</p>
${lista.length ? `<div class="md-grid">${lista.slice(0, 120).map(tarjeta).join('')}</div>` : `<p class="md-lead">Ahora no hay ${t.fem ? 'publicadas' : 'publicados'}. Envíenos foto del padrón y del número de parte de su pieza y le avisamos cuando ingrese uno a desarme.</p>`}
${faqHtml(faq)}
<p style="margin-top:1.5rem"><a class="btn-primary" href="/repuestos/${marcaSlug}/${modSlug}">Todos los repuestos ${esc(sujeto)}</a> <a class="btn-primary" href="/repuestos/${marcaSlug}">Otros modelos ${esc(ma.nombre)}</a></p>
<p class="md-upd">Actualizado automáticamente desde nuestro inventario: ${hoy()}.</p>`;
  return page({ title, desc, url, ld, body, robots: ps.length ? 'index,follow' : 'noindex,follow' });
}

// URLs para el sitemap y IndexNow: todas las marcas y modelos con algo publicado o en desarme.
async function urlsMultimarca() {
  const { ps, vs } = await datos('');
  const out = ['/repuestos'];
  for (const ma of agrupar(ps, vs).values()) {
    if (ma.slug === 'suzuki') continue;
    const mods = [...ma.modelos.values()].filter((m) => m.ps.length || m.vs.some((v) => v.is_active));
    if (!mods.length) continue;
    out.push('/repuestos/' + ma.slug, ...mods.map((m) => '/repuestos/' + ma.slug + '/' + m.slug));
    for (const m of mods) for (const t of PIEZAS) if (m.ps.some((p) => esPieza(t, p))) out.push('/repuestos/' + ma.slug + '/' + m.slug + '/' + t.slug);
  }
  return out;
}

exports.handler = async (event) => {
  const parts = String(event.path || '').replace(/^.*\/repuestos\/?/, '').replace(/\/$/, '').toLowerCase().split('/').filter(Boolean);
  const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=600, stale-while-revalidate=3600', 'Netlify-CDN-Cache-Control': 'public, durable, s-maxage=600, stale-while-revalidate=3600' };
  const go = (loc) => ({ statusCode: 301, headers: { Location: loc }, body: '' });
  try {
    if (!parts.length) return { statusCode: 200, headers, body: await indice() };
    const [mk, md] = [slugify(parts[0]), parts[1] ? slugify(parts[1]) : ''];
    if (mk === 'suzuki') return go(md && M.MODELOS.some((m) => m.slug === md) ? '/suzuki/' + md : '/suzuki');
    const pz = parts[2] ? PIEZAS.find((x) => x.slug === parts[2]) : null;
    if (parts[2] && !pz) return go('/repuestos/' + mk + '/' + md);
    const html = pz ? await piezaPage(mk, md, pz) : md ? await modeloPage(mk, md) : await marcaPage(mk);
    if (!html) return go(md ? '/repuestos/' + mk : '/repuestos');
    return { statusCode: 200, headers, body: html };
  } catch (e) {
    console.error('marca', parts.join('/'), e);
    return { statusCode: 500, headers: { 'Content-Type': 'text/plain' }, body: 'error' };
  }
};
exports.urlsMultimarca = urlsMultimarca;

exports.handler = envolver(exports.handler);
