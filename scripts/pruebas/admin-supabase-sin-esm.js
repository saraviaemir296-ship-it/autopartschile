// Prueba SV-0179: el panel /admin carga supabase-js desde el sitio (sin esm.sh) bajo la CSP de netlify.toml.
// Uso: node scripts/build-public.js && (cd dist && python3 -m http.server 8765 &) && node scripts/pruebas/admin-supabase-sin-esm.js
// Esperado: login con libreria_cargada=true; las demás redirigen a /admin/login (sin sesión); esm_pedidos=0 en todas.
const { chromium } = require('playwright');
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; connect-src 'self' https://zlyforhywunqhitrdreo.supabase.co; img-src 'self' data: https://zlyforhywunqhitrdreo.supabase.co; style-src 'self' 'unsafe-inline'; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self' https://webpay3gint.transbank.cl https://webpay3g.transbank.cl";
(async () => {
  const b = await chromium.launch(); const out = {};
  for (const pag of ['login.html','hoy.html','equipo-ia.html','vehiculo.html']) {
    const p = await b.newPage(); const errores = []; const esm = [];
    await p.route('**/*', async r => { const u = r.request().url();
      if (u.includes('esm.sh')) { esm.push(u); return r.abort(); }
      if (u.includes('supabase.co')) return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      if (u.includes('localhost:8765/admin/') && u.endsWith('.html')) { const resp = await r.fetch(); return r.fulfill({ response: resp, headers: { ...resp.headers(), 'content-security-policy': CSP } }); }
      return r.continue(); });
    p.on('pageerror', e => errores.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && /Content Security Policy|supabase\.js|createClient|esm/i.test(m.text())) errores.push(m.text().slice(0,160)); });
    await p.goto('http://localhost:8765/admin/' + pag, { waitUntil: 'networkidle' }).catch(e => errores.push('goto ' + e.message));
    await p.waitForTimeout(1500); const final = p.url(); const lib = await p.evaluate(() => !!(self.supabase && self.supabase.createClient));
    out[pag] = { final, libreria_cargada: lib, esm_pedidos: esm.length, errores };
    await p.close();
  }
  console.log(JSON.stringify(out, null, 1)); await b.close();
})();
