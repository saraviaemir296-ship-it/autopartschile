/* AutopartsChile — tienda: buscador Año→Marca→Modelo, menú por pieza y
   carruseles por categoría. Todo sale de la base real (Supabase); no hay
   productos, precios ni fotos inventadas. */
(function () {
  'use strict';
  var URL_ = 'https://zlyforhywunqhitrdreo.supabase.co';
  var KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpseWZvcmh5d3VucWhpdHJkcmVvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE4MDMyNzUsImV4cCI6MjA5NzM3OTI3NX0.jQs_DTUWevii5dxjFSHVcRGrtT0XnKfoLkkxB9BuJAw';
  var WA = '56953817335';

  // Orden y nombre de las categorías que ve el cliente
  var CATS = [
    ['Motores y componentes', 'c-motor'], ['Cajas de cambio y transmisión', 'c-caja'],
    ['Parachoques', 'c-parachoque'], ['Carrocería', 'c-carroceria'], ['Puertas y portalón', 'c-puerta'],
    ['Ópticos y focos', 'c-optico'], ['Espejos', 'c-espejo'], ['Eléctrico y electrónica', 'c-electrico'],
    ['Aire acondicionado y calefacción', 'c-aire'], ['Refrigeración', 'c-refri'],
    ['Suspensión y ejes', 'c-suspension'], ['Dirección', 'c-direccion'], ['Frenos', 'c-frenos'],
    ['Interior', 'c-interior'], ['Airbags y seguridad', 'c-airbag'], ['Combustible', 'c-combustible'],
    ['Vidrios y alzavidrios', 'c-vidrio'], ['Vehículo completo', 'c-vehiculo'], ['Otros repuestos', 'c-otros']
  ];
  var ICON = {}; CATS.forEach(function (c) { ICON[c[0]] = '<svg class="i" aria-hidden="true"><use href="/img/i.svg#' + c[1] + '"></use></svg>'; });

  function plain(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }

  // Categorías oficiales (las mismas del filtro). Si la base ya trae una, manda la base (normalizada el 01-12-2026).
  var CANON = ['Airbags y seguridad', 'Parachoques', 'Puertas y portalón', 'Espejos', 'Ópticos y focos', 'Cajas de cambio y transmisión',
    'Aire acondicionado y calefacción', 'Refrigeración', 'Eléctrico y electrónica', 'Combustible', 'Frenos', 'Dirección', 'Suspensión y ejes',
    'Vidrios y alzavidrios', 'Interior', 'Carrocería', 'Vehículo completo', 'Motores y componentes', 'Otros repuestos'];
  var CANON_P = {};
  function categoria(cat, name) {
    if (!CANON_P.__ok) { CANON.forEach(function (x) { CANON_P[plain(x)] = x; }); CANON_P.__ok = true; }
    var n = plain(name), c = plain(cat);
    if (CANON_P[c] && c !== '__ok') return CANON_P[c];
    function t(re, s) { return re.test(s); }
    if (t(/airbag/, n) || t(/airbag|seguridad/, c)) return 'Airbags y seguridad';
    if (t(/parachoque/, n)) return 'Parachoques';
    if (t(/^(puerta|portalon)/, n) || t(/puerta/, c)) return 'Puertas y portalón';
    if (t(/^espejo/, n) || t(/espejo/, c)) return 'Espejos';
    if (t(/(^|\s)(foco|focos|optico|opticos|faro|neblinero)/, n) || t(/iluminacion/, c)) return 'Ópticos y focos';
    if (t(/^(caja de cambio|caja automatica|caja mecanica|caja de transmision)/, n) || t(/transmision|caja de cambio/, c)) return 'Cajas de cambio y transmisión';
    if (t(/aire acondicionado|compresor|calefaccion|blower|soplador|evaporador|condensador/, n) || t(/aire acondicionado|calefaccion|climatizacion|soplador/, c)) return 'Aire acondicionado y calefacción';
    if (t(/radiador|electroventilador|coolant|manguera|termostato|bomba de agua/, n) || t(/refrigeracion/, c)) return 'Refrigeración';
    if (t(/\becu\b|\bbcm\b|computador|radio|tablero (de )?instrumento|alternador|motor de partida|sensor|modulo|inmovilizador/, n) || t(/electric|electronic|ecu|tablero/, c)) return 'Eléctrico y electrónica';
    if (t(/bencina|combustible|estanque|inyector/, n) || t(/combustible/, c)) return 'Combustible';
    if (t(/freno|\babs\b|caliper|servo/, n) || t(/freno/, c)) return 'Frenos';
    if (t(/cremallera|direccion|\beps\b/, n) || t(/direccion/, c)) return 'Dirección';
    if (t(/amortiguador|espiral|bandeja|munon|masa|homocinetica|\beje\b|resorte/, n) || t(/suspension/, c)) return 'Suspensión y ejes';
    if (t(/parabrisas|vidrio|alzavidrio/, n) || t(/vidrio/, c)) return 'Vidrios y alzavidrios';
    if (t(/asiento|cinturon|torpedo|tapiz|consola/, n) || t(/interior/, c)) return 'Interior';
    if (t(/capot|capo\b|tapabarro|guardafango|refuerzo|chapa|bisagra|maleta/, n) || t(/carroceria/, c)) return 'Carrocería';
    if (t(/vehiculo completo/, c) || t(/completo$/, n) && t(/pick ?up/, n)) return 'Vehículo completo';
    if (t(/motor/, c) || t(/motor|culata|multiple|aceleracion|carter|ciguenal|polea|soporte/, n)) return 'Motores y componentes';
    return 'Otros repuestos';
  }

  var MAKES = ['Suzuki', 'Chevrolet', 'Kia', 'Hyundai', 'Jeep', 'Nissan', 'Toyota', 'Mitsubishi', 'Peugeot', 'Ford', 'Mazda'];
  var MODELS = ['Grand Cherokee', 'Grand Nomade', 'Alto 800', 'Alto K10', 'S-Presso', 'S-Cross', 'SX4 Crossover', 'Celerio', 'Alto', 'Swift Dzire', 'Dzire', 'Swift', 'SX4', 'Baleno', 'Vitara', 'Ciaz', 'Ignis', 'Mastervan', 'D-Max', 'Optima', 'Cerato', 'Morning', 'Spark', 'Santa Fe'];
  function cap(s) { s = String(s || '').trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : ''; }

  // --- Búsqueda: sinónimos chilenos, plurales, palabras vacías y orden por relevancia ---
  var STOP = { de: 1, del: 1, la: 1, el: 1, los: 1, las: 1, para: 1, con: 1, sin: 1, y: 1, o: 1, un: 1, una: 1, en: 1, mi: 1, auto: 1, repuesto: 1, repuestos: 1, pieza: 1, piezas: 1, busco: 1, necesito: 1, tienen: 1, original: 1, usado: 1, usada: 1 };
  var SYN = [
    ['optico', 'foco', 'farol', 'faro', 'luz'], ['tapabarro', 'guardabarro', 'guardafango', 'aleta'], ['mascara', 'parrilla', 'rejilla'],
    ['portalon', 'maleta', 'maletero', 'quinta'], ['parachoque', 'bumper', 'paragolpe', 'defensa'], ['capot', 'capo'],
    ['computador', 'ecu', 'ecm', 'centralita', 'modulo'], ['mariposa', 'aceleracion', 'tbi', 'obturador'], ['homocinetica', 'semieje', 'palier', 'junta'],
    ['partida', 'arranque', 'burro'], ['sinoptico', 'tablero', 'velocimetro', 'instrumento', 'cluster', 'tacometro'], ['cuna', 'subchasis', 'puente'],
    ['munon', 'mangueta', 'portamaza'], ['espejo', 'retrovisor'], ['alzavidrio', 'elevavidrio', 'levantavidrio'], ['caja', 'transmision'],
    ['culata', 'cabeza'], ['manubrio', 'volante'], ['llanta', 'aro', 'rueda'], ['bandeja', 'brazo'], ['amortiguador', 'strut'],
    ['telecomando', 'mando', 'palanca'], ['chapa', 'cerradura', 'pestillo'], ['manilla', 'tirador'], ['radiador', 'enfriador'],
    ['electroventilador', 'ventilador', 'electro'], ['bencina', 'combustible', 'gasolina'], ['silenciador', 'escape', 'mofle'],
    ['oxigeno', 'lambda', 'o2'], ['detonacion', 'golpeteo', 'knock'], ['balizas', 'hazard', 'emergencia'], ['limpiaparabrisas', 'plumilla', 'wiper'],
    ['sapito', 'lavaparabrisas', 'washer'], ['guantera', 'gaveta'], ['cinturon', 'cinturones'], ['airbag', 'bolsa'], ['compresor', 'aire'],
    ['tambor', 'campana'], ['suzuki', 'suzuky', 'susuki'], ['celerio', 'selerio'], ['chevrolet', 'chevrole', 'chevy'], ['cremallera', 'direccion'], ['embrague', 'clutch'], ['piola', 'cable'], ['estanque', 'tanque', 'deposito']
  ];
  var SYNMAP = {}; SYN.forEach(function (g) { g.forEach(function (w) { SYNMAP[w] = g; }); });
  function stem(w) { if (w.length > 4 && /es$/.test(w) && !/[aeiou]es$/.test(w)) return w.slice(0, -2); if (w.length > 3 && /s$/.test(w)) return w.slice(0, -1); return w; }
  function qTokens(q) {
    return plain(q).replace(/[^a-z0-9ñ ]/g, ' ').split(/\s+/).filter(function (w) { return w && !STOP[w]; }).map(function (w) {
      var st = stem(w), g = SYNMAP[st] || SYNMAP[w];
      return g ? g : [st];
    });
  }
  // Distancia de edición (Levenshtein) con tope: solo para corregir errores de tipeo cortos.
  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    // Damerau: dos letras cambiadas de lugar ("swfit" → "swift") cuentan como un solo error.
    var prev2 = null, prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i]; var best = i;
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return max + 1;
      prev2 = prev; prev = cur;
    }
    return prev[b.length];
  }
  var VOCAB = null;
  function vocab(items) {
    if (VOCAB) return VOCAB;
    var seen = {};
    items.forEach(function (p) { p.search.split(/\s+/).forEach(function (w) { if (w.length >= 3 && !/^\d+$/.test(w)) seen[w] = 1; }); });
    VOCAB = Object.keys(seen);
    return VOCAB;
  }
  // Si una palabra buscada no aparece en ningún repuesto, se agregan las palabras del catálogo más parecidas.
  function fixTypos(toks, items) {
    var V = vocab(items), all = ' ' + V.join(' ') + ' ';
    return toks.map(function (g) {
      var known = g.some(function (w) { return all.indexOf(w) !== -1; });
      if (known) return g;
      var w = g[0]; if (w.length < 4) return g;
      var max = w.length >= 7 ? 2 : 1, out = [];
      for (var i = 0; i < V.length && out.length < 4; i++) if (lev(w, V[i], max) <= max) out.push(V[i]);
      return out.length ? g.concat(out) : g;
    });
  }
  function qScore(p, toks) {
    var hit = 0, sc = 0;
    for (var i = 0; i < toks.length; i++) {
      var ok = false, inName = false;
      for (var j = 0; j < toks[i].length; j++) { var w = toks[i][j]; if (p.search.indexOf(w) !== -1) { ok = true; if (p.nameP.indexOf(w) !== -1) inName = true; } }
      if (ok) { hit++; sc += inName ? 3 : 1; }
    }
    return { hit: hit, sc: sc };
  }
  function normMake(m) { var p = plain(m); for (var i = 0; i < MAKES.length; i++) if (plain(MAKES[i]) === p) return MAKES[i]; return cap(m); }
  // "Sx4" y "SX4" son el mismo modelo: se usa la escritura de la lista MODELS cuando calza.
  function normModel(m) { var s0 = String(m || '').trim(), p = plain(s0); for (var i = 0; i < MODELS.length; i++) if (plain(MODELS[i]) === p) return MODELS[i]; return s0; }

  // Vehículo de cada pieza: primero la ficha del vehículo, si no, el texto de compatibilidad
  function vehiculo(p) {
    var v = p.vehiculos;
    if (v && v.marca) return { marca: normMake(v.marca), modelo: normModel(v.modelo), desde: +v.anio_desde || null, hasta: +v.anio_hasta || +v.anio_desde || null, motor: v.motor || '' };
    var vc = p.vehicle_compatibility, txt = '';
    if (vc && typeof vc === 'object' && !Array.isArray(vc)) {
      var yr = String(vc.years || vc.year || '').match(/(\d{4})\D+(\d{4})|(\d{4})/);
      return { marca: normMake(vc.make || ''), modelo: normModel(vc.model), desde: yr ? +(yr[1] || yr[3]) : null, hasta: yr ? +(yr[2] || yr[3]) : null, motor: vc.engine || '' };
    }
    if (Array.isArray(vc)) txt = vc.map(function (x) { return typeof x === 'string' ? x : [x.make, x.model, x.years].join(' '); }).join(' ');
    else txt = String(vc || '');
    var pt = plain(txt), mk = '', md = '';
    MAKES.forEach(function (m) { if (!mk && pt.indexOf(plain(m)) !== -1) mk = m; });
    MODELS.forEach(function (m) { if (!md && pt.indexOf(plain(m)) !== -1) md = m; });
    var y = txt.match(/((?:19|20)\d{2})\s*(?:-|–|a)\s*((?:19|20)\d{2})/) || txt.match(/\b((?:19|20)\d{2})\b/);
    return { marca: mk, modelo: md, desde: y ? +y[1] : null, hasta: y ? +(y[2] || y[1]) : null, motor: '' };
  }

  function realImg(p) {
    var imgs = Array.isArray(p.images) ? p.images : [];
    for (var i = 0; i < imgs.length; i++) {
      var u = typeof imgs[i] === 'string' ? imgs[i] : (imgs[i] && imgs[i].url);
      if (u && !/favicon|placeholder|logo/i.test(u)) return u;
    }
    return '';
  }

  // Foto liviana generada por scripts/miniaturas.py; si no existe, vuelve a la original.
  function imgAttrs(u, sz) {
    var m = String(u || '').match(/^((?:https:\/\/desarmaduriasaravia\.cl)?\/img\/.+)\.(?:jpe?g|png)(?:\?.*)?$/i);
    if (!m) return 'src="' + esc(u) + '"';
    return 'src="' + esc(m[1] + '-' + sz + '.webp') + '" onerror="this.onerror=null;this.src=\'' + esc(u) + '\'"';
  }

  function money(n) { return '$' + Math.round(Number(n)).toLocaleString('es-CL'); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function href(p) { return p.slug ? '/repuesto/' + encodeURIComponent(p.slug) : '/producto?sku=' + encodeURIComponent(p.sku); }
  function vehTxt(v) {
    if (!v.marca && !v.modelo) return '';
    var y = v.desde ? (v.hasta && v.hasta !== v.desde ? v.desde + '–' + v.hasta : String(v.desde)) : '';
    var auto = [v.marca, v.modelo, v.motor].filter(Boolean).join(' ');
    return y ? auto + ' · ' + y : auto;
  }

  var cache = null, REC = {};
  function load() {
    if (cache) return cache;
    var q = 'products?select=sku,name,slug,price_sale,images,category,part_status,stock,brand,vehicle_compatibility,created_at,oem_number,tags,vehiculos(marca,modelo,anio_desde,anio_hasta,motor)' +
      '&is_active=eq.true&deleted_at=is.null&price_sale=gt.0&stock=gt.0&sku=not.like.QA-*&order=created_at.desc,id.desc';
    // La API entrega como máximo 1.000 filas por pedido: se pide de a 1.000 hasta traer todo el catálogo.
    function page(off, acc) {
      return fetch(URL_ + '/rest/v1/' + q + '&limit=1000&offset=' + off, { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (rows) { acc = acc.concat(rows); return rows.length < 1000 || off >= 20000 ? acc : page(off + 1000, acc); });
    }
    // Primero la copia en caché de Netlify (no gasta transferencia de Supabase); si falla, directo a Supabase.
    function viaCache() {
      return fetch('/.netlify/functions/catalogo').then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (rows) { if (!Array.isArray(rows) || !rows.length) throw new Error('vacio'); return rows; });
    }
    // 28-12 (Emir): estilo único de tarjeta. Las piezas con recorte real usan ese recorte (sin afiches ni textos encima).
    // Piloto de tarjetas recortadas APAGADO hasta que Emir apruebe el estilo para todo el catálogo (SV-0361):
    // 6 tarjetas distintas entre más de 1.000 mezclarían estilos. Para encenderlo: PILOTO_RECORTES = true.
    var PILOTO_RECORTES = false;
    var recP = !PILOTO_RECORTES ? Promise.resolve() : fetch('/img/recortes/index.json').then(function (r) { return r.ok ? r.json() : {}; }).then(function (j) { REC = (j && j.piezas) || {}; }).catch(function () {});
    cache = Promise.all([viaCache().catch(function () { return page(0, []); }), recP]).then(function (x) { return x[0]; })
      .then(function (rows) {
        return rows.filter(function (p) { return !/vendid|no_disponible/.test(p.part_status || ''); }).map(function (p) {
          var v = vehiculo(p);
          return {
            sku: p.sku, name: p.name, slug: p.slug, price: Number(p.price_sale), img: realImg(p), stock: Number(p.stock) || 0,
            cc: ccList([p.name, vehTxt(v), v.motor].join(' ')), ts: Date.parse(p.created_at) || 0,
            cat: categoria(p.category, p.name), v: v, veh: vehTxt(v), href: href(p),
            nameP: plain(p.name), search: plain([p.sku, p.name, p.category, vehTxt(v), v.motor, p.brand, p.oem_number, (p.tags || []).join(' '),
              (p.vehicle_compatibility && Array.isArray(p.vehicle_compatibility.also) ? p.vehicle_compatibility.also.join(' ') : '')].join(' ')).replace(/[-.\/·]/g, ' ') + ' ' + plain(p.oem_number || '').replace(/[^a-z0-9]/g, '')
          };
        });
      });
    return cache;
  }

  // ---------- Favoritos (navegador + cuenta si hay sesión) ----------
  function favs() { try { return JSON.parse(localStorage.getItem('apcFav') || '[]'); } catch (e) { return []; } }
  function isFav(sku) { return favs().indexOf(sku) !== -1; }
  function sess() { try { var x = JSON.parse(localStorage.getItem('sb-zlyforhywunqhitrdreo-auth-token') || 'null'); return x && x.access_token && x.expires_at * 1000 > Date.now() ? x : null; } catch (e) { return null; } }
  function toggleFav(sku, btn) {
    var a = favs(), on = a.indexOf(sku) === -1;
    a = on ? a.concat([sku]) : a.filter(function (x) { return x !== sku; });
    try { localStorage.setItem('apcFav', JSON.stringify(a)); } catch (e) {}
    document.querySelectorAll('.apc-fav[data-sku="' + sku.replace(/"/g, '') + '"]').forEach(function (b) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    var x = sess();
    if (x) {
      var h = { apikey: KEY, Authorization: 'Bearer ' + x.access_token, 'Content-Type': 'application/json', Prefer: 'return=minimal,resolution=ignore-duplicates' };
      if (on) fetch(URL_ + '/rest/v1/clientes_favoritos', { method: 'POST', headers: h, body: JSON.stringify({ user_id: x.user.id, sku: sku }) });
      else fetch(URL_ + '/rest/v1/clientes_favoritos?user_id=eq.' + x.user.id + '&sku=eq.' + encodeURIComponent(sku), { method: 'DELETE', headers: h });
    } else if (on && !sessionStorage.getItem('apcFavTip')) {
      try { sessionStorage.setItem('apcFavTip', '1'); } catch (e) {}
      var t = document.createElement('div'); t.className = 'apc-toast'; t.innerHTML = '<svg class=i aria-hidden=true><use href=/img/i.svg#heart></use></svg> Guardado en este navegador. <a href="/cuenta">Cree su cuenta</a> para tenerlo en todos sus dispositivos.';
      document.body.appendChild(t); setTimeout(function () { t.remove(); }, 6000);
    }
    if (on && window.gtag) try { gtag('event', 'add_to_wishlist', { items: [{ item_id: sku }] }); } catch (e) {}
  }
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('.apc-fav'); if (b) { e.preventDefault(); toggleFav(b.dataset.sku, b); } });

  function waLink(text) { return 'https://wa.me/' + WA + '?text=' + encodeURIComponent(text); }

  function card(p) {
    var rec = REC[p.sku], lg = p.v && p.v.marca ? plain(p.v.marca) : '';
    // Auto compatible: recorte de un auto real de nuestro patio (mismo modelo y generación) o, si no hay, el logo de la marca.
    var auto = !rec ? '' : '<span class="apc-card-auto">' + (rec.auto ? '<img src="' + esc(rec.auto) + '" alt="" loading="lazy" width="90" height="48">'
      : (LOGO_MARCA.indexOf(lg) !== -1 ? '<img class="apc-card-logo" src="' + logoSrc(lg) + '" alt="" width="26" height="26">' : '')) +
      '<small>' + esc([p.v.marca, p.v.modelo].filter(Boolean).join(' ')) + '</small></span>';
    var img = rec
      ? '<img class="apc-card-rec" src="/img/recortes/' + esc(p.sku.toLowerCase()) + '-t.webp" alt="' + esc(p.name) + '" loading="lazy" decoding="async" width="320" height="240">' + auto
      : p.img
      ? '<img ' + imgAttrs(p.img, 't') + ' alt="' + esc(p.name) + '" loading="lazy" decoding="async" width="320" height="240">'
      : (window.APCRef ? APCRef.thumb(p) + '<small class="apc-ref-note">Imagen referencial · pida la foto real por WhatsApp</small>'
        : '<div class="apc-nophoto"><span><svg class=i aria-hidden=true><use href=/img/i.svg#camera></use></svg></span><small>Pida la foto real por WhatsApp</small></div>');
    return '<article class="apc-card">' +
      '<a class="apc-card-img" href="' + p.href + '">' + img + '</a>' +
      '<button type="button" class="apc-fav' + (isFav(p.sku) ? ' on' : '') + '" data-sku="' + esc(p.sku) + '" aria-pressed="' + isFav(p.sku) + '" aria-label="Guardar en favoritos"><svg class=i aria-hidden=true><use href=/img/i.svg#heart></use></svg></button>' +
      '<div class="apc-card-body">' +
      '<h3 class="apc-card-name"><a href="' + p.href + '"><span class="apc-cn">' + esc(p.name) + '</span></a></h3>' +
      '<p class="apc-card-veh">' + (p.veh ? esc(p.veh) : 'Compatibilidad por confirmar') + '</p>' +
      '<p class="apc-card-price">' + money(p.price) + '</p>' +
      // Señales reales: pieza usada de una sola unidad y despacho gratis en Santiago sobre $40.000.
      // SV-0217: un vehículo completo no se despacha como un repuesto: sin "Envío gratis" y con su propia etiqueta.
      (p.cat === 'Vehículo completo' ? '<p class="apc-card-tags"><span class="apc-tag-unica">Vehículo completo · retiro en La Pintana</span></p>' :
      (p.stock === 1 || p.price >= 40000) ? '<p class="apc-card-tags">' + (p.stock === 1 ? '<span class="apc-tag-unica">Pieza única</span>' : '') +
        (p.price >= 40000 ? '<span class="apc-tag-envio">Envío gratis Santiago</span>' : '') + '</p>' : '') +
      '<div class="apc-card-actions"><a class="apc-btn apc-btn-red" href="' + p.href + '">Ver repuesto</a>' +
      '<a class="apc-btn apc-btn-wa" target="_blank" rel="noopener" href="' + waLink('Hola, me interesa: ' + p.name + (p.veh ? ' (' + p.veh + ')' : '') + ' — ' + money(p.price) + ' [' + p.sku + ']. ¿Está disponible?') + '" aria-label="Consultar por WhatsApp"><svg class=i aria-hidden=true><use href=/img/i.svg#wa></use></svg></a></div>' +
      '</div></article>';
  }

  // ---------- Búsqueda (03-12-2026) ----------
  // Texto libre, como cualquier buscador: "muñón", "foco swift 2015", "computador celerio".
  // El auto y el año solo ordenan los resultados; nunca dejan la lista vacía (antes eran filtros obligatorios
  // y, si la ficha tenía el modelo escrito distinto o sin año, la pieza desaparecía).
  // SV-0183: la cilindrada ("1.2", "1,4") se lee como dato del motor. Antes el punto se borraba y "1.2" quedaba
  // como dos palabras sueltas ("1" y "2") que calzaban con cualquier ficha.
  var CC = /(^|[^\d.,])([0-6])[.,]([0-9])(?![\d.,]*\d)/g;
  function ccList(t) { var out = [], m; CC.lastIndex = 0; while ((m = CC.exec(String(t || '')))) { var c = m[2] + '.' + m[3]; if (+c >= 0.6 && out.indexOf(c) === -1) out.push(c); } return out; }
  function qParse(q) {
    var y = 0, cc = '';
    var rest = String(q || '').replace(/\b(19[89]\d|20[0-4]\d)\b/g, function (m) { if (!y) y = +m; return ' '; });
    rest = rest.replace(CC, function (m, pre, a, b) { var c = a + '.' + b; if (!cc && +c >= 0.6) { cc = c; return pre + ' '; } return m; });
    var raw = plain(rest).replace(/[^a-z0-9ñ ]/g, ' ').split(/\s+/).filter(function (w) { return w && !STOP[w]; });
    return { toks: qTokens(rest), raw: raw, year: y, cc: cc };
  }
  // Igual que el año: 1 = el motor calza, 0 = la ficha no dice cilindrada, -1 = la ficha es de otro motor
  function ccFit(p, cc) { if (!cc || !p.cc || !p.cc.length) return 0; return p.cc.indexOf(cc) !== -1 ? 1 : -1; }
  var ORDEN = { 'precio-asc': 'Menor precio', 'precio-desc': 'Mayor precio', 'nuevos': 'Recién publicados' };
  // 1 = el año calza, 0 = la ficha no dice años, -1 = la ficha es de otros años
  function yearFit(p, y) { if (!y || !p.v.desde) return 0; return y >= p.v.desde && y <= (p.v.hasta || p.v.desde) ? 1 : -1; }
  function modelMatch(p, m) {
    var a = plain(m).replace(/[^a-z0-9]/g, ''), b = plain(p.v.modelo).replace(/[^a-z0-9]/g, '');
    if (!a) return true;
    if (b && (b.indexOf(a) !== -1 || a.indexOf(b) !== -1)) return true;
    return p.search.replace(/[^a-z0-9]/g, '').indexOf(a) !== -1;
  }
  function buscar(items, st) {
    var pq = qParse(st.q), toks = fixTypos(pq.toks, items), y = +st.anio || pq.year, cc = pq.cc, partial = false, relaxed = false, faltan = [];
    var first = toks.length ? toks[0] : null;
    var rows = items.filter(function (p) { return !st.cat || p.cat === st.cat; }).map(function (p) {
      var r = toks.length ? qScore(p, toks) : { hit: 0, sc: 0 }, veh = 0;
      if (st.marca) veh += p.v.marca === st.marca || p.search.indexOf(plain(st.marca)) !== -1 ? 1 : -9;
      if (st.modelo) veh += modelMatch(p, st.modelo) ? 2 : -9;
      if (first && first.some(function (w) { return p.nameP.indexOf(w) === 0; })) r = { hit: r.hit, sc: r.sc + 4 };
      return { p: p, hit: r.hit, sc: r.sc, veh: veh, yf: yearFit(p, y), cf: ccFit(p, cc) };
    });
    if (toks.length) {
      var full = rows.filter(function (x) { return x.hit === toks.length; });
      if (!full.length && toks.length > 1) {
        var mx = Math.max.apply(null, rows.map(function (x) { return x.hit; }).concat([0]));
        if (mx > 0) { full = rows.filter(function (x) { return x.hit === mx; }); partial = true; }
        // Palabras que ninguna ficha mostrada contiene: se avisan al cliente (p. ej. "foco ciaz" sin focos de Ciaz).
        if (partial) faltan = toks.map(function (g, i) {
          return full.some(function (x) { return g.some(function (w) { return x.p.search.indexOf(w) !== -1; }); }) ? '' : (pq.raw[i] || g[0]);
        }).filter(Boolean);
      }
      rows = full;
    }
    // Auto elegido: si hay piezas de ese auto se muestran esas; si no hay ninguna, se muestra el resto (con aviso).
    if (st.marca || st.modelo) {
      var mine = rows.filter(function (x) { return x.veh > 0; });
      if (mine.length) rows = mine; else relaxed = rows.length > 0;
    }
    var o = st.orden;
    rows.sort(function (a, b) {
      return ((a.cf === -1) - (b.cf === -1)) || ((a.yf === -1) - (b.yf === -1)) ||
        (o === 'precio-asc' ? a.p.price - b.p.price : o === 'precio-desc' ? b.p.price - a.p.price : o === 'nuevos' ? b.p.ts - a.p.ts : 0) ||
        ((b.sc + (b.yf === 1 ? 2 : 0) + (b.cf === 1 ? 3 : 0)) - (a.sc + (a.yf === 1 ? 2 : 0) + (a.cf === 1 ? 3 : 0))) || ((b.p.img ? 1 : 0) - (a.p.img ? 1 : 0));
    });
    return { res: rows.map(function (x) { return x.p; }), partial: partial, relaxed: relaxed, year: y, faltan: faltan, cc: cc,
      otrosAnios: rows.filter(function (x) { return x.yf === -1; }).length, otrosCc: rows.filter(function (x) { return x.cf === -1; }).length };
  }

  function finder(el, items, opts) {
    opts = opts || {};
    var pr = new URLSearchParams(location.search), uid = 'apcSug' + Math.random().toString(36).slice(2, 7);
    el.innerHTML =
      '<form class="apc-finder apc-finder-simple" role="search" aria-label="Buscar repuesto">' +
      '<div class="apc-f apc-f-q"><input name="q" type="search" placeholder="Busque su repuesto: muñón, foco Swift, computador Celerio…" autocomplete="off" enterkeyhint="search" aria-label="Busque su repuesto" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="' + uid + '">' +
      '<div class="apc-sug" id="' + uid + '" role="listbox" hidden></div></div>' +
      '<button class="apc-btn apc-btn-red apc-f-go" type="submit">Buscar</button></form>';
    var f = el.querySelector('form'), q = f.q, box = el.querySelector('.apc-sug'), sel = -1, timer;
    q.value = pr.get('q') || '';
    function go(text) {
      var s = new URLSearchParams(); if (text && text.trim()) s.set('q', text.trim());
      if (opts.onSearch) opts.onSearch(s); else location.href = '/catalogo' + (s.toString() ? '?' + s : '') + '#resultados';
    }
    function close() { box.hidden = true; q.setAttribute('aria-expanded', 'false'); q.removeAttribute('aria-activedescendant'); sel = -1; }
    function show() {
      var text = q.value.trim();
      if (text.length < 2) { close(); return; }
      var r = buscar(items, { q: text }), list = r.res.slice(0, 6);
      box.innerHTML = list.length
        ? list.map(function (p, i) {
            return '<a role="option" id="' + uid + '-' + i + '" class="apc-sug-item" href="' + p.href + '">' +
              (p.img ? '<img ' + imgAttrs(p.img, 't') + ' alt="" loading="lazy" decoding="async" width="48" height="48">' : '<span class="apc-sug-ph" aria-hidden="true"></span>') +
              '<span class="apc-sug-txt"><b>' + esc(p.name) + '</b><small>' + esc(p.veh || 'Compatibilidad por confirmar') + '</small></span>' +
              '<span class="apc-sug-price">' + money(p.price) + '</span></a>';
          }).join('') + '<button type="button" class="apc-sug-all">Ver ' + (r.res.length === 1 ? 'el resultado' : 'los ' + r.res.length + ' resultados') + ' ›</button>'
        : '<p class="apc-sug-none">No tenemos "' + esc(text) + '" publicado todavía. <a href="' + waLink('Hola, busco ' + text + '. ¿Lo tienen?') + '" target="_blank" rel="noopener">Pregúntenos por WhatsApp</a>: hay piezas en bodega sin publicar.</p>';
      box.hidden = false; q.setAttribute('aria-expanded', 'true'); sel = -1;
    }
    q.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(show, 120); });
    q.addEventListener('focus', function () { if (q.value.trim().length >= 2) show(); });
    q.addEventListener('keydown', function (e) {
      var its = box.querySelectorAll('.apc-sug-item');
      if (e.key === 'Escape') { close(); return; }
      if (box.hidden || !its.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + its.length) % its.length;
        its.forEach(function (o, i) { o.classList.toggle('on', i === sel); o.setAttribute('aria-selected', i === sel); });
        q.setAttribute('aria-activedescendant', its[sel].id);
      } else if (e.key === 'Enter' && sel >= 0) { e.preventDefault(); location.href = its[sel].href; }
    });
    box.addEventListener('click', function (e) { if (e.target.closest('.apc-sug-all')) { close(); go(q.value); } });
    document.addEventListener('click', function (e) { if (!el.contains(e.target)) close(); });
    f.addEventListener('submit', function (e) { e.preventDefault(); close(); go(q.value); });
  }

  // Buscador por auto (portada): Marca -> Modelo -> Año -> "Ver repuestos de mi auto".
  function autoFinder(el, items) {
    function uniq(a) { return a.filter(function (x, i) { return x && a.indexOf(x) === i; }).sort(); }
    var f = el.tagName === 'FORM' ? el : el.querySelector('form');
    if (!f) return;
    var sM = f.marca, sMo = f.modelo;
    function fill(sel, vals, label) { sel.innerHTML = '<option value="">' + label + '</option>' + vals.map(function (v) { return '<option>' + esc(v) + '</option>'; }).join(''); }
    fill(sM, uniq(items.map(function (p) { return p.v.marca; })), 'Marca');
    function models() { fill(sMo, uniq(items.filter(function (p) { return !sM.value || p.v.marca === sM.value; }).map(function (p) { return p.v.modelo; })), 'Modelo'); }
    models(); sM.disabled = sMo.disabled = false;
    sM.addEventListener('change', models);
    // Guía: cuántas piezas hay para el auto elegido, auto recordado y modelos más buscados (02 dic: "guiar más al cliente").
    var btn = f.querySelector('[type=submit]'), btnTxt = btn ? btn.textContent : '';
    var info = el.parentNode ? el.parentNode.querySelector('[data-apc-auto-info]') : null;
    function cuenta() {
      var n = items.filter(function (p) { return (!sM.value || p.v.marca === sM.value) && (!sMo.value || p.v.modelo === sMo.value); }).length;
      if (btn) btn.textContent = sM.value ? 'Ver ' + n + ' repuestos' + (sMo.value ? ' de ' + sMo.value : ' ' + sM.value) : btnTxt;
      f.dispatchEvent(new CustomEvent('apc-auto-paso', { detail: { paso: sMo.value ? 1 : 0, n: n } }));
    }
    sM.addEventListener('change', cuenta); sMo.addEventListener('change', cuenta);
    var mio = null; try { mio = JSON.parse(localStorage.getItem('apcMiAuto') || 'null'); } catch (x) {}
    if (info) {
      var cnt = {}; items.forEach(function (p) { if (p.v.marca && p.v.modelo) { var k = p.v.marca + '|' + p.v.modelo; cnt[k] = (cnt[k] || 0) + 1; } });
      var top = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; }).slice(0, 5);
      var h = '';
      if (mio && mio.marca && cnt[mio.marca + '|' + mio.modelo]) {
        var qs = new URLSearchParams({ marca: mio.marca, modelo: mio.modelo }); if (mio.anio) qs.set('anio', mio.anio);
        h += '<a class="apc-mio" href="/catalogo?' + qs + '#resultados"><b>¿Seguimos con su ' + esc(mio.modelo) + (mio.anio ? ' ' + esc(mio.anio) : '') + '?</b> Ver sus ' + cnt[mio.marca + '|' + mio.modelo] + ' repuestos →</a>';
      }
      if (top.length) h += '<p class="apc-top"><span>Más buscados:</span>' + top.map(function (k) {
        var a = k.split('|'); return '<a href="/catalogo?' + new URLSearchParams({ marca: a[0], modelo: a[1] }) + '#resultados">' + esc(a[1]) + ' <b>' + cnt[k] + '</b></a>';
      }).join('') + '</p>';
      info.innerHTML = h;
    }
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      try { if (f.marca.value) localStorage.setItem('apcMiAuto', JSON.stringify({ marca: f.marca.value, modelo: f.modelo.value, anio: (f.anio.value || '').trim() })); } catch (x) {}
      var s = new URLSearchParams();
      ['marca', 'modelo', 'anio', 'q'].forEach(function (k) { var v = (f[k].value || '').trim(); if (v) s.set(k, v); });
      if (window.gtag) try { gtag('event', 'select_vehicle', { vehicle: [f.marca.value, f.modelo.value, f.anio.value].filter(Boolean).join(' ') }); } catch (x) {}
      location.href = '/catalogo' + (s.toString() ? '?' + s : '') + '#resultados';
    });
  }

  // ---------- Portada móvil guiada (08-12-2026) ----------
  // Marca → modelo con un toque, categorías con íconos y cifras reales del inventario. Textos formales (usted).
  // Autos: solo imágenes de estudio (las fotos del patio van únicamente en la sección de desarme). Al llegar más PNG, agregarlos aquí.
  // 28-12 (Emir): nada de fotos de prensa de las marcas. Modelos: solo recortes reales de autos de nuestro patio.
  // Marcas: logo de la marca (identifica la marca; no es una foto de auto).
  var FOTO_MODELO = [[/s-?cross/, 'real/suzuki-s-cross'], [/morning|picanto/, 'real/kia-morning']];
  // 28-12 (Emir, "combina ambos"): tarjeta ancha con la imagen del modelo de cada marca + logo oficial junto al nombre.
  var FOTO_MARCA = { suzuki: 'swift', hyundai: 'santa-fe', chevrolet: 'dmax', peugeot: 'peugeot-208', kia: 'kia-picanto' };
  var LOGO_MARCA = ['suzuki', 'kia', 'peugeot', 'hyundai', 'chevrolet', 'jeep', 'mitsubishi', 'audi'];
  // Logos oficiales que entregó Emir (28-12) en webp; el resto, SVG.
  var LOGO_WEBP = { suzuki: 1, kia: 1, peugeot: 1, hyundai: 1, chevrolet: 1 };
  function logoSrc(m) { return '/img/marcas/' + m + (LOGO_WEBP[m] ? '.webp' : '.svg'); }
  // Categorías: recortes reales de piezas de nuestra bodega.
  var FOTO_CAT = { 'Eléctrico y electrónica': 'electrico', 'Motores y componentes': 'motor', 'Carrocería': 'carroceria', 'Frenos': 'frenos',
    'Ópticos y focos': 'opticos', 'Cajas de cambio y transmisión': 'caja', 'Combustible': 'combustible', 'Vidrios y alzavidrios': 'vidrios',
    'Suspensión y ejes': 'suspension', 'Airbags y seguridad': 'airbag', 'Espejos': 'espejos' };
  function fotoModelo(m) { var x = plain(m); for (var i = 0; i < FOTO_MODELO.length; i++) if (FOTO_MODELO[i][0].test(x)) return '/img/autos/' + FOTO_MODELO[i][1] + '.webp'; return ''; }
  // SV-0184: tarjetas "También trabajamos" con las marcas y modelos que de verdad tienen piezas publicadas.
  // El HTML trae una versión fija (para buscadores y sin JS); aquí se reemplaza con el inventario del momento.
  function otrasMarcas(el, items) {
    var m = {};
    items.forEach(function (p) {
      var mc = p.v.marca; if (!mc || /suzuki/i.test(mc) || !/^[a-záéíóúñ -]+$/i.test(mc)) return;
      var x = m[mc] = m[mc] || { n: 0, mods: {} }; x.n++;
      if (p.v.modelo) x.mods[p.v.modelo] = (x.mods[p.v.modelo] || 0) + 1;
    });
    var lista = Object.keys(m).sort(function (a, b) { return m[b].n - m[a].n; });
    if (!lista.length) return;
    el.innerHTML = lista.map(function (mc) {
      var mods = Object.keys(m[mc].mods).sort(function (a, b) { return m[mc].mods[b] - m[mc].mods[a]; }).slice(0, 3);
      return '<div class="also-card"><h3>' + esc(mc) + '</h3><p>' + (mods.length ? esc(mods.join(', ')) : '') + (m[mc].n >= 10 ? (mods.length ? ' · ' : '') + m[mc].n.toLocaleString('es-CL') + ' repuestos' : '') + '</p>' +
        '<a href="/catalogo?' + new URLSearchParams({ marca: mc }) + '#resultados" class="also-cta">Ver repuestos →</a></div>';
    }).join('');
  }
  function hm(el, items) {
    var marcas = {}, modelos = {}, cats = {};
    items.forEach(function (p) {
      cats[p.cat] = (cats[p.cat] || 0) + 1;
      if (!p.v.marca) return;
      marcas[p.v.marca] = (marcas[p.v.marca] || 0) + 1;
      if (p.v.modelo) { var k = p.v.marca + '|' + p.v.modelo; modelos[k] = (modelos[k] || 0) + 1; }
    });
    var listaM = Object.keys(marcas).sort(function (a, b) { return marcas[b] - marcas[a]; });
    var mio = null; try { mio = JSON.parse(localStorage.getItem('apcMiAuto') || 'null'); } catch (x) {}
    function url(o) { return '/catalogo?' + new URLSearchParams(o) + '#resultados'; }
    function rep(n) { return n.toLocaleString('es-CL') + (n === 1 ? ' repuesto' : ' repuestos'); }
    function vib() { try { navigator.vibrate && navigator.vibrate(8); } catch (x) {} }
    var sigue = (mio && mio.marca && modelos[mio.marca + '|' + mio.modelo])
      ? '<a class="hm-sigue" href="' + url({ marca: mio.marca, modelo: mio.modelo }) + '"><span><small>Continuar con su vehículo</small><b>' + esc(mio.marca + ' ' + mio.modelo) + '</b></span><em>' + rep(modelos[mio.marca + '|' + mio.modelo]) + ' <svg class="i" aria-hidden="true"><use href="/img/i.svg#arrow"></use></svg></em></a>' : '';
    var motores = items.filter(function (p) { return p.cat === 'Motores y componentes' && /^motor\b/i.test(p.name); });
    var catsTop = CATS.filter(function (c) { return cats[c[0]] && FOTO_CAT[c[0]]; })
      .sort(function (a, b) { return cats[b[0]] - cats[a[0]]; }).slice(0, 8);
    var html =
      '<p class="hm-cinta"><svg class="i" aria-hidden="true"><use href="/img/i.svg#truck"></use></svg> Despacho gratuito en Santiago sobre $40.000</p>' +
      '<div class="hm-in hm-dark">' +
      '<h2 class="hm-tit">Encuentre el repuesto para su vehículo</h2>' +
      '<p class="hm-sub"><b>Más de 30.000 repuestos originales</b> en bodega. ' + items.length.toLocaleString('es-CL') + ' ya publicados con fotografía y precio; incorporamos nuevas piezas cada día.</p>' +
      sigue +
      '<div class="hm-paso" data-hm-paso>' +
      '<p class="hm-lbl"><span>1</span> Seleccione la marca de su vehículo</p>' +
      '<div class="hm-marcas">' + listaM.slice(0, 8).map(function (m) {
        var lg = LOGO_MARCA.indexOf(plain(m)) !== -1 ? plain(m) : '', fm = FOTO_MARCA[plain(m)];
        var logo = lg ? '<img class="hm-mlogo" src="' + logoSrc(lg) + '" alt="" width="28" height="28">' : '';
        // Con menos de 10 piezas publicadas no se muestra la cifra: hay más en bodega que aún no se suben (Emir 28-12).
        return '<button type="button" class="hm-marca' + (fm ? ' hm-foto' : (lg ? ' hm-logo' : '')) + '" data-marca="' + esc(m) + '">' +
          (fm ? '<img class="hm-mauto" src="/img/autos/' + fm + '.webp" alt="" width="120" height="70">' : '') +
          '<b>' + (fm ? logo : '') + '<span>' + esc(m) + '</span></b><small>' + (marcas[m] >= 10 ? rep(marcas[m]) : 'Ver repuestos') + '</small>' +
          (!fm && lg ? '<img class="hm-mlogo-solo" src="' + logoSrc(lg) + '" alt="" width="40" height="40">' : '') + '</button>';
      }).join('') + (listaM.slice(0, 8).length % 2 ? '<a class="hm-marca hm-marca-todo" href="/catalogo#resultados"><b>Todas las marcas</b><small>Catálogo completo</small></a>' : '') + '</div></div></div>' +
      '<div class="hm-in hm-light">' +
      (motores.length ? '<a class="hm-motores" href="' + url({ q: 'motor', cat: 'Motores y componentes' }) + '"><img src="/img/categorias/motor.webp" alt="" loading="lazy" width="150" height="110">' +
        '<span><small>Destacado</small><b>Motores completos y de ensamble</b><em>' + motores.length + ' motores · desde ' + money(Math.min.apply(null, motores.map(function (p) { return p.price; }))) + '</em></span></a>' : '') +
      '<p class="hm-lbl hm-lbl2">O explore por tipo de repuesto</p>' +
      '<div class="hm-cats">' + catsTop.map(function (c) {
        return '<a class="hm-cat" href="' + url({ cat: c[0] }) + '"><img src="/img/categorias/' + FOTO_CAT[c[0]] + '.webp" alt="" loading="lazy" width="110" height="84"><b>' + esc(c[0].replace(/ y .*/, '')) + '</b><small>' + rep(cats[c[0]]) + '</small></a>';
      }).join('') + '<a class="hm-cat hm-cat-todo" href="/catalogo#resultados"><b>Todas las categorías</b><small>Ver catálogo</small></a></div>' +
      '<div class="hm-pagos" aria-label="Medios de pago"><span class="hm-pago"><img src="/img/pagos/webpay-plus-fondo-claro-t.webp" alt="Webpay Plus de Transbank" loading="lazy" height="26"></span>' +
      '<span class="hm-pago"><img src="/img/pagos/mercado-pago-horizontal.svg" alt="Mercado Pago" loading="lazy" height="32"></span></div>' +
      '<div class="hm-tarjetas"><span class="hm-tj hm-tj-logo"><img src="/img/pagos/mastercard-symbol.svg" alt="Mastercard" loading="lazy" height="22"></span>' +
      '<span class="hm-tj">Visa</span><span class="hm-tj">Débito</span><span class="hm-tj">Crédito</span><span class="hm-tj">Transferencia</span></div>' +
      '<ul class="hm-conf"><li><svg class="i" aria-hidden="true"><use href="/img/i.svg#lock"></use></svg>Pago seguro con Webpay y Mercado Pago</li>' +
      '<li><svg class="i" aria-hidden="true"><use href="/img/i.svg#camera"></use></svg>Fotografía y video de su pieza antes del envío</li>' +
      '<li><svg class="i" aria-hidden="true"><use href="/img/i.svg#store"></use></svg>Dos locales en La Pintana, Santiago</li></ul>' +
      '</div>';
    // SV-0191: la cinta, el título y el subtítulo ya vienen en el HTML. Se actualizan en el mismo nodo
    // (no se recrean) para que el título siga siendo el LCP pintado al inicio y no el que llega con los datos.
    var tpl = document.createElement('div'); tpl.innerHTML = html;
    var vC = el.querySelector(':scope > .hm-cinta'), vD = el.querySelector(':scope > .hm-dark'),
      vT = vD && vD.querySelector(':scope > .hm-tit'), vS = vD && vD.querySelector(':scope > .hm-sub'),
      nD = tpl.querySelector(':scope > .hm-dark'), nS = nD.querySelector(':scope > .hm-sub');
    if (vC && vT && vS) {
      vC.innerHTML = tpl.querySelector(':scope > .hm-cinta').innerHTML;
      vS.innerHTML = nS.innerHTML;
      while (vS.nextSibling) vD.removeChild(vS.nextSibling);
      while (nS.nextSibling) vD.appendChild(nS.nextSibling);
      while (vD.nextSibling) el.removeChild(vD.nextSibling);
      while (nD.nextSibling) el.appendChild(nD.nextSibling);
    } else el.innerHTML = html;
    var paso = el.querySelector('[data-hm-paso]'), inicial = paso.innerHTML;
    function verMarcas() { paso.innerHTML = inicial; paso.classList.remove('hm-anim'); void paso.offsetWidth; paso.classList.add('hm-anim'); }
    function verModelos(m) {
      var mods = Object.keys(modelos).filter(function (k) { return k.indexOf(m + '|') === 0; }).sort(function (a, b) { return modelos[b] - modelos[a]; });
      paso.innerHTML = '<p class="hm-lbl"><span class="ok">✓</span> ' + esc(m) + ' <button type="button" class="hm-volver" data-hm-volver>Cambiar marca</button></p>' +
        '<p class="hm-lbl"><span>2</span> Seleccione el modelo</p>' +
        '<div class="hm-modelos">' + mods.map(function (k) {
          var mo = k.split('|')[1], f = fotoModelo(mo);
          return '<a class="hm-modelo' + (f ? ' hm-foto' : '') + '" data-mo="' + esc(mo) + '" href="' + url({ marca: m, modelo: mo }) + '">' +
            (f ? '<img src="' + f + '" alt="" loading="lazy" width="120" height="70">' : '') +
            '<b>' + esc(mo) + '</b><small>' + rep(modelos[k]) + '</small></a>';
        }).join('') +
        '<a class="hm-modelo hm-todos" href="' + url({ marca: m }) + '"><b>Ver todo ' + esc(m) + '</b><small>' + rep(marcas[m]) + '</small></a></div>';
      paso.classList.remove('hm-anim'); void paso.offsetWidth; paso.classList.add('hm-anim');
      if (window.gtag) try { gtag('event', 'hm_marca', { marca: m }); } catch (x) {}
    }
    el.addEventListener('click', function (e) {
      var b = e.target.closest('.hm-marca'); if (b) { vib(); verModelos(b.dataset.marca); paso.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      if (e.target.closest('[data-hm-volver]')) { vib(); verMarcas(); return; }
      var mo = e.target.closest('.hm-modelo[data-mo]');
      if (mo) { vib(); try { var mm = new URL(mo.href).searchParams; localStorage.setItem('apcMiAuto', JSON.stringify({ marca: mm.get('marca'), modelo: mm.get('modelo'), anio: '' })); } catch (x) {} }
    });
  }

  function catNav(el, items) {
    var n = {}; items.forEach(function (p) { n[p.cat] = (n[p.cat] || 0) + 1; });
    el.innerHTML = '<div class="apc-catnav-inner">' + CATS.filter(function (c) { return n[c[0]]; }).map(function (c) {
      return '<a class="apc-catlink" href="/catalogo?cat=' + encodeURIComponent(c[0]) + '#resultados">' + ICON[c[0]] + esc(c[0]) + ' <b>' + n[c[0]] + '</b></a>';
    }).join('') + '</div>';
  }

  // ---------- Carruseles por categoría (portada) ----------
  function rows(el, items) {
    var groups = {};
    items.forEach(function (p) { (groups[p.cat] = groups[p.cat] || []).push(p); });
    var order = CATS.map(function (c) { return c[0]; }).filter(function (c) { return groups[c] && groups[c].length >= 3 && c !== 'Otros repuestos'; });
    // primero las categorías con más fotos reales: son las que venden
    order.sort(function (a, b) {
      function ph(c) { return groups[c].filter(function (p) { return p.img; }).length; }
      return ph(b) - ph(a) || groups[b].length - groups[a].length;
    });
    el.innerHTML = order.slice(0, 3).map(function (c) {
      var list = groups[c].slice().sort(function (a, b) { return (b.img ? 1 : 0) - (a.img ? 1 : 0); }).slice(0, 12);
      var from = Math.min.apply(null, groups[c].map(function (p) { return p.price; }));
      return '<section class="apc-row" aria-label="' + esc(c) + '">' +
        '<div class="apc-row-head"><div><h2>' + ICON[c] + ' ' + esc(c) + '</h2><p>' + groups[c].length + ' repuestos · desde ' + money(from) + '</p></div>' +
        '<div class="apc-row-nav"><button type="button" class="apc-arrow" data-dir="-1" aria-label="Anteriores">‹</button><button type="button" class="apc-arrow" data-dir="1" aria-label="Siguientes">›</button>' +
        '<a class="apc-seeall" href="/catalogo?cat=' + encodeURIComponent(c) + '#resultados">Ver todo ›</a></div></div>' +
        '<div class="apc-track">' + list.map(card).join('') + '</div></section>';
    }).join('');
    el.querySelectorAll('.apc-row').forEach(function (row) {
      var tr = row.querySelector('.apc-track');
      row.querySelectorAll('.apc-arrow').forEach(function (b) {
        b.addEventListener('click', function () { tr.scrollBy({ left: +b.dataset.dir * tr.clientWidth * 0.85, behavior: 'smooth' }); });
      });
    });
  }

  // ---------- Banners de campaña (solo piezas reales con foto y precio vigente) ----------
  var PROMO_TXT = {
    'Motores y componentes': ['MOTORES', 'y componentes originales usados'],
    'Cajas de cambio y transmisión': ['CAJAS DE CAMBIO', 'mecánicas y automáticas'],
    'Ópticos y focos': ['ÓPTICOS Y FOCOS', 'delanteros y traseros originales'],
    'Eléctrico y electrónica': ['ELECTRÓNICA', 'computadores, tableros y radios'],
    'Aire acondicionado y calefacción': ['AIRE ACONDICIONADO', 'compresores y componentes'],
    'Puertas y portalón': ['PUERTAS', 'completas y en buen estado'],
    'Carrocería': ['CARROCERÍA', 'capós, tapabarros y más'],
    'Parachoques': ['PARACHOQUES', 'delanteros y traseros'],
    'Espejos': ['ESPEJOS', 'retrovisores originales'],
    'Suspensión y ejes': ['SUSPENSIÓN', 'amortiguadores, muñones y ejes'],
    'Airbags y seguridad': ['AIRBAGS', 'originales de fábrica']
  };
  function promo(el, items) {
    var g = {};
    items.forEach(function (p) { if (p.img) (g[p.cat] = g[p.cat] || []).push(p); });
    var cats = Object.keys(g).filter(function (c) { return PROMO_TXT[c] && g[c].length >= 2; })
      .sort(function (a, b) { return g[b].length - g[a].length; }).slice(0, 6);
    var slides = cats.map(function (c) {
      var list = g[c].slice(0, 3), all = items.filter(function (p) { return p.cat === c; });
      var from = Math.min.apply(null, all.map(function (p) { return p.price; }));
      return '<div class="apc-slide" role="group" aria-roledescription="banner" aria-label="' + esc(c) + '">' +
        '<div class="apc-slide-copy"><span class="apc-slide-kicker">' + all.length + ' disponibles · desde ' + money(from) + '</span>' +
        '<h2>' + PROMO_TXT[c][0] + '</h2><p>' + PROMO_TXT[c][1] + '</p>' +
        '<a class="apc-btn apc-btn-red" href="/catalogo?cat=' + encodeURIComponent(c) + '#resultados">Ver todo ›</a></div>' +
        '<div class="apc-slide-items">' + list.map(function (p) {
          return '<a class="apc-slide-item" href="' + p.href + '"><span class="apc-slide-img"><img ' + imgAttrs(p.img, 't') + ' alt="' + esc(p.name) + '" loading="lazy" decoding="async"></span>' +
            '<span class="apc-slide-name">' + esc(p.veh || p.name) + '</span><span class="apc-slide-price">' + money(p.price) + '</span></a>';
        }).join('') + '</div></div>';
    });
    slides.push('<div class="apc-slide apc-slide-card" role="group" aria-roledescription="banner" aria-label="Tarjeta Saravia"><div class="apc-slide-copy"><span class="apc-slide-kicker">Talleres, mecánicos y clientes frecuentes</span><h2>TARJETA SARAVIA</h2><p>Precio preferente acordado con usted, aviso de autos que entran a desarme y atención prioritaria.</p><a class="apc-btn apc-btn-red" href="/tarjeta-saravia">Solicítela gratis ›</a></div>' +
      '<div class="apc-slide-items apc-slide-cardwrap"><div class="sar-card"><div class="sar-card-top"><span class="sar-card-brand">SARAVIA</span><span class="sar-card-kind">TALLER</span></div><div class="sar-card-chip"></div><div class="sar-card-code">SAR-000000</div><div class="sar-card-bottom"><span>SU TALLER</span><span>Desarmaduría Saravia</span></div></div></div></div>');
    slides.push('<div class="apc-slide apc-slide-ship" role="group" aria-roledescription="banner" aria-label="Despacho"><div class="apc-slide-copy"><span class="apc-slide-kicker">Retiro en La Pintana o despacho</span><h2>DESPACHO A TODO CHILE</h2><p>Enviamos con el transportista que prefiera y también al extranjero por DHL. Embalamos cada pieza para que llegue bien.</p><a class="apc-btn apc-btn-red" href="/envios">Cómo enviamos ›</a></div>' +
      '<div class="apc-slide-items apc-ship-list"><span>Starken</span><span>Chilexpress</span><span>Blue Express</span><span>DHL (internacional)</span><span>Retiro en local</span></div></div>');
    el.innerHTML = '<div class="apc-promo" aria-roledescription="carrusel" aria-label="Destacados"><div class="apc-promo-track">' + slides.join('') + '</div>' +
      '<button class="apc-promo-arrow prev" aria-label="Anterior">‹</button><button class="apc-promo-arrow next" aria-label="Siguiente">›</button>' +
      '<div class="apc-promo-dots">' + slides.map(function (_, i) { return '<button aria-label="Banner ' + (i + 1) + '"></button>'; }).join('') + '</div></div>';
    var tr = el.querySelector('.apc-promo-track'), dots = el.querySelectorAll('.apc-promo-dots button'), n = slides.length, cur = 0, timer;
    function go(i) { cur = (i + n) % n; tr.scrollTo({ left: cur * tr.clientWidth, behavior: 'smooth' }); mark(); }
    function mark() { dots.forEach(function (d, j) { d.classList.toggle('on', j === cur); d.setAttribute('aria-current', j === cur); }); }
    tr.addEventListener('scroll', function () { var i = Math.round(tr.scrollLeft / tr.clientWidth); if (i !== cur) { cur = i; mark(); } }, { passive: true });
    el.querySelector('.prev').onclick = function () { go(cur - 1); restart(); };
    el.querySelector('.next').onclick = function () { go(cur + 1); restart(); };
    dots.forEach(function (d, j) { d.onclick = function () { go(j); restart(); }; });
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches, paused = false;
    function restart() { clearInterval(timer); if (!reduce) timer = setInterval(function () { if (!paused && !document.hidden) go(cur + 1); }, 7000); }
    el.addEventListener('mouseenter', function () { paused = true; }); el.addEventListener('mouseleave', function () { paused = false; });
    el.addEventListener('focusin', function () { paused = true; }); el.addEventListener('focusout', function () { paused = false; });
    mark(); restart();
  }

  // ---------- Catálogo completo con filtros ----------
  function catalog(el, items) {
    var state = {};
    var pr = new URLSearchParams(location.search);
    ['q', 'anio', 'marca', 'modelo', 'cat', 'orden', 'pag'].forEach(function (k) { state[k] = pr.get(k) || ''; });
    if (!ORDEN[state.orden]) state.orden = '';
    var pag0 = Math.min(20, Math.max(1, parseInt(state.pag, 10) || 1)); state.pag = '';
    var n = {}; items.forEach(function (p) { n[p.cat] = (n[p.cat] || 0) + 1; });
    el.innerHTML = '<div class="apc-chips" role="group" aria-label="Categorías"></div>' +
      '<div class="apc-auto" role="group" aria-label="Su auto, opcional"><span class="apc-auto-lbl">¿Para qué auto? <small>Elija su auto y le mostramos lo que le sirve</small></span>' +
      '<select name="marca" aria-label="Marca"><option value="">Marca</option></select>' +
      '<select name="modelo" aria-label="Modelo"><option value="">Modelo</option></select>' +
      '<input name="anio" type="text" inputmode="numeric" maxlength="4" placeholder="Año" aria-label="Año">' +
      '<button type="button" class="apc-auto-x" hidden>Quitar auto</button></div>' +
      '<div class="apc-results-head"><h2 id="apcTitle"></h2><span id="apcCount"></span>' +
      '<label class="apc-orden">Ordenar <select name="orden" aria-label="Ordenar resultados"><option value="">Más relevantes</option>' +
      Object.keys(ORDEN).map(function (k) { return '<option value="' + k + '">' + ORDEN[k] + '</option>'; }).join('') + '</select></label></div>' +
      '<p class="apc-note" role="status" hidden></p>' +
      '<div class="apc-grid"></div>' +
      '<button type="button" class="apc-btn apc-more" hidden>Ver más repuestos</button>' +
      '<div class="apc-empty" hidden><p><b>No tenemos ese repuesto publicado todavía.</b> Muchas piezas están en bodega sin publicar: escríbanos y le respondemos con foto y precio.</p>' +
      '<a class="apc-btn apc-btn-wa-full" target="_blank" rel="noopener" href="#"><svg class=i aria-hidden=true><use href=/img/i.svg#wa></use></svg> Preguntar por WhatsApp</a></div>';
    var chips = el.querySelector('.apc-chips'), grid = el.querySelector('.apc-grid'), more = el.querySelector('.apc-more'), PAGE = 48, shown = PAGE, lastRes = [];
    function drawGrid() {
      grid.innerHTML = lastRes.slice(0, shown).map(card).join('');
      more.hidden = lastRes.length <= shown;
      if (!more.hidden) more.textContent = 'Ver más repuestos (' + (lastRes.length - shown) + ' más)';
    }
    // La página vista queda en la URL (?pag=2): al volver atrás desde una ficha, el cliente no pierde su lugar.
    more.addEventListener('click', function () { shown += PAGE; drawGrid(); state.pag = String(Math.ceil(shown / PAGE)); syncUrl(); });
    var sOr = el.querySelector('[name=orden]'); sOr.value = state.orden;
    sOr.addEventListener('change', function () { state.orden = sOr.value; apply(); });
    var empty = el.querySelector('.apc-empty');
    function drawChips() {
      chips.innerHTML = '<button type="button" data-cat="" class="apc-chip' + (state.cat ? '' : ' on') + '">Todos <b>' + items.length + '</b></button>' +
        CATS.filter(function (c) { return n[c[0]]; }).map(function (c) {
          return '<button type="button" data-cat="' + esc(c[0]) + '" class="apc-chip' + (state.cat === c[0] ? ' on' : '') + '">' + ICON[c[0]] + ' ' + esc(c[0]) + ' <b>' + n[c[0]] + '</b></button>';
        }).join('');
    }
    var auto = el.querySelector('.apc-auto'), sM = auto.querySelector('[name=marca]'), sMo = auto.querySelector('[name=modelo]'), iY = auto.querySelector('[name=anio]'), bX = auto.querySelector('.apc-auto-x');
    function uniq(a) { return a.filter(function (x, i) { return x && a.indexOf(x) === i; }).sort(); }
    function fillSel(sel, vals, label, keep) {
      if (keep && vals.indexOf(keep) === -1) vals = vals.concat([keep]);
      sel.innerHTML = '<option value="">' + label + '</option>' + vals.map(function (v) { return '<option' + (v === keep ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('');
    }
    function drawAuto() {
      fillSel(sM, uniq(items.map(function (p) { return p.v.marca; })), 'Marca', state.marca);
      fillSel(sMo, uniq(items.filter(function (p) { return !state.marca || p.v.marca === state.marca; }).map(function (p) { return p.v.modelo; })), 'Modelo', state.modelo);
      iY.value = state.anio;
      bX.hidden = !(state.marca || state.modelo || state.anio);
    }
    sM.addEventListener('change', function () { state.marca = sM.value; state.modelo = ''; drawAuto(); apply(); });
    sMo.addEventListener('change', function () { state.modelo = sMo.value; drawAuto(); apply(); });
    iY.addEventListener('input', function () { var v = iY.value.replace(/\D/g, ''); if (v.length === 4 || !v) { state.anio = v; bX.hidden = !(state.marca || state.modelo || state.anio); apply(); } });
    bX.addEventListener('click', function () { state.marca = state.modelo = state.anio = ''; drawAuto(); apply(); });
    // Medición 04-12: qué buscan y qué NO encuentran (GA4 + tabla search_logs, sin datos personales).
    var lastQ = null, lastVeh = '';
    // SV-0236: los links de anuncios traen ?q=... ya escrito. Esa primera "búsqueda" no la hizo el cliente:
    // no se registra, para no inflar la demanda medida en search_logs y GA4.
    var qAnuncio = (function () { try { var u = new URLSearchParams(location.search); return u.get('utm_source') ? String(u.get('q') || '').trim().toLowerCase().slice(0, 100) : ''; } catch (e) { return ''; } })();
    function medirBusqueda(q, n, partial, veh) {
      if (veh && veh !== lastVeh) { lastVeh = veh; try { if (window.gtag) gtag('event', 'select_vehicle', { vehicle: veh }); } catch (e) {} }
      q = String(q || '').trim().toLowerCase().slice(0, 100);
      if (qAnuncio && q === qAnuncio) { lastQ = q; qAnuncio = ''; return; }
      if (q.length < 2 || q === lastQ) return;
      lastQ = q;
      try {
        if (window.gtag) {
          gtag('event', 'search', { search_term: q });
          if (!n || partial) gtag('event', 'search_no_results', { search_term: q, parcial: !!partial });
        }
      } catch (e) {}
      try {
        fetch(URL_ + '/rest/v1/search_logs', {
          method: 'POST', keepalive: true,
          headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
          body: JSON.stringify({ query_raw: q, channel: 'web', results_count: Math.min(n, 5000), metadata: { parcial: !!partial, vehiculo: veh || null, pagina: location.pathname.slice(0, 60) } })
        }).catch(function () {});
      } catch (e) {}
    }
    function apply() {
      var r = buscar(items, state), res = r.res, partial = r.partial;
      lastRes = res; shown = PAGE * pag0; pag0 = 1; state.pag = shown > PAGE ? String(shown / PAGE) : ''; drawGrid();
      var veh = [state.marca, state.modelo, state.anio].filter(Boolean).join(' ');
      document.getElementById('apcTitle').textContent = (state.cat || (state.q ? (partial ? 'Lo más parecido a "' : 'Resultados para "') + state.q + '"' : 'Todos los repuestos')) + (veh ? ' · ' + veh : '');
      document.getElementById('apcCount').textContent = res.length + (res.length === 1 ? ' resultado' : ' resultados');
      medirBusqueda(state.q, res.length, partial, veh);
      empty.hidden = res.length > 0;
      var note = el.querySelector('.apc-note'), msgs = [];
      if (r.faltan && r.faltan.length) msgs.push('Ninguna pieza publicada dice "' + r.faltan.join(' ') + '". Estas son las más parecidas y no son necesariamente para ' + (r.faltan.length > 1 ? 'esos datos' : 'eso') + ': confirme la compatibilidad por WhatsApp antes de comprar.');
      else if (partial) msgs.push('Ninguna pieza publicada calza con todo lo que buscó ("' + state.q + '"). Le mostramos las que calzan en parte: pueden ser de otro auto, confirme la compatibilidad por WhatsApp antes de comprar.');
      if (r.cc && r.otrosCc && res.length > r.otrosCc) msgs.push('Primero las de motor ' + r.cc + '; al final, las de otros motores.');
      else if (r.cc && r.otrosCc && res.length === r.otrosCc) msgs.push('Ninguna ficha publicada dice motor ' + r.cc + '. Le mostramos las de otros motores: no son para ' + r.cc + ', pregúntenos antes de comprar.');
      if (r.relaxed) msgs.push('No hay piezas publicadas que digan ' + veh.replace(/ ?\d{4}$/, '') + '. Le mostramos las demás: algunas pueden servir, confírmelo por WhatsApp.');
      if (r.year && r.otrosAnios && res.length > r.otrosAnios) msgs.push('Primero las que calzan con el año ' + r.year + '; al final, las de otros años.');
      else if (r.year && r.otrosAnios && res.length === r.otrosAnios) msgs.push('Ninguna ficha publicada dice el año ' + r.year + '. Le mostramos las de otros años: muchas piezas sirven igual, pregúntenos.');
      note.textContent = msgs.join(' '); note.hidden = !msgs.length;
      empty.querySelector('a').href = waLink('Hola, busco ' + (state.q || state.cat || 'un repuesto') + (veh ? ' para ' + veh : '') + '. ¿Lo tienen?');
      syncUrl();
    }
    function syncUrl() {
      var s = new URLSearchParams(); Object.keys(state).forEach(function (k) { if (state[k]) s.set(k, state[k]); });
      // SV-0236: conservar los parámetros de campaña (utm_*, fbclid, gclid). Si se borran antes de que cargue
      // gtag o el píxel, la visita del anuncio queda sin fuente y la campaña no se puede medir.
      new URLSearchParams(location.search).forEach(function (v, k) { if (/^(utm_|fbclid$|gclid$|msclkid$)/.test(k) && !s.has(k)) s.set(k, v); });
      history.replaceState(null, '', location.pathname + (s.toString() ? '?' + s : '') + location.hash);
    }
    chips.addEventListener('click', function (e) {
      var b = e.target.closest('.apc-chip'); if (!b) return;
      state.cat = b.dataset.cat; drawChips(); apply();
    });
    drawChips(); apply();
    drawAuto();
    return { set: function (s) { state.q = s.get('q') || ''; apply(); el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } };
  }

  function askForm(el) {
    el.innerHTML = '<form class="apc-ask" novalidate><div class="apc-ask-head"><h2>¿No encuentra su repuesto?</h2>' +
      '<p>Tenemos más piezas en bodega de las que están publicadas. Déjenos los datos y le respondemos por WhatsApp con foto y precio. Si hoy no la tenemos, le avisamos cuando llegue un vehículo que la traiga. No confirmamos una pieza hasta revisar stock y compatibilidad.</p></div>' +
      '<div class="apc-ask-grid">' +
      '<label>Su nombre<input name="nombre" autocomplete="given-name" required></label>' +
      '<label>Su WhatsApp (para avisarle)<input name="fono" type="tel" inputmode="tel" autocomplete="tel" placeholder="+56 9 ..."></label>' +
      '<label>Repuesto que busca *<input name="pieza" required placeholder="Ej: foco delantero derecho"></label>' +
      '<label>Marca *<input name="marca" required placeholder="Suzuki"></label>' +
      '<label>Modelo *<input name="modelo" required placeholder="Celerio"></label>' +
      '<label>Año *<input name="anio" inputmode="numeric" required placeholder="2012"></label>' +
      '<label>Motor / versión<input name="motor" placeholder="1.0 mecánico"></label>' +
      '<label>Código OEM (si lo tiene)<input name="oem"></label>' +
      '<label class="apc-ask-wide">Comentario<textarea name="nota" rows="2" placeholder="Si tiene foto de la pieza o del padrón, envíela en el chat"></textarea></label>' +
      '<input name="web" tabindex="-1" autocomplete="off" class="apc-hp" aria-hidden="true">' +
      '</div><p class="apc-ask-msg" role="status"></p><button class="apc-btn apc-btn-wa-full" type="submit"><svg class=i aria-hidden=true><use href=/img/i.svg#wa></use></svg> Enviar consulta por WhatsApp</button></form>';
    var f = el.querySelector('form'), msg = el.querySelector('.apc-ask-msg');
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (f.web.value) return; // anti-spam simple
      var miss = ['pieza', 'marca', 'modelo', 'anio'].filter(function (k) { return !f[k].value.trim(); });
      if (miss.length) { msg.textContent = 'Complete repuesto, marca, modelo y año para poder buscarlo.'; msg.className = 'apc-ask-msg err'; f[miss[0]].focus(); return; }
      var t = 'Hola' + (f.nombre.value ? ', soy ' + f.nombre.value.trim() : '') + '. Busco: ' + f.pieza.value.trim() +
        '\nVehículo: ' + [f.marca.value, f.modelo.value, f.anio.value, f.motor.value].map(function (x) { return x.trim(); }).filter(Boolean).join(' ') +
        (f.oem.value.trim() ? '\nOEM: ' + f.oem.value.trim() : '') + (f.nota.value.trim() ? '\n' + f.nota.value.trim() : '');
      msg.textContent = 'Abriendo WhatsApp con su consulta…'; msg.className = 'apc-ask-msg ok';
      // Lista de espera: queda registrada aunque el cliente no envíe el WhatsApp (sirve para avisarle y para decidir qué auto comprar).
      try {
        var fono = f.fono.value.trim(), veh = [f.marca.value, f.modelo.value, f.anio.value, f.motor.value].map(function (x) { return x.trim(); }).filter(Boolean).join(' ');
        var nom = f.nombre.value.trim();
        fetch(URL_ + '/rest/v1/quote_requests', {
          method: 'POST', keepalive: true,
          headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
          body: JSON.stringify({
            name: (nom.length >= 2 ? nom : 'Cliente web').slice(0, 100),
            phone: fono.replace(/[^\d+]/g, '').length >= 8 ? fono.slice(0, 20) : null,
            vehicle: veh.slice(0, 200) || null,
            part_needed: f.pieza.value.trim().slice(0, 300),
            comment: ('[avisar si llega] ' + (f.oem.value.trim() ? 'OEM ' + f.oem.value.trim() + '. ' : '') + f.nota.value.trim()).slice(0, 500),
            page_url: 'https://autopartschile.cl' + location.pathname
          })
        }).catch(function () {});
      } catch (x) {}
      if (window.gtag) try { gtag('event', 'generate_lead', { method: 'form_no_encuentro' }); } catch (x) {}
      window.open(waLink(t), '_blank', 'noopener');
    });
  }

  function fail(el) {
    el.innerHTML = '<p class="apc-error">No pudimos cargar el catálogo en este momento. <a href="' + waLink('Hola, busco un repuesto') + '" target="_blank" rel="noopener">Escríbanos por WhatsApp</a> y le respondemos al tiro.</p>';
  }

  function init() {
    document.querySelectorAll('.apc-fav').forEach(function (b) { var on = isFav(b.dataset.sku); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    var fEls = document.querySelectorAll('[data-apc-finder]'), nEls = document.querySelectorAll('[data-apc-catnav]');
    var rEl = document.querySelector('[data-apc-rows]'), cEl = document.querySelector('[data-apc-catalog]'), pEl = document.querySelector('[data-apc-promo]');
    document.querySelectorAll('[data-apc-ask]').forEach(askForm);
    // 08-12: Emir pidió compra directa, sin formularios de cotización. Solo un aviso con enlace a WhatsApp.
    document.querySelectorAll('[data-apc-nohay]').forEach(function (el) {
      el.innerHTML = '<div class="apc-nohay"><p><b>¿No encuentra la pieza publicada?</b> Tenemos más repuestos en bodega de los que aparecen en la web. Consúltenos por WhatsApp con la marca, el modelo y el año de su vehículo.</p><a class="apc-btn apc-btn-wa-full" href="' + waLink('Hola, busco un repuesto que no encontré en la web: ') + '" target="_blank" rel="noopener"><svg class=i aria-hidden=true><use href=/img/i.svg#wa></use></svg> Consultar por WhatsApp</a></div>';
    });
    if (!fEls.length && !nEls.length && !rEl && !cEl && !pEl) return;
    // Esqueleto mientras carga el catálogo (03-12-2026): la página no se ve vacía ni salta al llegar los datos.
    [[cEl, 8], [rEl, 4]].forEach(function (x) {
      if (x[0] && !x[0].children.length) x[0].innerHTML = '<div class="apc-skel-grid" aria-hidden="true">' + new Array(x[1] + 1).join('<div class="apc-skel"><i></i><b></b><b></b></div>') + '</div>';
    });
    // El buscador se ve al tiro, sin esperar el catálogo: si el cliente busca antes de que cargue, va a /catalogo?q=.
    fEls.forEach(function (el) {
      if (el.children.length) return;
      el.innerHTML = '<form class="apc-finder apc-finder-simple" role="search" aria-label="Buscar repuesto" action="/catalogo">' +
        '<div class="apc-f apc-f-q"><input name="q" type="search" placeholder="Busque su repuesto: muñón, foco Swift, computador Celerio…" autocomplete="off" enterkeyhint="search" aria-label="Busque su repuesto"></div>' +
        '<button class="apc-btn apc-btn-red apc-f-go" type="submit">Buscar</button></form>';
    });
    // Señal débil: si el catálogo tarda, la portada muestra accesos por marca en vez de quedar en blanco (08-12).
    var hmEls = document.querySelectorAll('[data-apc-hm]'), hmLento = function () { hmEls.forEach(function (el) { el.classList.add('hm-lento'); }); };
    var hmT = setTimeout(hmLento, 6000);
    load().then(function (items) {
      clearTimeout(hmT);
      var cat = cEl ? catalog(cEl, items) : null;
      fEls.forEach(function (el) { finder(el, items, cat ? { onSearch: cat.set } : null); });
      document.querySelectorAll('[data-apc-auto]').forEach(function (el) { autoFinder(el, items); });
      nEls.forEach(function (el) { catNav(el, items); });
      document.querySelectorAll('[data-apc-hm]').forEach(function (el) { hm(el, items); });
      document.querySelectorAll('[data-apc-marcas]').forEach(function (el) { otrasMarcas(el, items); });
      if (rEl) rows(rEl, items);
      if (pEl) promo(pEl, items);
    }).catch(function () { clearTimeout(hmT); hmLento(); if (cEl) fail(cEl); if (rEl) rEl.innerHTML = ''; if (pEl) pEl.innerHTML = ''; });
  }
  window.APCStore = { categoria: categoria, vehiculo: vehiculo };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
