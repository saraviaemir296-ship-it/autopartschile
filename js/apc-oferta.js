/* "Hacer una oferta" + "Precio socio" en cada repuesto.
 * Se activa en cualquier elemento [data-apc-oferta] con data-sku, data-name y data-price.
 * Reglas (las valida también la base de datos): oferta >= 80% y < precio publicado.
 * Requiere la migración supabase/migrations/20261020_fidelizacion_ofertas.sql. */
(function () {
  "use strict";
  if (window.__apcOferta) return;
  window.__apcOferta = true;

  var URL_ = "https://zlyforhywunqhitrdreo.supabase.co";
  var KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpseWZvcmh5d3VucWhpdHJkcmVvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE4MDMyNzUsImV4cCI6MjA5NzM3OTI3NX0.jQs_DTUWevii5dxjFSHVcRGrtT0XnKfoLkkxB9BuJAw";
  var WA = "56953817335";
  var MIN = 0.8; // mismo % que ofertas_config.minimo_pct (servidor)
  function minOf(price) { return Math.ceil(price * MIN / 1000) * 1000; }

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function clp(n) { return "$" + Math.round(Number(n)).toLocaleString("es-CL"); }
  function session() {
    try {
      var s = JSON.parse(localStorage.getItem("sb-zlyforhywunqhitrdreo-auth-token") || "null");
      if (s && s.access_token && (!s.expires_at || s.expires_at * 1000 > Date.now() + 30000)) return s;
    } catch (e) {}
    return null;
  }
  function headers(tok) {
    return { apikey: KEY, Authorization: "Bearer " + (tok || KEY), "Content-Type": "application/json" };
  }
  function errMsg(t) {
    var m = /"message"\s*:\s*"([^"]+)"/.exec(t || "");
    var s = m ? m[1] : "";
    if (/mínima|menor al precio|no está disponible|no tiene precio|Demasiadas|Ya hizo|WhatsApp válido/.test(s)) return s.replace(/\.$/, "") + ".";
    return "No pudimos enviar su oferta. Inténtelo de nuevo o escríbanos por WhatsApp.";
  }

  var css =
    ".apo{margin-top:.7rem;display:flex;flex-direction:column;gap:.55rem}" +
    ".apo-btn{position:relative;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;gap:.55rem;border:0;background:linear-gradient(135deg,#1c1c1c,#000);color:#fff;box-shadow:0 6px 18px rgba(0,0,0,.22);border-radius:10px;padding:.6rem 1rem;font-family:var(--font-head,'Barlow Condensed','Arial Narrow',sans-serif);font-weight:700;font-size:1.25rem;letter-spacing:.02em;text-transform:uppercase;line-height:1.1;cursor:pointer;transition:transform .15s,box-shadow .15s}" +
    ".apo-btn:hover{transform:translateY(-2px);box-shadow:0 10px 24px rgba(0,0,0,.3)}.apo-btn:active{transform:scale(.97)}" +
    ".apo-btn:after{content:'';position:absolute;top:0;left:-60%;width:40%;height:100%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.28),transparent);transform:skewX(-20deg);animation:apoShine 3.2s ease-in-out infinite}" +
    "@keyframes apoShine{0%,55%{left:-60%}100%{left:130%}}" +
    ".apo-btn .apo-desde{display:inline-block;font-weight:700;font-size:1.05rem;text-transform:none;letter-spacing:0;color:#fff;background:#D10B0C;border-radius:999px;padding:.12rem .6rem;font-variant-numeric:tabular-nums}" +
    ".apo-min{margin:.5rem 0 .6rem;padding:.6rem .8rem;border-radius:8px;background:#fff7e6;border:1px solid #f3c56b;color:#6b4200;font-size:.95rem;line-height:1.35}.apo-min b{font-family:var(--font-head,'Barlow Condensed','Arial Narrow',sans-serif);font-size:1.35rem;font-weight:700;color:#111;font-variant-numeric:tabular-nums}.apo-min small{display:block;margin-top:.15rem;font-size:.82rem;color:#7a5a20}" +
    ".apo-socio{border:1.5px dashed #D10B0C;border-radius:10px;padding:.65rem .85rem;font-size:.9rem;background:#fff7f7}" +
    ".apo-socio b{color:#D10B0C}.apo-socio a{color:#111;font-weight:800}" +
    ".apo-ov{position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:10000;display:flex;align-items:center;justify-content:center;padding:1rem}" +
    ".apo-m{animation:apoIn .28s cubic-bezier(.2,1.3,.4,1);background:#fff;border-radius:16px;max-width:420px;width:100%;padding:1.4rem;position:relative;max-height:92vh;overflow:auto}" +
    ".apo-m h3{margin:0 0 .3rem;font-family:var(--font-head,'Barlow Condensed','Arial Narrow',sans-serif);font-size:1.7rem;font-weight:700;line-height:1.05;text-transform:uppercase;letter-spacing:.01em}.apo-m p.s{margin:0 0 .9rem;color:#555;font-size:.9rem;line-height:1.45}.apo-m p.s b{font-family:var(--font-head,'Barlow Condensed','Arial Narrow',sans-serif);font-size:1.2rem;color:#111}" +
    ".apo-x{position:absolute;top:.6rem;right:.8rem;border:0;background:none;font-size:1.5rem;cursor:pointer;color:#888}" +
    ".apo-m label{display:block;font-size:.78rem;font-weight:700;margin:.7rem 0 .25rem;color:#444;text-transform:uppercase;letter-spacing:.05em}" +
    ".apo-m input,.apo-m textarea{width:100%;box-sizing:border-box;padding:.65rem .7rem;border:1.5px solid #ddd;border-radius:8px;font:inherit}" +
    ".apo-m #apo-monto{font-family:var(--font-head,'Barlow Condensed','Arial Narrow',sans-serif);font-size:1.7rem;font-weight:700;padding:.45rem .75rem;font-variant-numeric:tabular-nums}.apo-m #apo-monto::placeholder{font-size:1.25rem;font-weight:600;color:#aaa}.apo-m input:focus,.apo-m textarea:focus{outline:2px solid #D10B0C;border-color:#D10B0C}" +
    ".apo-q{display:flex;gap:.4rem;flex-wrap:wrap;margin-top:.45rem}" +
    ".apo-q button{border:1.5px solid #ddd;background:#fafafa;border-radius:20px;padding:.3rem .8rem;font-family:var(--font-head,'Barlow Condensed','Arial Narrow',sans-serif);font-weight:700;font-size:1.05rem;font-variant-numeric:tabular-nums;cursor:pointer}" +
    ".apo-q button{transition:transform .12s}.apo-q button:active{transform:scale(.93)}.apo-q button small{display:block;font-family:var(--font,sans-serif);font-size:.68rem;font-weight:800;color:#15803d;line-height:1}.apo-q button.on{border-color:#D10B0C;color:#fff;background:#D10B0C;animation:apoPop .25s}.apo-q button.on small{color:#fff}" +
    ".apo-meter{margin-top:.6rem}.apo-bar{height:10px;border-radius:99px;background:#eee;overflow:hidden}.apo-bar i{display:block;height:100%;width:0;border-radius:99px;background:linear-gradient(90deg,#f59e0b,#22c55e);transition:width .35s cubic-bezier(.2,1,.3,1)}" +
    ".apo-save{margin-top:.4rem;font-size:.92rem;min-height:1.4em;color:#555}.apo-save b{font-family:var(--font-head,'Barlow Condensed','Arial Narrow',sans-serif);font-size:1.45rem;color:#15803d;font-variant-numeric:tabular-nums}.apo-save.bad b,.apo-save.bad{color:#b91c1c}.apo-meter.bad .apo-bar i{background:#ef4444}.apo-save.pop b{display:inline-block;animation:apoPop .3s}" +
    ".apo-done{text-align:center;padding:.6rem 0 .2rem;position:relative}.apo-ck{width:74px;height:74px;margin:0 auto .5rem;border-radius:50%;background:#22c55e;display:flex;align-items:center;justify-content:center;animation:apoPop .45s cubic-bezier(.2,1.6,.4,1)}.apo-ck svg{width:40px;height:40px}.apo-ck path{stroke-dasharray:40;stroke-dashoffset:40;animation:apoDraw .4s .25s forwards}" +
    ".apo-done h4{margin:.2rem 0;font-family:var(--font-head,'Barlow Condensed','Arial Narrow',sans-serif);font-size:1.9rem;text-transform:uppercase;line-height:1}.apo-done .big{font-family:var(--font-head,'Barlow Condensed','Arial Narrow',sans-serif);font-size:2.4rem;font-weight:700;color:#D10B0C}" +
    ".apo-cf{position:absolute;left:50%;top:40px;width:9px;height:14px;border-radius:2px;opacity:0;animation:apoCf 1.1s ease-out forwards;pointer-events:none;z-index:2}" +
    "@keyframes apoIn{from{opacity:0;transform:translateY(24px) scale(.96)}}@keyframes apoPop{0%{transform:scale(.6)}70%{transform:scale(1.12)}100%{transform:scale(1)}}@keyframes apoDraw{to{stroke-dashoffset:0}}" +
    "@keyframes apoCf{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(var(--x),var(--y)) rotate(var(--r))}}" +
    "@media (prefers-reduced-motion:reduce){.apo-btn:after,.apo-cf{display:none}.apo-m,.apo-ck,.apo-q button.on,.apo-save.pop b{animation:none}.apo-ck path{stroke-dashoffset:0}}" +
    "" +
    ".apo-hint{font-size:.78rem;color:#777;margin-top:.3rem}" +
    ".apo-send{transition:transform .12s,box-shadow .12s;box-shadow:0 6px 16px rgba(209,11,12,.3);width:100%;margin-top:1rem;border:0;border-radius:10px;padding:.75rem;background:#D10B0C;color:#fff;font-family:var(--font-head,'Barlow Condensed','Arial Narrow',sans-serif);font-weight:700;font-size:1.35rem;letter-spacing:.03em;text-transform:uppercase;cursor:pointer}" +
    ".apo-send:disabled{opacity:.6;cursor:wait}" +
    ".apo-msg{margin:.7rem 0 0;font-size:.88rem;font-weight:700}.apo-msg.err{color:#b91c1c}.apo-msg.ok{color:#15803d}";

  function injectCss() {
    if (document.getElementById("apo-css")) return;
    var s = document.createElement("style"); s.id = "apo-css"; s.textContent = css; document.head.appendChild(s);
  }

  var sociosSkus = null;
  function loadSociosSkus() {
    if (sociosSkus) return sociosSkus;
    sociosSkus = fetch(URL_ + "/rest/v1/rpc/ofertas_socios_skus", { method: "POST", headers: headers(), body: "{}" })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (rows) { var m = {}; (rows || []).forEach(function (x) { m[x.sku] = x.nivel; }); return m; })
      .catch(function () { return {}; });
    return sociosSkus;
  }

  function openModal(d) {
    var price = Number(d.price), min = minOf(price), s = session();
    var prof = {};
    try { prof = JSON.parse(localStorage.getItem("apc_checkout_customer") || "{}"); } catch (e) {}
    var u = s && s.user ? s.user : null, md = (u && u.user_metadata) || {};
    var nombre = md.nombre || [prof.first_name, prof.last_name].filter(Boolean).join(" ");
    var tel = md.telefono || prof.phone || "";
    var mail = (u && u.email) || prof.email || "";
    var picks = [0.95, 0.9].map(function (f) { return Math.round(price * f / 1000) * 1000; }).concat([min]).filter(function (v, i, a) { return v >= min && v < price && a.indexOf(v) === i; });

    var ov = document.createElement("div");
    ov.className = "apo-ov";
    ov.innerHTML =
      '<div class="apo-m" role="dialog" aria-modal="true" aria-labelledby="apo-t">' +
      '<button class="apo-x" type="button" aria-label="Cerrar">&times;</button>' +
      '<h3 id="apo-t">Haga su oferta</h3><p class="s">' + esc(d.name) + "<br>Precio publicado: <b>" + clp(price) + "</b></p>" +
      '<form novalidate><label for="apo-monto">Su oferta (CLP)</label>' +
      '<input id="apo-monto" name="monto" inputmode="numeric" autocomplete="off" required placeholder="Desde ' + clp(min) + '">' +
      (picks.length ? '<div class="apo-q">' + picks.map(function (v) { return '<button type="button" data-v="' + v + '">' + clp(v) + "<small>-" + Math.round((1 - v / price) * 100) + "%</small></button>"; }).join("") + "</div>" : "") +
      '<div class="apo-meter" aria-live="polite"><div class="apo-bar"><i></i></div><div class="apo-save">Elija o escriba su oferta</div></div>' +
      '<p class="apo-min">Oferta mínima: <b>' + clp(min) + '</b><br><small>Ofertas más bajas no se reciben. Le respondemos por WhatsApp.</small></p>' +
      '<label for="apo-nombre">Nombre</label><input id="apo-nombre" name="nombre" autocomplete="name" required maxlength="100" value="' + esc(nombre) + '">' +
      '<label for="apo-tel">WhatsApp</label><input id="apo-tel" name="tel" type="tel" autocomplete="tel" required maxlength="30" placeholder="+56 9 …" value="' + esc(tel) + '">' +
      '<label for="apo-mail">Correo (opcional)</label><input id="apo-mail" name="email" type="email" autocomplete="email" maxlength="120" value="' + esc(mail) + '">' +
      '<label for="apo-txt">Comentario (opcional)</label><textarea id="apo-txt" name="mensaje" rows="2" maxlength="500" placeholder="Ej: retiro hoy en el local"></textarea>' +
      '<button class="apo-send" type="submit">Enviar oferta</button><p class="apo-msg" role="status"></p></form></div>';
    document.body.appendChild(ov);
    var f = ov.querySelector("form"), m = ov.querySelector(".apo-msg"), inp = f.monto;
    function close() { ov.remove(); document.removeEventListener("keydown", onKey); }
    function onKey(e) { if (e.key === "Escape") close(); }
    document.addEventListener("keydown", onKey);
    ov.addEventListener("click", function (e) { if (e.target === ov) close(); });
    ov.querySelector(".apo-x").onclick = close;
    ov.querySelectorAll(".apo-q button").forEach(function (b) {
      b.onclick = function () { m.textContent = ""; inp.value = clp(b.dataset.v); ov.querySelectorAll(".apo-q button").forEach(function (x) { x.classList.toggle("on", x === b); }); meter(); };
    });
    var bar = ov.querySelector(".apo-bar i"), sv = ov.querySelector(".apo-save");
    function meter() {
      var v = parseInt(inp.value.replace(/\D/g, ""), 10) || 0;
      sv.className = "apo-save"; sv.parentNode.classList.toggle("bad", false);
      if (!v) { bar.style.width = "0"; sv.textContent = "Elija o escriba su oferta"; return; }
      if (v < min) { bar.style.width = "4%"; sv.className = "apo-save bad"; sv.parentNode.classList.add("bad"); sv.innerHTML = "Muy baja: el mínimo es <b>" + clp(min) + "</b>"; return; }
      if (v >= price) { bar.style.width = "100%"; sv.innerHTML = "Ese es el precio publicado: use <b style=\"font-size:1.1rem;color:#111\">Comprar ahora</b>"; return; }
      bar.style.width = Math.max(12, Math.round((v - min) / Math.max(1, price - min) * 100)) + "%";
      sv.innerHTML = "Si la aceptamos, ahorra <b>" + clp(price - v) + "</b> (" + Math.round((1 - v / price) * 100) + "%)";
      void sv.offsetWidth; sv.classList.add("pop");
    }
    inp.addEventListener("input", function () {
      m.textContent = ""; var v = inp.value.replace(/\D/g, ""); inp.value = v ? clp(v) : "";
      ov.querySelectorAll(".apo-q button").forEach(function (x) { x.classList.toggle("on", x.dataset.v === v); });
      meter();
    });
    setTimeout(function () { inp.focus(); }, 50);

    f.onsubmit = function (e) {
      e.preventDefault();
      var monto = parseInt(inp.value.replace(/\D/g, ""), 10) || 0;
      var telv = f.tel.value.trim(), nom = f.nombre.value.trim();
      m.className = "apo-msg err";
      if (!monto) { m.textContent = "Escriba cuánto ofrece."; return inp.focus(); }
      if (monto >= price) { m.textContent = "Su oferta debe ser menor al precio publicado. Si desea comprarlo a ese precio, use Agregar al carrito."; return inp.focus(); }
      if (monto < min) { m.textContent = "La oferta mínima para este repuesto es " + clp(min) + "."; return inp.focus(); }
      if (nom.length < 2) { m.textContent = "Escriba su nombre."; return f.nombre.focus(); }
      if (telv.replace(/\D/g, "").length < 8) { m.textContent = "Escriba un WhatsApp válido para responderle."; return f.tel.focus(); }
      var btn = f.querySelector(".apo-send"); btn.disabled = true; m.className = "apo-msg ok"; m.textContent = "Enviando…";
      var cur = session();
      var row = { p_sku: d.sku, p_monto: monto, p_nombre: nom, p_telefono: telv, p_email: f.email.value.trim() || null, p_mensaje: f.mensaje.value.trim() || null };
      fetch(URL_ + "/rest/v1/rpc/oferta_crear", { method: "POST", headers: headers(cur && cur.access_token), body: JSON.stringify(row) })
        .then(function (r) {
          if (r.ok) return r.json().then(function (res) {
            var o = (res && res[0]) || {}, link = "/oferta?t=" + encodeURIComponent(o.token || "");
            try { var L = JSON.parse(localStorage.getItem("apc_ofertas") || "[]"); L.unshift({ t: o.token, sku: d.sku, n: d.name, m: monto, at: Date.now() }); localStorage.setItem("apc_ofertas", JSON.stringify(L.slice(0, 20))); } catch (x) {}
            if (window.gtag) try { gtag("event", "generate_lead", { method: "oferta", value: monto, currency: "CLP", item_id: d.sku }); } catch (x) {}
            var auto = o.estado === "aceptada";
            var cf = "", cols = ["#D10B0C", "#22c55e", "#f59e0b", "#111", "#3b82f6"];
            for (var k = 0; k < 26; k++) { var ang = Math.random() * Math.PI * 2, dist = 90 + Math.random() * 110; cf += '<i class="apo-cf" style="background:' + cols[k % 5] + ";--x:" + Math.round(Math.cos(ang) * dist) + "px;--y:" + Math.round(Math.sin(ang) * dist - 40) + "px;--r:" + Math.round(Math.random() * 720 - 360) + "deg;animation-delay:" + (Math.random() * .15).toFixed(2) + 's"></i>'; }
            f.innerHTML = '<div class="apo-done">' + cf + '<div class="apo-ck"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>' +
              "<h4>" + (auto ? "¡Oferta aceptada!" : "¡Oferta enviada!") + '</h4><div class="big">' + clp(auto ? (o.precio_final || monto) : monto) + "</div></div>" +
              (auto ? "" : '<p class="s" style="margin-top:.5rem">Le respondemos en menos de 24 h hábiles. Si la aceptamos, tendrá 48 horas para pagar con Webpay o Mercado Pago al precio de su oferta. Mientras tanto el repuesto sigue a la venta.</p>') +
              '<a class="apo-send" style="display:block;text-align:center;text-decoration:none" href="' + link + '">' + (auto ? "Pagar ahora" : "Ver el estado de mi oferta") + "</a>" +
              '<p class="s" style="margin-top:.6rem;font-size:.8rem">Guarde este enlace: <a href="' + link + '">' + location.host + esc(link) + "</a></p>";
          });
          return r.text().then(function (t) { btn.disabled = false; m.className = "apo-msg err"; m.textContent = errMsg(t); });
        })
        .catch(function () { btn.disabled = false; m.className = "apo-msg err"; m.textContent = "Sin conexión. Inténtelo de nuevo."; });
    };
  }

  function socioBox(el, d, nivel) {
    var box = document.createElement("div");
    box.className = "apo-socio";
    var s = session();
    if (!s) {
      box.innerHTML = "<svg class=i aria-hidden=true><use href=/img/i.svg#lock></use></svg> <b>Precio socio disponible</b> para este repuesto. " +
        (nivel === "tarjeta" ? 'Exclusivo con <a href="/tarjeta-saravia">Tarjeta Saravia</a>.' : '<a href="/cuenta">Cree su cuenta gratis o ingrese</a> para verlo.');
      el.appendChild(box);
      return;
    }
    fetch(URL_ + "/rest/v1/ofertas_socios?select=precio_socio,nota,hasta&sku=eq." + encodeURIComponent(d.sku) + "&order=precio_socio.asc&limit=1", { headers: headers(s.access_token) })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (rows) {
        var o = rows && rows[0];
        if (!o) {
          box.innerHTML = "<svg class=i aria-hidden=true><use href=/img/i.svg#lock></use></svg> <b>Precio socio</b> exclusivo con <a href=\"/tarjeta-saravia\">Tarjeta Saravia</a>.";
        } else {
          box.innerHTML = "<svg class=i-fill aria-hidden=true><use href=/img/i.svg#star></use></svg> <b>Tu precio socio: " + clp(o.precio_socio) + "</b> <s style=\"color:#888\">" + clp(d.price) + "</s>" +
            (o.nota ? "<br><small>" + esc(o.nota) + "</small>" : "") + (o.hasta ? "<br><small>Válido hasta " + esc(o.hasta.split("-").reverse().join("-")) + "</small>" : "") +
            '<br><a target="_blank" rel="noopener" href="https://wa.me/' + WA + "?text=" + encodeURIComponent("Hola, soy socio (" + (s.user && s.user.email) + ") y quiero comprar " + d.name + " (" + d.sku + ") a precio socio " + clp(o.precio_socio) + ".") + '"><svg class=i aria-hidden=true><use href=/img/i.svg#wa></use></svg> Comprar a precio socio por WhatsApp</a>';
        }
        el.appendChild(box);
      })
      .catch(function () {});
  }

  function mount(root) {
    (root || document).querySelectorAll("[data-apc-oferta]:not([data-apo])").forEach(function (el) {
      var d = { sku: el.dataset.sku, name: el.dataset.name || "Repuesto", price: Number(el.dataset.price) };
      if (!d.sku || !(d.price > 0) || /^(TBK|QA)-/i.test(d.sku)) return;
      el.setAttribute("data-apo", "1");
      el.classList.add("apo");
      var b = document.createElement("button");
      b.type = "button"; b.className = "apo-btn"; b.innerHTML = "<svg class=i aria-hidden=true><use href=/img/i.svg#banknote></use></svg> Hacer una oferta <small class=apo-desde>desde " + clp(minOf(d.price)) + "</small>";
      b.onclick = function () { openModal(d); };
      // SV-0129: el botón se muestra solo si el servidor de ofertas existe. Si las funciones no están
      // en la base (migración sin aplicar) o la consulta falla, no se ofrece algo que no funciona.
      b.hidden = true;
      el.appendChild(b);
      loadMinPct().then(function (ok) {
        if (!ok) { b.remove(); return; }
        var t = b.querySelector(".apo-desde"); if (t) t.textContent = "desde " + clp(minOf(d.price));
        b.hidden = false;
      });
      loadSociosSkus().then(function (map) { if (map[d.sku]) socioBox(el, d, map[d.sku]); });
    });
  }

  var minPct = null;
  function loadMinPct() {
    if (minPct) return minPct;
    // Resuelve true solo si el servidor de ofertas responde (la función existe en la base).
    minPct = fetch(URL_ + "/rest/v1/rpc/ofertas_minimo_pct", { method: "POST", headers: headers(), body: "{}" })
      .then(function (r) { if (!r.ok) return false; return r.json().then(function (v) { v = Number(v); if (v >= 1 && v <= 99) MIN = v / 100; return true; }); })
      .catch(function () { return false; });
    return minPct;
  }

  function init() {
    injectCss();
    mount();
    if ("MutationObserver" in window) new MutationObserver(function () { mount(); }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
  window.apcOferta = { mount: mount };
})();
