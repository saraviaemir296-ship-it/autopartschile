// FOTO LIMPIA + PROMOCIÓN CON UN BOTÓN (02-12-2026).
// Lo usan la ficha de la pieza (acción rápida) y la pantalla Ingreso de auto.
// Pasos: recorta la foto real (modelo de recorte en el navegador, igual que /admin/recortador.html),
// guarda la foto limpia en fondo blanco (para la web y Mercado Libre), usa o crea el PNG del auto
// y dibuja la promoción 1080×1350 con la plantilla de la marca (logo, auto, fotos reales, motor,
// compatibilidad, N° de parte, garantía y precio). La promoción queda en la ficha y el Publicador
// la deja esperando la aprobación de Emir antes de publicarla en ningún lado.
import { supabase } from '/admin/admin-common.js';

const W = 1080, H = 1350, ROJO = '#d6121c', F = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
const BUCKET = 'product-images';
const abs = (u) => (!u ? '' : /^https?:/.test(u) ? u : location.origin + (u.startsWith('/') ? '' : '/') + u);
const clp = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('es-CL');
const esElectrica = (n) => /el[eé]ctric|electr[oó]nic|computador|\becu\b|sensor|m[oó]dulo|bobina|alternador|motor de partida|radio|pantalla|tablero|switch|rel[eé]|airbag|\bbcm\b|\babs\b|alzavidrio|bomba de bencina|foco|farol|[oó]ptico/i.test(n || '');
const esPesada = (n) => /^\s*(motor|culata|caja (de cambios|autom|mec)|transmisi)/i.test(n || '');

// ---------- recorte ----------
let _rb = null;
export async function modeloRecorte() {
  if (_rb) return _rb;
  const mod = await import('https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.5.5/+esm');
  _rb = (src) => mod.removeBackground(src, { output: { format: 'image/png', quality: 0.9 } });
  return _rb;
}
async function bajar(url) { const r = await fetch(abs(url), { mode: 'cors' }); if (!r.ok) throw new Error('No pude bajar la foto'); return await r.blob(); }
export function cargarImg(src) {
  return new Promise((ok, mal) => { if (!src) return ok(null); const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => ok(im); im.onerror = () => mal(new Error('No pude abrir ' + src)); im.src = src instanceof Blob ? URL.createObjectURL(src) : abs(src); });
}
// Recorta al contenido (sin bordes transparentes).
async function aRecortado(png) {
  const bmp = await createImageBitmap(png); const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(bmp, 0, 0, w, h);
  const a = x.getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) if (a[(y * w + i) * 4 + 3] > 16) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return c;
  const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1; o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height); return o;
}
// Pieza recortada → fondo blanco cuadrado 1200, centrada con margen (lo que pide Mercado Libre).
function aBlanco(cv) {
  const S = 1200, pad = Math.round(S * 0.07), s = Math.min((S - 2 * pad) / cv.width, (S - 2 * pad) / cv.height);
  const o = document.createElement('canvas'); o.width = S; o.height = S; const x = o.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, S, S); x.imageSmoothingQuality = 'high';
  x.drawImage(cv, Math.round((S - cv.width * s) / 2), Math.round((S - cv.height * s) / 2), Math.round(cv.width * s), Math.round(cv.height * s)); return o;
}
const aBlob = (cv, tipo, q) => new Promise((ok, mal) => cv.toBlob((b) => (b ? ok(b) : mal(new Error('No pude generar la imagen'))), tipo, q));
async function subir(path, blob, tipo) {
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: tipo, upsert: false, cacheControl: '31536000' });
  if (error) throw error; return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

// ---------- plantilla ----------
function rr(x, X, Y, w, h, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); }
function ajustar(x, txt, maxW, size, min, peso) { let s = size; do { x.font = `${peso} ${s}px ${F}`; if (x.measureText(txt).width <= maxW) break; s -= 2; } while (s > min); return s; }
function lineas(x, txt, maxW, max) {
  const ws = String(txt || '').split(/\s+/).filter(Boolean), out = []; let l = '';
  for (const w of ws) { const t = l ? l + ' ' + w : w; if (x.measureText(t).width > maxW && l) { out.push(l); l = w; if (out.length === max) break; } else l = t; }
  if (l && out.length < max) out.push(l); return out;
}
function contener(x, im, X, Y, w, h, sombra) {
  if (!im) return; const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, r = Math.min(w / iw, h / ih), dw = iw * r, dh = ih * r;
  x.save(); if (sombra) { x.shadowColor = 'rgba(0,0,0,.28)'; x.shadowBlur = 24; x.shadowOffsetY = 12; }
  x.drawImage(im, X + (w - dw) / 2, Y + (h - dh) / 2, dw, dh); x.restore();
}
function cubrir(x, im, X, Y, w, h) {
  if (!im) return; const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, r = Math.max(w / iw, h / ih), dw = iw * r, dh = ih * r;
  x.drawImage(im, X + (w - dw) / 2, Y + (h - dh) / 2, dw, dh);
}
function chip(x, X, Y, w, txt) { x.fillStyle = 'rgba(17,17,17,.88)'; rr(x, X, Y, w, 40, 8); x.fill(); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; ajustar(x, txt, w - 20, 21, 14, 800); x.fillText(txt, X + w / 2, Y + 21); }

// Textos de la promoción a partir de la ficha y el auto. Nada se inventa: si falta un dato, no se dibuja.
export function textos(p, v) {
  const marca = (v && v.marca) || p.brand || 'Suzuki', modelo = (v && v.modelo) || '';
  const comp = p.vehicle_compatibility && !Array.isArray(p.vehicle_compatibility) ? p.vehicle_compatibility : {};
  let pieza = String(p.name || '').split(new RegExp('\\s' + marca + '\\s', 'i'))[0].replace(/\s+\d{4}(-\d{4})?\s*$/, '').trim();
  if (pieza.length > 46) pieza = pieza.replace(/\s*\(.*?\)\s*/g, ' ').trim();
  const motor = String((v && v.motor) || comp.engine || ''); const cod = (motor.toUpperCase().match(/\b[A-Z]\d{2}[A-Z]{1,2}\b/) || [''])[0];
  const anios = comp.years || ((v && v.anio_desde) ? v.anio_desde + (v.anio_hasta && v.anio_hasta !== v.anio_desde ? '-' + v.anio_hasta : '') : '');
  const cil = (motor.match(/\d\.\d/) || [''])[0];
  return {
    titulo: pieza + (modelo ? ' · ' + marca + ' ' + modelo : ''),
    t1: [marca, modelo, cil, cod].filter(Boolean).join(' ').toUpperCase(),
    t2: 'Original usada · de un ' + [modelo, v && v.color].filter(Boolean).join(' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()) + ' en desarme',
    badge: 'ORIGINAL ' + marca.toUpperCase(),
    motor: cod || cil,
    compat: [marca, comp.model || modelo, cil, anios].filter(Boolean).join(' '),
    oem: String(p.oem_number || '').trim(),
    gar: esElectrica(p.name) ? 'Se prueba antes de la entrega y le mandamos el video'
      : 'Garantía de funcionamiento 7 días' + (esPesada(p.name) ? ' · instalada en taller con boleta' : ''),
    precio: clp(p.price_sale),
  };
}

export async function dibujarPromo(cv, { t, recorte, auto, minis = [], logo }) {
  cv.width = W; cv.height = H; const x = cv.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.textBaseline = 'alphabetic';
  if (logo) { const lh = 96, lw = lh * ((logo.naturalWidth || 300) / (logo.naturalHeight || 100)); x.drawImage(logo, (W - lw) / 2, 30, lw, lh); }
  // título
  x.fillStyle = ROJO; rr(x, 40, 132, W - 80, 84, 6); x.fill();
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; ajustar(x, t.titulo, W - 120, 50, 28, 900); x.fillText(t.titulo, W / 2, 175);
  // auto + datos del auto + sello
  const autoW = auto && (auto.naturalWidth / auto.naturalHeight) > 1.6 ? 300 : 200;
  if (auto) contener(x, auto, 40, 232, autoW, 150, false);
  x.font = `900 24px ${F}`; const bw = x.measureText(t.badge).width + 32, bx = W - 40 - bw;
  x.fillStyle = '#111'; rr(x, bx, 283, bw, 48, 8); x.fill(); x.fillStyle = '#fff'; x.textAlign = 'center'; x.fillText(t.badge, bx + bw / 2, 308);
  const tx = 40 + (auto ? autoW + 22 : 0), tw = bx - 18 - tx; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  x.fillStyle = ROJO; ajustar(x, t.t1, tw, 36, 22, 900); x.fillText(t.t1, tx, 290);
  x.fillStyle = '#222'; x.font = `600 25px ${F}`; lineas(x, t.t2, tw, 2).forEach((l, i) => x.fillText(l, tx, 328 + i * 31));
  // fotos
  const py = 398, ph = 520, mw = Math.round((W - 80 - 12) * 1.35 / 2.35), sx = 40 + mw + 12, sw = W - 40 - sx;
  const g = x.createLinearGradient(0, py, 0, py + ph); g.addColorStop(0, '#f6f6f6'); g.addColorStop(1, '#e9e9e9');
  x.fillStyle = g; rr(x, 40, py, mw, ph, 14); x.fill();
  contener(x, recorte, 40 + mw * 0.04, py + 18, mw * 0.92, ph - 18 - 62, true);
  chip(x, 52, py + ph - 52, mw - 24, 'FOTO REAL · ' + (t.estado === 'en_vehiculo' ? 'EN EL AUTO' : 'DESMONTADA'));
  const mh = (ph - 12) / 2;
  for (let i = 0; i < 2; i++) {
    const my = py + i * (mh + 12), m = minis[i];
    x.save(); rr(x, sx, my, sw, mh, 14); x.clip();
    if (m && m.img) cubrir(x, m.img, sx, my, sw, mh); else { x.fillStyle = '#eee'; x.fillRect(sx, my, sw, mh); }
    x.restore(); if (m && m.chip) chip(x, sx + 12, my + mh - 52, sw - 24, m.chip);
  }
  // motor + compatibilidad (+ N° de parte)
  const dy = py + ph + 16, dh = 112;
  x.save(); rr(x, 40, dy, W - 80, dh, 10); x.clip();
  x.fillStyle = '#111'; x.fillRect(40, dy, W - 80, dh);
  let bx2 = 40;
  if (t.motor) { x.fillStyle = ROJO; x.fillRect(40, dy, 150, dh); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = `900 22px ${F}`; x.fillText('MOTOR', 115, dy + 36); ajustar(x, t.motor, 130, 40, 22, 900); x.fillText(t.motor, 115, dy + 84); bx2 = 190; }
  x.restore(); x.textAlign = 'left'; x.fillStyle = '#fff';
  x.font = `700 21px ${F}`; x.fillText('Compatible con', bx2 + 18, dy + 30);
  ajustar(x, t.compat, W - 40 - bx2 - 36, 30, 18, 900); x.fillText(t.compat, bx2 + 18, dy + 66);
  x.font = `700 21px ${F}`; x.fillText(t.oem ? 'N° de parte ' + t.oem + ' · confirmamos con su patente' : 'Confirmamos con su patente antes de vender', bx2 + 18, dy + 97);
  // garantía, precio y pie
  x.textAlign = 'center'; x.fillStyle = '#222'; ajustar(x, t.gar, W - 80, 24, 16, 700); x.fillText(t.gar, W / 2, dy + dh + 40);
  x.fillStyle = '#111'; ajustar(x, t.precio, W - 80, 118, 60, 900); x.fillText(t.precio, W / 2, dy + dh + 160);
  x.fillStyle = ROJO; x.fillRect(0, H - 62, W, 62); x.fillStyle = '#fff'; x.textBaseline = 'middle';
  const pie = 'desarmaduriasaravia.cl · WhatsApp +56 9 5381 7335 · La Pintana';
  ajustar(x, pie, W - 60, 27, 18, 800); x.fillText(pie, W / 2, H - 31);
  return cv;
}

// ---------- todo junto ----------
// paso(texto) informa el avance en pantalla. Devuelve { promo, fotoLimpia }.
export async function crearPromo(productId, paso = () => {}) {
  paso('Leyendo la ficha…');
  const { data: p, error } = await supabase.from('products').select('id,sku,name,brand,price_sale,precio_estado,oem_number,images,vehicle_compatibility,vehiculo_id,part_status,imagen_promocional_url').eq('id', productId).single();
  if (error || !p) throw new Error('No encontré la pieza');
  if (!(Number(p.price_sale) > 0) || p.precio_estado !== 'fijado') throw new Error('Falta que Emir apruebe el precio de esta pieza');
  const fotos = (Array.isArray(p.images) ? p.images : []).filter((u) => u && u !== p.imagen_promocional_url && !/promo|foto-limpia|recorte/i.test(u));
  if (!fotos.length) throw new Error('La pieza no tiene fotos reales todavía');
  let v = null;
  if (p.vehiculo_id) { const r = await supabase.from('vehiculos').select('id,marca,modelo,motor,color,anio_desde,anio_hasta,images,imagen_png_url').eq('id', p.vehiculo_id).maybeSingle(); v = r.data || null; }
  paso('Cargando el recortador (la primera vez tarda un poco)…'); const rb = await modeloRecorte();
  paso('Recortando la foto de la pieza…');
  const recorte = await aRecortado(await rb(await bajar(fotos[0])));
  const ts = Date.now(), sku = String(p.sku || p.id).replace(/[^A-Za-z0-9_-]/g, '_');
  paso('Guardando la foto limpia…');
  const fotoLimpia = await subir(`png/foto-limpia-${p.id}-${ts}.jpg`, await aBlob(aBlanco(recorte), 'image/jpeg', 0.9), 'image/jpeg');
  const g1 = await supabase.rpc('recortador_guardar', { p_tipo: 'product', p_id: p.id, p_url: fotoLimpia }); if (g1.error) throw g1.error;
  let auto = null;
  if (v) {
    if (v.imagen_png_url) auto = await cargarImg(v.imagen_png_url).catch(() => null);
    else if (Array.isArray(v.images) && v.images.length) {
      paso('Recortando el auto…');
      const ac = await aRecortado(await rb(await bajar(v.images[0])));
      const url = await subir(`png/auto-${v.id}-${ts}.png`, await aBlob(ac, 'image/png'), 'image/png');
      await supabase.rpc('recortador_guardar', { p_tipo: 'vehiculo', p_id: v.id, p_url: url }); auto = ac;
    }
  }
  paso('Armando la promoción…');
  const minis = [];
  for (const [i, u] of fotos.slice(1, 3).entries()) minis.push({ img: await cargarImg(u).catch(() => null), chip: i === 0 ? 'FOTO REAL' : 'OTRO ÁNGULO' });
  if (!minis.length) minis.push({ img: await cargarImg(fotos[0]).catch(() => null), chip: 'FOTO REAL' });
  const logo = await cargarImg('/img/logo/desarmaduria-saravia.svg').catch(() => null);
  const t = textos(p, v); t.estado = p.part_status;
  const cv = await dibujarPromo(document.createElement('canvas'), { t, recorte, auto, minis, logo });
  paso('Guardando la promoción…');
  const promo = await subir(`promo/${sku}-${ts}.jpg`, await aBlob(cv, 'image/jpeg', 0.9), 'image/jpeg');
  const { error: e2 } = await supabase.from('products').update({ imagen_promocional_url: promo }).eq('id', p.id);
  if (e2) throw e2;
  paso('Listo'); return { promo, fotoLimpia };
}
