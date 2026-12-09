// Agente de redes, nivel 0: deja lista cada día la historia de la "pieza del día" (1080x1920)
// para publicarla a mano desde el celular. Todo se arma en el navegador con datos de la base:
// sin servidor, sin IA y sin tokens de Meta. No escribe nada en products; solo anota en
// public.redes_historias (o en este teléfono si la tabla aún no existe) qué pieza ya se publicó.
import { supabase, requireAdmin } from '/admin/admin-common.js';

// ---------------------------------------------------------------------------------------------
// Reglas fijas del dueño (no se cambian desde la pantalla)
// ---------------------------------------------------------------------------------------------
export const WHATSAPP = '+56 9 5381 7335';
const WA_NUM = '56953817335';
export const SITIO = 'desarmaduriasaravia.cl';
export const DIAS_SIN_REPETIR = 60;
export const GARANTIA_MECANICA = 'Garantía de funcionamiento 7 días';
export const LINEA_MECANICA = '7 días de garantía de funcionamiento';
export const LINEA_ELECTRICA = 'Se prueba antes de la entrega y le enviamos video';
export const LINEA_USADO = 'Repuesto usado, original de desarme';
const MIN_PIEZAS = 10;

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Palabras que delatan una pieza eléctrica o electrónica aunque la garantía cargada diga otra cosa.
const RE_ELECTRICA = /\b(electric[oa]s?|electronic[oa]s?|optic[oa]s?|focos?|farol(es)?|neblineros?|ecu|computador(es)?|radios?|alzavidrios?|electroventilador(es)?|sensor(es)?|modulos?|eps|ramal(es)?|motor(es)? de partida|alternador(es)?|bobinas?|pantallas?|tableros?|switch|reles?|airbags?|bcm|abs)\b/;
// Texto que nunca sale publicado (se revisa sobre el nombre completo de la base y sobre el texto final).
const PROHIBIDAS = [
  [/nuev/, '"nuev…"'], [/\bultim[oa]s?\b/, '"último"'], [/\bsolo quedan?\b/, '"solo queda"'], [/\bquedan? poc[oa]s\b/, '"quedan pocas"'],
  [/\boferta/, '"oferta"'], [/\bdescuento/, '"descuento"'], [/\bliquidacion/, '"liquidación"'], [/\breservad/, '"reservad…"'],
  [/autopartschile/, 'el dominio antiguo'], [/\b(escribenos|preguntanos|consultanos|tu auto|tu repuesto)\b/, 'tuteo'],
];

export function palabraProhibida(texto) {
  const t = norm(texto);
  for (const [re, nombre] of PROHIBIDAS) if (re.test(t)) return nombre;
  return null;
}

// Eléctrica o mecánica según products.warranty (no según la categoría). Si no está claro, la pieza no se usa.
export function clasificar(p) {
  const w = String(p.warranty ?? '').trim();
  const wn = norm(w);
  if (/no cubierto|requiere|detalle declarado/.test(wn)) return { ok: false, motivo: 'tiene un defecto declarado en la garantía' };
  if (/electric|electronic/.test(wn)) return { ok: true, tipo: 'electrica', linea: LINEA_ELECTRICA };
  if (w === GARANTIA_MECANICA) {
    if (RE_ELECTRICA.test(norm(p.name))) return { ok: false, motivo: 'el nombre es de pieza eléctrica pero la garantía cargada dice 7 días' };
    return { ok: true, tipo: 'mecanica', linea: LINEA_MECANICA };
  }
  return { ok: false, motivo: w ? 'la garantía cargada tiene otro texto' : 'no tiene texto de garantía' };
}

// Fotos reales de la pieza: se descartan las imágenes promocionales (traen diseño y a veces un precio viejo dibujado).
export function fotosReales(p) {
  const a = Array.isArray(p.images) ? p.images : [];
  return a.filter((u) => typeof u === 'string' && u.trim() && !/promo/i.test(u));
}

// Lista de motivos por los que una pieza NO puede ir a redes. Vacía = cumple todo.
export function motivosFuera(p) {
  const m = [];
  if (p.deleted_at) m.push('está en la papelera');
  if (p.is_active !== true) m.push('no está activa');
  if (!(Number(p.stock) > 0)) m.push('sin stock');
  if (p.precio_estado !== 'fijado' || !(Number(p.price_sale) > 0)) m.push('sin precio fijado');
  if (['vendida', 'reservada', 'no_disponible'].includes(p.part_status) || p.reservado_para) m.push('no está disponible');
  if (p.vehiculo_id && !(p.vehiculos && p.vehiculos.is_active === true)) m.push('su auto no está activo');
  if (p.foto_limpia !== true) m.push('la foto no está marcada como limpia');
  if (!fotosReales(p).length) m.push('solo tiene imagen promocional, falta la foto real');
  if (!String(p.sku ?? '').trim()) m.push('no tiene código');
  if (/nuev/.test(norm(p.name)) || /nuev/.test(norm(p.description))) m.push('dice "nuev…" en el nombre o la descripción');
  else { const pr = palabraProhibida(p.name); if (pr) m.push('el nombre trae ' + pr); }
  const c = clasificar(p);
  if (!c.ok) m.push(c.motivo);
  return m;
}

// Auto y años tal como vienen en la base (primero la compatibilidad de la pieza; si no, el auto de origen).
export function datosAuto(p) {
  const txt = (x) => (typeof x === 'string' || typeof x === 'number') ? String(x).trim() : '';
  const c = p.vehicle_compatibility;
  if (c && typeof c === 'object' && !Array.isArray(c) && txt(c.make) && txt(c.model)) {
    return { base: [txt(c.make), txt(c.model), txt(c.years || c.year)].filter(Boolean).join(' '), motor: txt(c.engine) };
  }
  const v = p.vehiculos;
  if (v && v.marca && v.modelo) {
    const anios = v.anio_desde ? (v.anio_hasta && v.anio_hasta !== v.anio_desde ? v.anio_desde + '-' + v.anio_hasta : String(v.anio_desde)) : '';
    return { base: [v.marca, v.modelo, anios].filter(Boolean).join(' '), motor: txt(v.motor) };
  }
  return null;
}

export const clp = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('es-CL');

// Pie de publicación: plantilla fija, trato de usted, datos de la base.
export function textoPublicacion(p) {
  const c = clasificar(p);
  const sku = String(p.sku).trim();
  const lineas = [
    String(p.name).trim(),
    'Precio: ' + clp(p.price_sale),
    LINEA_USADO + '. ' + c.linea + '.',
    'Escríbanos el código ' + sku + ' al WhatsApp ' + WHATSAPP,
    'https://wa.me/' + WA_NUM + '?text=' + encodeURIComponent('Código ' + sku),
  ];
  if (/^[a-z0-9-]{3,200}$/.test(p.slug || '')) lineas.push('Ficha: https://' + SITIO + '/repuesto/' + p.slug);
  else lineas.push(SITIO);
  return lineas.join('\n');
}

// Último freno antes de mostrar la pieza: revisa el texto final completo.
export function frenoTexto(p) {
  const c = clasificar(p);
  if (!c.ok) return c.motivo;
  const a = datosAuto(p);
  const visible = [p.name, a ? a.base + ' ' + a.motor : '', c.linea, LINEA_USADO].join(' \n ');
  const pr = palabraProhibida(visible) || palabraProhibida(textoPublicacion(p).replace(/https?:\/\/\S+/g, ''));
  if (pr) return 'el texto final trae ' + pr;
  if (c.tipo === 'electrica' && /garant/.test(norm(c.linea))) return 'pieza eléctrica con la palabra garantía';
  return null;
}

// ---------------------------------------------------------------------------------------------
// Fecha (hora de Chile) y orden del día
// ---------------------------------------------------------------------------------------------
export function hoySantiago(d = new Date()) {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); }
  catch { return d.toISOString().slice(0, 10); }
}
export function restarDias(fecha, n) {
  const d = new Date(fecha + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10);
}
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

// Orden fijo para una fecha: la misma fecha da siempre la misma pieza del día.
// - no entran las piezas mostradas en los últimos 60 días (las marcadas HOY sí se quedan, para que el día no cambie);
// - se prefiere una pieza de un auto distinto al de la última historia publicada.
export function ordenDelDia(candidatas, registro, fecha) {
  const desde = restarDias(fecha, DIAS_SIN_REPETIR - 1);
  const previas = registro.filter((r) => r.fecha >= desde && r.fecha < fecha);
  const vistas = new Set(previas.map((r) => Number(r.product_id)));
  const orden = candidatas.filter((p) => !vistas.has(Number(p.id)))
    .map((p) => ({ p, h: hash(fecha + '|' + p.id) })).sort((a, b) => a.h - b.h || a.p.id - b.p.id).map((x) => x.p);
  const ultima = previas.slice().sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : String(b.publicado_at || '').localeCompare(String(a.publicado_at || ''))))[0];
  const autoUltimo = ultima ? (candidatas.find((p) => Number(p.id) === Number(ultima.product_id)) || {}).vehiculo_id : null;
  if (autoUltimo) return [...orden.filter((p) => p.vehiculo_id !== autoUltimo), ...orden.filter((p) => p.vehiculo_id === autoUltimo)];
  return orden;
}

// ---------------------------------------------------------------------------------------------
// Lienzo 1080x1920
// ---------------------------------------------------------------------------------------------
const W = 1080, H = 1920;
// Arriba (unos 250 px) la app tapa con el nombre de la cuenta: ahí solo va foto, ningún texto.
const Y_MAX = 1640;     // abajo la app pone la barra de respuesta: nada importante más abajo
const MX = 40;          // margen lateral
const ROJO = '#D10B0C', NEGRO = '#111111', BLANCO = '#ffffff';
const FAMILIA = "'Barlow Condensed','Arial Narrow',Arial,sans-serif";
const fuente = (peso, tam) => `${peso} ${tam}px ${FAMILIA}`;
const DUR_VIDEO = 8;

function partir(ctx, texto, maxW) {
  const palabras = String(texto).split(/\s+/).filter(Boolean); const lineas = []; let l = '';
  for (const w of palabras) { const t = l ? l + ' ' + w : w; if (l && ctx.measureText(t).width > maxW) { lineas.push(l); l = w; } else l = t; }
  if (l) lineas.push(l);
  return lineas;
}
// Busca el tamaño de letra más grande en que el texto entra completo en maxLineas. Si ni al mínimo entra,
// recorta con puntos suspensivos y lo avisa (recortado = true) para que se vea en la pantalla.
export function ajustar(ctx, texto, peso, tamMax, tamMin, maxW, maxLineas) {
  for (let tam = tamMax; tam >= tamMin; tam -= 2) {
    ctx.font = fuente(peso, tam);
    const ls = partir(ctx, texto, maxW);
    if (ls.length <= maxLineas && ls.every((x) => ctx.measureText(x).width <= maxW)) return { tam, lineas: ls, recortado: false };
  }
  ctx.font = fuente(peso, tamMin);
  const ls = partir(ctx, texto, maxW).slice(0, maxLineas);
  let u = ls[ls.length - 1] + '…';
  while (u.length > 2 && ctx.measureText(u).width > maxW) u = u.slice(0, -2) + '…';
  ls[ls.length - 1] = u;
  for (let i = 0; i < ls.length - 1; i++) { let x = ls[i]; while (x.length > 2 && ctx.measureText(x).width > maxW) x = x.slice(0, -2) + '…'; ls[i] = x; }
  return { tam: tamMin, lineas: ls, recortado: true };
}
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function pastilla(ctx, texto, x, y, { tam = 38, peso = 700, fondo = ROJO, color = BLANCO, alto = 62, derecha = false } = {}) {
  ctx.font = fuente(peso, tam);
  const w = Math.ceil(ctx.measureText(texto).width) + 44;
  const x0 = derecha ? x - w : x;
  ctx.fillStyle = fondo; rr(ctx, x0, y, w, alto, 14); ctx.fill();
  ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(texto, x0 + 22, y + alto / 2 + 2);
  return w;
}
const lienzo = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const suave = (t) => { const x = Math.min(1, Math.max(0, t)); return 1 - Math.pow(1 - x, 3); };

// Arma la escena de una pieza: mide todos los textos, calcula el alto que queda para la foto y deja
// pintadas las capas fijas. Después cada cuadro (imagen fija o video) es barato de dibujar.
export function componer(p, foto, emblema) {
  const c = clasificar(p);
  const auto = datosAuto(p);
  const precio = clp(p.price_sale);
  const sku = String(p.sku).trim().toUpperCase();
  const ancho = W - 2 * MX;
  const avisos = [];
  const capa = lienzo(W, H); const ctx = capa.getContext('2d');

  // --- medidas, de abajo hacia arriba ---
  const altoSitio = 54;
  const ySitio = Y_MAX - altoSitio;
  const fSku = ajustar(ctx, sku, 700, 104, 34, ancho - 64, 1);
  if (fSku.recortado) avisos.push('el código es muy largo y no entra completo');
  const altoPanel = 26 + 44 + 10 + 104 + 6 + 60 + 22;
  const yPanel = ySitio - 14 - altoPanel;
  const fCond = ajustar(ctx, c.linea, 600, 46, 34, ancho - 70, 2);
  const altoCond = fCond.lineas.length * Math.round(fCond.tam * 1.15);
  const yCond = yPanel - 22 - altoCond;
  const altoPrecio = 128;
  const yPrecio = yCond - 18 - altoPrecio;
  let fNombre = ajustar(ctx, p.name, 700, 66, 56, ancho, 2);
  if (fNombre.recortado) fNombre = ajustar(ctx, p.name, 700, 56, 46, ancho, 3);
  if (fNombre.recortado) fNombre = ajustar(ctx, p.name, 700, 46, 42, ancho, 4);
  if (fNombre.recortado) avisos.push('el nombre es muy largo y sale recortado');
  const interNombre = Math.round(fNombre.tam * 1.06);
  const altoNombre = fNombre.lineas.length * interNombre;
  const yNombre = yPrecio - 22 - altoNombre;
  let fAuto = null, yAuto = yNombre;
  if (auto) {
    const conMotor = auto.motor ? auto.base + ' · ' + auto.motor : auto.base;
    fAuto = ajustar(ctx, conMotor.toUpperCase(), 700, 44, 34, ancho, 1);
    if (fAuto.recortado) fAuto = ajustar(ctx, auto.base.toUpperCase(), 700, 44, 30, ancho, 1);
    yAuto = yNombre - 6 - 50;
  }
  const P = yAuto - 24 - 8;   // fin de la foto (después va una línea roja de 8 px)

  // --- capa fija: todo menos la foto y el precio ---
  ctx.fillStyle = NEGRO; ctx.fillRect(0, P, W, H - P);
  ctx.fillStyle = ROJO; ctx.fillRect(0, P, W, 8);
  // sobre la foto, dentro de la zona visible
  // etiquetas en el borde de abajo de la foto (ahí tapan lo menos posible de la pieza)
  const anchoDia = pastilla(ctx, 'PIEZA DEL DÍA', MX, P - 74, { tam: 36, alto: 58 });
  pastilla(ctx, 'FOTO REAL', MX + anchoDia + 12, P - 74, { tam: 34, peso: 600, alto: 58, fondo: 'rgba(17,17,17,.86)' });
  pastilla(ctx, 'DESARMADURÍA SARAVIA', W - MX, P - 74, { tam: 34, alto: 58, fondo: 'rgba(17,17,17,.86)', derecha: true });
  // auto y años
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  if (fAuto) { ctx.font = fuente(700, fAuto.tam); ctx.fillStyle = '#ff5a5b'; ctx.fillText(fAuto.lineas[0], MX, yAuto + 40); }
  // nombre
  ctx.font = fuente(700, fNombre.tam); ctx.fillStyle = BLANCO;
  fNombre.lineas.forEach((l, i) => ctx.fillText(l, MX, yNombre + Math.round(fNombre.tam * 0.82) + i * interNombre));
  // "Repuesto usado, original de desarme" a la derecha del precio (el ancho del precio se mide aquí)
  ctx.font = fuente(700, 112);
  let tamPrecio = 112; while (ctx.measureText(precio).width > 560 && tamPrecio > 70) { tamPrecio -= 2; ctx.font = fuente(700, tamPrecio); }
  const anchoPrecio = Math.ceil(ctx.measureText(precio).width) + 64;
  const xUsado = MX + anchoPrecio + 28, anchoUsado = W - MX - xUsado;
  let fUsado = ajustar(ctx, LINEA_USADO, 600, 44, 40, anchoUsado, 1);
  if (fUsado.recortado) {   // en dos líneas se corta después de la coma, no donde caiga
    const partes = [LINEA_USADO.slice(0, LINEA_USADO.indexOf(',') + 1), LINEA_USADO.slice(LINEA_USADO.indexOf(',') + 1).trim()];
    let tam = 46; ctx.font = fuente(600, tam);
    while (tam > 26 && partes.some((x) => ctx.measureText(x).width > anchoUsado)) { tam -= 2; ctx.font = fuente(600, tam); }
    fUsado = { tam, lineas: partes, recortado: false };
  }
  const interUsado = Math.round(fUsado.tam * 1.14);
  ctx.font = fuente(600, fUsado.tam); ctx.fillStyle = BLANCO; ctx.textBaseline = 'middle';
  fUsado.lineas.forEach((l, i) => ctx.fillText(l, xUsado, yPrecio + altoPrecio / 2 + (i - (fUsado.lineas.length - 1) / 2) * interUsado + 2));
  // condición (7 días / se prueba y video) con un visto dibujado
  const interCond = Math.round(fCond.tam * 1.15);
  const cyVisto = yCond + interCond / 2;
  ctx.fillStyle = '#1f9d4d'; ctx.beginPath(); ctx.arc(MX + 24, cyVisto, 24, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = BLANCO; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(MX + 13, cyVisto + 1); ctx.lineTo(MX + 21, cyVisto + 9); ctx.lineTo(MX + 36, cyVisto - 8); ctx.stroke();
  ctx.font = fuente(600, fCond.tam); ctx.fillStyle = BLANCO; ctx.textBaseline = 'middle';
  fCond.lineas.forEach((l, i) => ctx.fillText(l, MX + 64, yCond + interCond / 2 + i * interCond + 2));
  // panel blanco: "Escríbanos el código X al WhatsApp +56 9 5381 7335"
  ctx.fillStyle = BLANCO; rr(ctx, MX, yPanel, ancho, altoPanel, 30); ctx.fill();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#333'; ctx.font = fuente(600, 42); ctx.fillText('Escríbanos el código', W / 2, yPanel + 26 + 22);
  ctx.fillStyle = NEGRO; ctx.font = fuente(700, fSku.tam); ctx.fillText(fSku.lineas[0], W / 2, yPanel + 26 + 44 + 10 + 52 + 4);
  ctx.fillStyle = NEGRO; ctx.font = fuente(700, 54);
  const txWa = 'al WhatsApp ' + WHATSAPP;
  ctx.fillText(txWa, W / 2, yPanel + 26 + 44 + 10 + 104 + 6 + 30 + 2);
  // sitio
  ctx.fillStyle = BLANCO; ctx.font = fuente(700, 48); ctx.fillText(SITIO, W / 2, ySitio + altoSitio / 2 + 4);
  // pie (zona que la app puede tapar): solo la marca, nada que haga falta leer
  if (emblema) { const s = 214; ctx.drawImage(emblema, (W - s) / 2, Y_MAX + (H - Y_MAX - s) / 2 + 4, s, s); }
  else { ctx.fillStyle = '#bbb'; ctx.font = fuente(700, 40); ctx.fillText('DESARMADURÍA SARAVIA · LA PINTANA', W / 2, Y_MAX + 130); }

  // --- capa del precio (aparte, para animar su entrada en el video) ---
  const capaPrecio = lienzo(anchoPrecio, altoPrecio); const cp = capaPrecio.getContext('2d');
  cp.fillStyle = ROJO; rr(cp, 0, 0, anchoPrecio, altoPrecio, 22); cp.fill();
  cp.fillStyle = BLANCO; cp.font = fuente(700, tamPrecio); cp.textAlign = 'center'; cp.textBaseline = 'middle';
  cp.fillText(precio, anchoPrecio / 2, altoPrecio / 2 + 5);

  // --- fondo de la zona de foto: la misma foto muy desenfocada (reducida y ampliada; funciona en iPhone) ---
  const fondo = lienzo(40, Math.max(8, Math.round(40 * foto.naturalHeight / foto.naturalWidth)));
  const cf = fondo.getContext('2d'); cf.imageSmoothingEnabled = true; cf.imageSmoothingQuality = 'high';
  cf.drawImage(foto, 0, 0, fondo.width, fondo.height);

  return { p, foto, fondo, capa, capaPrecio, P, xPrecio: MX, yPrecio, avisos, tipo: c.tipo, linea: c.linea, precio, sku,
    textos: { nombre: fNombre, auto: fAuto, sku: fSku, cond: fCond, usado: fUsado } };
}

// Dibuja un cuadro. t = null → imagen fija final. t en segundos → cuadro del video (acercamiento + entrada del precio).
export function pintar(ctx, e, t) {
  const fijo = t == null;
  const z = fijo ? 1 : 1 + 0.07 * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, t / DUR_VIDEO)));
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
  ctx.fillStyle = NEGRO; ctx.fillRect(0, 0, W, H);
  // zona de la foto
  ctx.beginPath(); ctx.rect(0, 0, W, e.P); ctx.clip();
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  const rf = Math.max(W / e.fondo.width, e.P / e.fondo.height) * 1.15 * z;
  ctx.drawImage(e.fondo, W / 2 - e.fondo.width * rf / 2, e.P / 2 - e.fondo.height * rf / 2, e.fondo.width * rf, e.fondo.height * rf);
  ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(0, 0, W, e.P);
  // foto completa, sin recortar, lo más grande que entra (deja libre la franja de arriba)
  const ay = 64, ah = e.P - ay - 8;
  const iw = e.foto.naturalWidth, ih = e.foto.naturalHeight;
  const r = Math.min(W / iw, ah / ih) * z;
  const dw = iw * r, dh = ih * r, dx = W / 2 - dw / 2, dy = ay + ah / 2 - dh / 2;
  if (dw < W - 24) { ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 40; ctx.fillStyle = '#000'; ctx.fillRect(dx, dy, dw, dh); ctx.shadowBlur = 0; ctx.shadowColor = 'transparent'; }
  ctx.drawImage(e.foto, dx, dy, dw, dh);
  ctx.restore();
  // capa fija
  ctx.drawImage(e.capa, 0, 0);
  // precio
  const a = fijo ? 1 : suave((t - 0.7) / 0.7);
  if (a > 0) {
    ctx.save(); ctx.globalAlpha = a;
    const s = 1 + 0.12 * (1 - a);
    const cx = e.xPrecio + e.capaPrecio.width / 2, cy = e.yPrecio + e.capaPrecio.height / 2;
    ctx.translate(cx - (1 - a) * 70, cy); ctx.scale(s, s);
    ctx.drawImage(e.capaPrecio, -e.capaPrecio.width / 2, -e.capaPrecio.height / 2);
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------------------------
// Pantalla
// ---------------------------------------------------------------------------------------------
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let tToast = 0;
function toast(m, ms = 2600) { const t = $('#toast'); if (!t) return; t.textContent = m; t.classList.add('on'); clearTimeout(tToast); tToast = setTimeout(() => t.classList.remove('on'), ms); }

const HOY = hoySantiago();
const LS_REG = 'saravia_redes_historias', LS_ELEGIDA = 'saravia_historia_elegida';
const SEL = 'id,sku,name,description,slug,price_sale,precio_estado,stock,is_active,deleted_at,part_status,reservado_para,warranty,foto_limpia,images,vehiculo_id,vehicle_compatibility,vehiculos(id,is_active,marca,modelo,motor,anio_desde,anio_hasta)';

const E = {
  candidatas: [], fuera: [], registro: [], orden: [], idx: 0, actual: null, fotoIdx: 0,
  escena: null, archivo: null, verificadoAt: 0, tabla: 'ok', emblema: null,
  video: null, grabando: false, cancelarVideo: false, sinFoto: new Set(), falloRevision: false,
};

function leerLocal() {
  try { const a = JSON.parse(localStorage.getItem(LS_REG) || '[]'); return Array.isArray(a) ? a.filter((x) => x && typeof x.fecha === 'string' && x.product_id != null) : []; }
  catch { return []; }
}
function guardarLocal(a) { try { localStorage.setItem(LS_REG, JSON.stringify(a.slice(-400))); return true; } catch { return false; } }
function leerElegida() { try { const x = JSON.parse(localStorage.getItem(LS_ELEGIDA) || 'null'); return x && x.fecha === HOY ? Number(x.id) : null; } catch { return null; } }
function guardarElegida(id) { try { localStorage.setItem(LS_ELEGIDA, JSON.stringify({ fecha: HOY, id })); } catch { /* sin almacenamiento: no pasa nada */ } }
const clave = (r) => r.fecha + '|' + Number(r.product_id);
const faltaTabla = (error) => !!error && (['PGRST205', '42P01', 'PGRST204'].includes(error.code) || /redes_historias|schema cache|does not exist|no existe/i.test(error.message || ''));

// Registro de publicadas: la tabla manda; este teléfono guarda una copia y sirve de respaldo si la tabla no existe.
async function cargarRegistro() {
  const desde = restarDias(HOY, DIAS_SIN_REPETIR - 1);
  let local = leerLocal();
  let remoto = null;
  try {
    const { data, error } = await supabase.from('redes_historias').select('fecha,product_id,publicado_at').gte('fecha', desde).order('fecha', { ascending: true }).limit(2000);
    if (error) E.tabla = faltaTabla(error) ? 'falta' : 'error'; else { remoto = data || []; E.tabla = 'ok'; }
  } catch { E.tabla = 'error'; }
  if (remoto) {
    const enBase = new Set(remoto.map(clave));
    const pendientes = local.filter((r) => !r.sync && r.fecha >= desde && !enBase.has(clave(r)));
    if (pendientes.length) {
      try {
        const { error } = await supabase.from('redes_historias').upsert(pendientes.map((r) => ({ fecha: r.fecha, product_id: Number(r.product_id), publicado_at: r.publicado_at || new Date().toISOString() })), { onConflict: 'fecha,product_id', ignoreDuplicates: true });
        if (!error) pendientes.forEach((r) => { r.sync = true; remoto.push({ fecha: r.fecha, product_id: r.product_id, publicado_at: r.publicado_at }); });
      } catch { /* quedan en el teléfono y se reintenta la próxima vez */ }
    }
    const sinSubir = local.filter((r) => !r.sync && !new Set(remoto.map(clave)).has(clave(r)));
    local = [...remoto.map((r) => ({ ...r, sync: true })), ...sinSubir];
    guardarLocal(local);
  }
  E.registro = local.map((r) => ({ fecha: r.fecha, product_id: Number(r.product_id), publicado_at: r.publicado_at || null, sync: !!r.sync }));
}

async function cargarPiezas() {
  const { data, error } = await supabase.from('products').select(SEL)
    .eq('foto_limpia', true).eq('is_active', true).is('deleted_at', null).gt('stock', 0)
    .eq('precio_estado', 'fijado').gt('price_sale', 0).order('id', { ascending: true }).limit(2000);
  if (error) throw new Error(error.message || 'No se pudo leer la base');
  const filas = Array.isArray(data) ? data : [];
  E.candidatas = []; E.fuera = [];
  for (const p of filas) {
    const m = motivosFuera(p);
    if (!m.length) { const f = frenoTexto(p); if (f) m.push(f); }
    if (m.length) E.fuera.push({ p, motivos: m }); else E.candidatas.push(p);
  }
}

const publicadaHoy = (id) => E.registro.some((r) => r.fecha === HOY && r.product_id === Number(id));
function restantes() {
  const desde = restarDias(HOY, DIAS_SIN_REPETIR - 1);
  const vistas = new Set(E.registro.filter((r) => r.fecha >= desde).map((r) => r.product_id));
  return E.candidatas.filter((p) => !vistas.has(Number(p.id)) && !E.sinFoto.has(p.id));
}

function pintarConteo() {
  const total = E.candidatas.length, quedan = restantes().length;
  const pz = (n) => (n === 1 ? '1 pieza cumple' : n + ' piezas cumplen');
  $('#conteo').innerHTML = `<b>${esc(pz(total))}</b> las condiciones hoy` + (quedan !== total ? ` · <b>${quedan}</b> sin mostrar en los últimos ${DIAS_SIN_REPETIR} días` : '') + '.';
  const av = $('#aviso');
  if (quedan < MIN_PIEZAS) {
    const cuantas = quedan === 0 ? 'No quedan piezas' : quedan === 1 ? 'Queda 1 pieza' : `Quedan ${quedan} piezas`;
    av.innerHTML = `${cuantas} con foto limpia: marque más fotos como limpias en <a href="/admin/productos.html">Productos</a>`;
    av.hidden = false;
  } else av.hidden = true;
  const nota = $('#notaTabla');
  if (E.tabla === 'falta') { nota.textContent = 'Las piezas publicadas se anotan solo en este teléfono: falta crear la tabla redes_historias en la base.'; nota.hidden = false; }
  else if (E.tabla === 'error') { nota.textContent = 'No se pudo leer el registro de publicadas en la base: se usa el que está guardado en este teléfono.'; nota.hidden = false; }
  else nota.hidden = true;
  const f = $('#fuera');
  if (E.fuera.length) {
    f.hidden = false;
    f.querySelector('summary').textContent = E.fuera.length === 1 ? '1 pieza con foto limpia quedó fuera (ver por qué)' : `${E.fuera.length} piezas con foto limpia quedaron fuera (ver por qué)`;
    $('#fueraLista').innerHTML = E.fuera.map(({ p, motivos }) => `<div class="fila"><a href="/admin/producto.html?id=${encodeURIComponent(p.id)}">${esc(p.sku || '#' + p.id)}</a> · ${esc(p.name)}<div class="m">${esc(motivos.join(' · '))}</div></div>`).join('');
  } else f.hidden = true;
}

// Las fotos del sitio se piden al mismo dominio del panel (así el lienzo se puede exportar); las de Supabase, con CORS.
export function urlFoto(u) {
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) {
    try { const x = new URL(u); if (/(^|\.)(desarmaduriasaravia|autopartschile)\.cl$/i.test(x.hostname)) return location.origin + x.pathname + x.search; return x.href; }
    catch { return ''; }
  }
  return location.origin + (u.startsWith('/') ? '' : '/') + u;
}
const cacheImg = new Map();
function cargarImagen(url) {
  if (!url) return Promise.resolve(null);
  if (cacheImg.has(url)) return cacheImg.get(url);
  const pr = new Promise((res) => {
    const im = new Image();
    try { if (new URL(url, location.href).origin !== location.origin) im.crossOrigin = 'anonymous'; } catch { /* url rara: se intenta igual */ }
    im.decoding = 'async';
    im.onload = () => res(im.naturalWidth > 0 ? im : null); im.onerror = () => res(null); im.src = url;
  });
  cacheImg.set(url, pr); return pr;
}
async function cargarFuentes() {
  if (typeof FontFace === 'undefined' || !document.fonts) return;
  const defs = [[600, '/fonts/barlow-condensed-latin-600-normal.woff2'], [700, '/fonts/barlow-condensed-latin-700-normal.woff2']];
  const carga = Promise.all(defs.map(async ([peso, url]) => { const f = new FontFace('Barlow Condensed', `url(${url}) format('woff2')`, { weight: String(peso), style: 'normal' }); await f.load(); document.fonts.add(f); }));
  try { await Promise.race([carga, new Promise((r) => setTimeout(r, 5000))]); } catch { /* sin la letra de la marca se usa la del teléfono */ }
}
const aBlob = (cv, tipo, q) => new Promise((res, rej) => { try { cv.toBlob((b) => (b ? res(b) : rej(new Error('sin imagen'))), tipo, q); } catch (e) { rej(e); } });
const aDataUrl = (blob) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => rej(fr.error); fr.readAsDataURL(blob); });
const nombreArchivo = (ext) => `historia-${String(E.actual.sku).replace(/[^A-Za-z0-9_-]/g, '_')}-${HOY}.${ext}`;

function botones(activos) {
  ['#bCompartir', '#bDescargar', '#bCopiar', '#bVideo', '#bOtra', '#bPublicada'].forEach((s) => { const b = $(s); if (b) b.disabled = !activos; });
}
function limpiarVideo() {
  if (E.video && E.video.url) { try { URL.revokeObjectURL(E.video.url); } catch { /* nada */ } }
  E.video = null; const caja = $('#videoCaja'); if (caja) caja.hidden = true;
  const v = $('#videoVista'); if (v) { v.removeAttribute('src'); try { v.load(); } catch { /* nada */ } }
}

async function mostrar(p, opts = {}) {
  E.actual = p; if (!opts.mismaFoto) E.fotoIdx = 0;
  E.archivo = null; E.escena = null; limpiarVideo();
  botones(false);
  $('#vacio').hidden = true; $('#pieza').hidden = false; $('#barra').hidden = false;
  $('#estado').textContent = 'Armando la imagen…';
  const fotos = fotosReales(p);
  const foto = await cargarImagen(urlFoto(fotos[E.fotoIdx] || fotos[0]));
  if (E.actual !== p) return;
  if (!foto) {
    if (E.fotoIdx < fotos.length - 1) { E.fotoIdx++; return mostrar(p, { mismaFoto: true }); }
    return fotoFallo(p, 'no se pudo cargar su foto');
  }
  let escena;
  try {
    escena = componer(p, foto, E.emblema);
    const cv = $('#cv'); pintar(cv.getContext('2d'), escena, null);
    const blob = await aBlob(cv, 'image/jpeg', 0.92);
    if (E.actual !== p) return;
    E.archivo = new File([blob], nombreArchivo('jpg'), { type: 'image/jpeg' });
    $('#vista').src = await aDataUrl(blob);
  } catch (err) {
    console.warn('historia: no se pudo exportar', err);
    return fotoFallo(p, 'el navegador no dejó usar su foto');
  }
  if (E.actual !== p) return;
  E.escena = escena; E.verificadoAt = Date.now();
  // ficha
  const a = datosAuto(p);
  $('#pNombre').textContent = p.name;
  $('#pMeta').textContent = [p.sku, escena.precio, a ? a.base : '', escena.tipo === 'electrica' ? 'eléctrica' : 'mecánica'].filter(Boolean).join(' · ');
  $('#pFicha').href = '/admin/producto.html?id=' + encodeURIComponent(p.id);
  $('#texto').textContent = textoPublicacion(p);
  $('#fotos').innerHTML = fotos.length > 1 ? fotos.map((u, i) => `<button type="button" class="${i === E.fotoIdx ? 'on' : ''}" data-foto="${i}" aria-label="Usar la foto ${i + 1}"><img src="${esc(urlFoto(u))}" alt="" loading="lazy"></button>`).join('') : '';
  const hora = new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false });
  $('#estado').textContent = `Precio y stock leídos de la base a las ${hora}.` + (escena.avisos.length ? ' Ojo: ' + escena.avisos.join('; ') + '.' : '');
  $('#estado').classList.toggle('ojo', escena.avisos.length > 0);
  pintarPublicada();
  botones(true);
  $('#bOtra').disabled = E.orden.length < 2;
}

// Foto que no carga o que el navegador no deja exportar: la pieza se salta y se avisa.
function fotoFallo(p, motivo) {
  E.sinFoto.add(p.id);
  E.fuera.push({ p, motivos: [motivo] });
  E.candidatas = E.candidatas.filter((x) => x.id !== p.id);
  E.orden = E.orden.filter((x) => x.id !== p.id);
  pintarConteo();
  toast(`Se saltó ${p.sku}: ${motivo}`);
  if (E.idx >= E.orden.length) E.idx = 0;
  if (E.orden.length) return mostrar(E.orden[E.idx]);
  return sinPieza();
}

function sinPieza() {
  E.actual = null; E.archivo = null; E.escena = null;
  $('#pieza').hidden = true; $('#barra').hidden = true; const v = $('#vacio'); v.hidden = false;
  v.textContent = E.candidatas.length
    ? `Hoy no hay pieza para mostrar: las ${E.candidatas.length} que cumplen las condiciones ya salieron en los últimos ${DIAS_SIN_REPETIR} días. Mejor no publicar que repetir.`
    : 'Hoy no hay pieza para mostrar: ninguna cumple todas las condiciones (disponible, precio fijado, con stock y foto marcada como limpia).';
}

function pintarPublicada() {
  const ya = E.actual && publicadaHoy(E.actual.id);
  $('#bPublicada').hidden = !!ya;
  $('#yaPublicada').hidden = !ya;
}

// Antes de compartir se vuelve a leer la pieza: si cambió el precio se redibuja, si dejó de cumplir se quita.
let verificando = null;
function verificar() {
  if (verificando || !E.actual || E.grabando) return verificando || Promise.resolve();
  const p = E.actual;
  verificando = (async () => {
    try {
      const { data, error } = await supabase.from('products').select(SEL).eq('id', p.id).limit(1);
      if (error) { E.falloRevision = true; return; }
      E.falloRevision = false;
      if (E.actual !== p) return;
      const n = Array.isArray(data) ? data[0] : null;
      const motivos = n ? motivosFuera(n) : ['ya no está en la base'];
      if (n && !motivos.length) { const f = frenoTexto(n); if (f) motivos.push(f); }
      if (motivos.length) {
        E.candidatas = E.candidatas.filter((x) => x.id !== p.id); E.orden = E.orden.filter((x) => x.id !== p.id);
        E.fuera.push({ p: n || p, motivos }); pintarConteo();
        toast(`${p.sku} ya no cumple (${motivos[0]}). Se cambió la pieza.`, 4200);
        if (E.idx >= E.orden.length) E.idx = 0;
        if (E.orden.length) await mostrar(E.orden[E.idx]); else sinPieza();
        return;
      }
      const cambio = ['price_sale', 'name', 'sku', 'warranty', 'slug'].some((k) => String(n[k] ?? '') !== String(p[k] ?? '')) || JSON.stringify(n.images) !== JSON.stringify(p.images) || JSON.stringify(n.vehicle_compatibility) !== JSON.stringify(p.vehicle_compatibility);
      if (cambio) {
        const i = E.candidatas.findIndex((x) => x.id === p.id); if (i >= 0) E.candidatas[i] = n;
        const j = E.orden.findIndex((x) => x.id === p.id); if (j >= 0) E.orden[j] = n;
        toast('La pieza cambió en la base: se volvió a dibujar.');
        await mostrar(n);
      } else {
        E.verificadoAt = Date.now();
        const hora = new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false });
        if (E.escena) $('#estado').textContent = `Precio y stock leídos de la base a las ${hora}.` + (E.escena.avisos.length ? ' Ojo: ' + E.escena.avisos.join('; ') + '.' : '');
      }
    } catch { E.falloRevision = true; /* sin conexión: se reintenta en la próxima revisión */ }
  })().finally(() => { verificando = null; });
  return verificando;
}
// Freno: no se comparte ni se descarga una imagen cuyo precio se leyó hace más de 2 minutos.
function datosFrescos() {
  if (Date.now() - E.verificadoAt <= 120000) return true;
  toast(E.falloRevision ? 'No se pudo revisar el precio y el stock en la base (¿sin conexión?). Sin esa revisión no se comparte.' : 'Revisando precio y stock… toca de nuevo en un momento.', 3600);
  verificar();
  return false;
}

function descargar(archivo) {
  const url = URL.createObjectURL(archivo);
  const a = document.createElement('a'); a.href = url; a.download = archivo.name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
const puedeCompartir = (archivo) => { try { return !!(navigator.share && navigator.canShare && navigator.canShare({ files: [archivo] })); } catch { return false; } };
async function compartir(archivo, queEs) {
  if (!puedeCompartir(archivo)) { descargar(archivo); toast(`Este navegador no comparte archivos: se descargó ${queEs}.`, 3600); return; }
  try {
    await navigator.share({ files: [archivo] });
    if (!publicadaHoy(E.actual.id)) { $('#bPublicada').classList.add('pulso'); toast('Cuando quede publicada: Marcar como publicada.', 3600); }
  } catch (err) {
    if (err && err.name === 'AbortError') return;                     // se cerró la hoja de compartir
    descargar(archivo); toast(`No se pudo compartir: se descargó ${queEs}.`, 3600);
  }
}

async function copiarTexto() {
  const txt = $('#texto').textContent;
  try { await navigator.clipboard.writeText(txt); toast('Texto copiado'); return; } catch { /* se intenta a la antigua */ }
  try {
    const ta = document.createElement('textarea'); ta.value = txt; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, txt.length); const ok = document.execCommand('copy'); ta.remove();
    toast(ok ? 'Texto copiado' : 'No se pudo copiar: mantén apretado el texto y elige Copiar', 3600);
  } catch { toast('No se pudo copiar: mantén apretado el texto y elige Copiar', 3600); }
}

async function marcarPublicada() {
  const p = E.actual; if (!p || publicadaHoy(p.id)) return;
  const b = $('#bPublicada'); b.disabled = true; b.classList.remove('pulso');
  const reg = { fecha: HOY, product_id: Number(p.id), publicado_at: new Date().toISOString(), sync: false };
  if (E.tabla === 'ok') {
    try {
      const { error } = await supabase.from('redes_historias').insert({ fecha: HOY, product_id: Number(p.id) });
      if (!error || error.code === '23505') reg.sync = true;
      else if (faltaTabla(error)) E.tabla = 'falta';
      else E.tabla = 'error';
    } catch { E.tabla = 'error'; }
  }
  E.registro.push(reg);
  const enTelefono = guardarLocal([...leerLocal().filter((r) => clave(r) !== clave(reg)), reg]);
  b.disabled = false;
  pintarConteo(); pintarPublicada();
  if (reg.sync) toast(`Anotada: ${p.sku} no vuelve a salir por ${DIAS_SIN_REPETIR} días.`, 3200);
  else if (enTelefono) toast('Anotada en este teléfono (no se pudo guardar en la base).', 3600);
  else toast('No se pudo anotar: ni la base ni este teléfono dejaron guardar.', 4200);
}
async function deshacerPublicada() {
  const p = E.actual; if (!p) return;
  if (E.tabla === 'ok') {
    try { const { error } = await supabase.from('redes_historias').delete().eq('fecha', HOY).eq('product_id', Number(p.id)); if (error) { toast('No se pudo deshacer: ' + (error.message || 'error')); return; } }
    catch { toast('No se pudo deshacer: sin conexión'); return; }
  }
  E.registro = E.registro.filter((r) => !(r.fecha === HOY && r.product_id === Number(p.id)));
  guardarLocal(leerLocal().filter((r) => !(r.fecha === HOY && Number(r.product_id) === Number(p.id))));
  pintarConteo(); pintarPublicada(); toast('Marca quitada');
}

// ---- Video de 8 segundos: el mismo lienzo animado, grabado en el navegador (sin música) ----
function formatoVideo() {
  try {
    if (typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement.prototype.captureStream !== 'function') return null;
    for (const mime of ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']) {
      if (MediaRecorder.isTypeSupported(mime)) return { mime, ext: mime.startsWith('video/mp4') ? 'mp4' : 'webm' };
    }
  } catch { /* sin grabación */ }
  return null;
}
async function grabarVideo() {
  const fmt = formatoVideo(); const e = E.escena; if (!fmt || !e || E.grabando) return;
  if (!datosFrescos()) return;
  E.grabando = true; E.cancelarVideo = false; limpiarVideo(); botones(false);
  const cv = $('#cv'), ctx = cv.getContext('2d'), caja = $('#lienzo');
  caja.classList.add('grabando'); $('#grabando').hidden = false;
  let stream = null, rec = null; const partes = [];
  try {
    pintar(ctx, e, 0);
    stream = cv.captureStream(30);
    rec = new MediaRecorder(stream, { mimeType: fmt.mime, videoBitsPerSecond: 8000000 });
    rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) partes.push(ev.data); };
    const fin = new Promise((res, rej) => { rec.onstop = () => res(); rec.onerror = (ev) => rej(ev.error || new Error('falló la grabación')); });
    rec.start();
    const t0 = performance.now();
    await new Promise((res) => {
      const paso = (ahora) => {
        const t = (ahora - t0) / 1000;
        if (E.cancelarVideo) return res();
        pintar(ctx, e, Math.min(t, DUR_VIDEO));
        $('#grabando').textContent = `Grabando… ${Math.min(DUR_VIDEO, Math.floor(t) + 1)} de ${DUR_VIDEO} s (no cambies de aplicación)`;
        if (t >= DUR_VIDEO) return res();
        requestAnimationFrame(paso);
      };
      requestAnimationFrame(paso);
    });
    await new Promise((r) => setTimeout(r, 180));   // deja entrar el último cuadro
    if (rec.state !== 'inactive') rec.stop();
    await fin;
    if (E.cancelarVideo) throw new Error('cortado');
    const blob = new Blob(partes, { type: fmt.mime.split(';')[0] });
    if (!blob.size) throw new Error('video vacío');
    const archivo = new File([blob], nombreArchivo(fmt.ext), { type: blob.type });
    E.video = { archivo, url: URL.createObjectURL(blob), ext: fmt.ext };
    $('#videoInfo').textContent = `Video listo: ${DUR_VIDEO} s · ${(blob.size / 1048576).toFixed(1).replace('.', ',')} MB · ${fmt.ext.toUpperCase()}` + (fmt.ext === 'webm' ? '. Ojo: Instagram no recibe WebM; desde el iPhone sale en MP4.' : '');
    const v = $('#videoVista'); v.hidden = false; v.src = E.video.url;
    $('#videoCaja').hidden = false;
  } catch (err) {
    toast(E.cancelarVideo ? 'La grabación se cortó al salir de la página. Hay que repetirla sin cambiar de aplicación.' : 'Este navegador no pudo grabar el video.', 4200);
    try { if (rec && rec.state !== 'inactive') rec.stop(); } catch { /* nada */ }
  } finally {
    try { if (stream) stream.getTracks().forEach((t) => t.stop()); } catch { /* nada */ }
    pintar(ctx, e, null);
    caja.classList.remove('grabando'); $('#grabando').hidden = true;
    E.grabando = false; botones(true); $('#bOtra').disabled = E.orden.length < 2;
  }
}

function eventos() {
  $('#bCompartir').onclick = () => { if (E.archivo && datosFrescos()) compartir(E.archivo, 'la imagen'); };
  $('#bDescargar').onclick = () => { if (E.archivo && datosFrescos()) { descargar(E.archivo); toast('Imagen descargada'); } };
  $('#bCopiar').onclick = copiarTexto;
  $('#bOtra').onclick = () => {
    if (E.orden.length < 2) { toast('No hay otra pieza que cumpla las condiciones.'); return; }
    E.idx = (E.idx + 1) % E.orden.length; guardarElegida(E.orden[E.idx].id); mostrar(E.orden[E.idx]);
  };
  $('#bPublicada').onclick = marcarPublicada;
  $('#bDeshacer').onclick = deshacerPublicada;
  $('#fotos').onclick = (ev) => { const b = ev.target.closest('button[data-foto]'); if (!b || !E.actual || E.grabando) return; E.fotoIdx = Number(b.dataset.foto); mostrar(E.actual, { mismaFoto: true }); };
  const bv = $('#bVideo'); const fmt = formatoVideo();
  if (fmt) { bv.hidden = false; bv.textContent = fmt.ext === 'mp4' ? 'Video 8 s' : 'Video 8 s (WebM)'; bv.onclick = grabarVideo; }
  $('#bVideoCompartir').onclick = () => { if (E.video && datosFrescos()) compartir(E.video.archivo, 'el video'); };
  $('#bVideoDescargar').onclick = () => { if (E.video && datosFrescos()) { descargar(E.video.archivo); toast('Video descargado'); } };
  $('#videoVista').onerror = () => { $('#videoVista').hidden = true; };   // si el navegador no deja previsualizar, igual se puede compartir
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (E.grabando) E.cancelarVideo = true; } else verificar(); });
  setInterval(() => { if (!document.hidden) verificar(); }, 60000);
}

async function iniciar() {
  const session = await requireAdmin(); if (!session) return;
  $('#sub').textContent = new Date().toLocaleDateString('es-CL', { timeZone: 'America/Santiago', weekday: 'long', day: 'numeric', month: 'long' }) + ' · ' + ((session.user && session.user.email) || '');
  eventos();
  try {
    const [, , emblema] = await Promise.all([cargarPiezas(), cargarRegistro(), cargarImagen(location.origin + '/img/logo/emblema-saravia-1000.png'), cargarFuentes()]);
    E.emblema = emblema;
  } catch (err) {
    $('#conteo').textContent = 'No se pudo leer la base: ' + (err.message || err) + '. Recarga la página.';
    return;
  }
  E.orden = ordenDelDia(E.candidatas, E.registro, HOY);
  pintarConteo();
  if (!E.orden.length) { sinPieza(); return; }
  const elegida = leerElegida();
  const hechasHoy = E.registro.filter((r) => r.fecha === HOY).sort((a, b) => String(b.publicado_at || '').localeCompare(String(a.publicado_at || '')));
  let i = elegida != null ? E.orden.findIndex((p) => Number(p.id) === elegida) : -1;
  if (i < 0 && hechasHoy.length) i = E.orden.findIndex((p) => Number(p.id) === hechasHoy[0].product_id);
  E.idx = i >= 0 ? i : 0;
  await mostrar(E.orden[E.idx]);
}

if (typeof document !== 'undefined' && document.getElementById('historia-app')) {
  window.__historia = { E, pintar, componer };   // para revisar el lienzo desde la consola
  iniciar().catch((err) => { console.error(err); const c = $('#conteo'); if (c) c.textContent = 'Algo falló al armar la historia: ' + (err.message || err); });
}
